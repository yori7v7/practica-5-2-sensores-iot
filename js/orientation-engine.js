import { CONFIG, STOP, TILT_COMMANDS, TURN_COMMANDS } from './config.js';
import { circularDifference, deviceAngles, deviceRotation, normalizeRotation,
  relativePose, rotationDot, screenRight } from './rotation.js';

export { circularDifference } from './rotation.js';
export const validAngles = sample => Number.isFinite(sample?.alpha) && sample.alpha >= 0 && sample.alpha < 360 &&
  Number.isFinite(sample.beta) && Math.abs(sample.beta) <= 180 &&
  Number.isFinite(sample.gamma) && Math.abs(sample.gamma) <= 90;

function axisZone(value, previous, enter, exit) {
  if (value + 1e-9 >= enter || (previous === 1 && value + 1e-9 >= exit)) return 1;
  if (value - 1e-9 <= -enter || (previous === -1 && value - 1e-9 <= -exit)) return -1;
  return 0;
}

export class OrientationEngine {
  constructor(config = CONFIG) {
    this.config = config;
    this.reset();
  }

  reset() {
    this.neutral = null;
    this.window = null;
    this.calibrating = false;
    this.lastAt = -Infinity;
    this.clearFilter();
  }

  clearFilter() {
    this.filtered = null;
    this.sector = null;
    this.turn = 0;
  }

  beginCalibration() {
    this.neutral = null;
    this.window = null;
    this.calibrating = true;
    this.clearFilter();
  }

  calibrate(rotation, at) {
    const window = this.window;
    const alignment = window ? rotationDot(rotation, window.anchor) : 0;
    if (!window || Math.abs(alignment) < Math.cos(this.config.neutralJitter * Math.PI / 360)) {
      this.window = { anchor: rotation, sum: [...rotation], at };
      return;
    }
    const sign = Math.sign(alignment);
    window.sum = window.sum.map((sum, i) => sum + rotation[i] * sign);
    if (at - window.at < this.config.stabilityMs) return;
    const neutralRotation = normalizeRotation(window.sum);
    const right = screenRight(neutralRotation);
    if (!right) {
      this.window = null;
      return;
    }
    this.neutralRotation = neutralRotation;
    this.right = right;
    this.neutral = Object.freeze(deviceAngles(neutralRotation));
    this.window = null;
    this.calibrating = false;
  }

  tiltCode({ forward, right }) {
    const { tiltEnter, tiltExit, sectorHysteresis } = this.config;
    const threshold = this.sector === null ? tiltEnter : tiltExit;
    if (Math.hypot(forward, right) + 1e-9 < threshold) {
      this.sector = null;
      return STOP;
    }
    const angle = Math.atan2(right, forward) * 180 / Math.PI;
    if (this.sector === null ||
      Math.abs(circularDifference(angle, this.sector * 45)) > 22.5 + sectorHysteresis) {
      this.sector = Math.round((angle + 360) / 45) % TILT_COMMANDS.length;
    }
    return TILT_COMMANDS[this.sector];
  }

  update(sample, now = sample?.at) {
    const { sampleMaxAgeMs, sampleMaxGapMs, filterWeight, turnEnter, turnExit } = this.config;
    const at = sample?.at;
    if (!Number.isFinite(at) || !Number.isFinite(now) || now < at || now - at > sampleMaxAgeMs ||
      at <= this.lastAt || !validAngles(sample)) {
      this.window = null;
      this.clearFilter();
      return { kind: 'invalid', code: null };
    }
    if (this.lastAt !== -Infinity && at - this.lastAt > sampleMaxGapMs) {
      this.window = null;
      this.clearFilter();
    }
    this.lastAt = at;
    const rotation = deviceRotation(sample);
    if (this.calibrating) this.calibrate(rotation, at);
    if (!this.neutral) return { kind: this.calibrating ? 'calibrating' : 'uncalibrated', code: null };

    const pose = relativePose(rotation, this.neutralRotation, this.right);
    if (!pose) {
      this.clearFilter();
      return { kind: 'conflict', code: STOP };
    }
    const relative = { ...pose };
    if (this.filtered) {
      relative.heading = circularDifference(
        this.filtered.heading + circularDifference(relative.heading, this.filtered.heading) * filterWeight, 0);
      for (const axis of ['forward', 'right']) {
        relative[axis] = this.filtered[axis] + (relative[axis] - this.filtered[axis]) * filterWeight;
      }
    }
    this.filtered = relative;
    this.turn = axisZone(relative.heading, this.turn, turnEnter, turnExit);
    const tilt = this.tiltCode(relative);
    if (this.turn && tilt !== STOP) return { kind: 'conflict', code: STOP, relative, pose };
    if (this.turn) return { kind: 'turn', code: this.turn < 0 ? TURN_COMMANDS.left : TURN_COMMANDS.right, relative, pose };
    return { kind: tilt === STOP ? 'neutral' : 'tilt', code: tilt, relative, pose };
  }
}
