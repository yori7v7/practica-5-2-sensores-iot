import { CONFIG, STOP, TILT_COMMANDS, TURN_COMMANDS } from './config.js';

export const circularDifference = (angle, base) => ((angle - base + 180) % 360 + 360) % 360 - 180;
export const validAngles = sample => Number.isFinite(sample?.alpha) && sample.alpha >= 0 && sample.alpha < 360 &&
  Number.isFinite(sample.beta) && Math.abs(sample.beta) <= 180 &&
  Number.isFinite(sample.gamma) && Math.abs(sample.gamma) <= 90;

function axisZone(value, previous, enter, exit) {
  if (value >= enter || (previous === 1 && value >= exit)) return 1;
  if (value <= -enter || (previous === -1 && value <= -exit)) return -1;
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
    this.zones = { alpha: 0, beta: 0, gamma: 0 };
  }

  beginCalibration() {
    this.neutral = null;
    this.window = null;
    this.calibrating = true;
    this.clearFilter();
  }

  calibrate(sample) {
    const { alpha, beta, gamma, at } = sample;
    const jitter = this.config.neutralJitter;
    const window = this.window;
    const delta = window ? circularDifference(alpha, window.alpha) : 0;
    if (!window || Math.abs(delta) > jitter || Math.abs(beta - window.beta) > jitter ||
      Math.abs(gamma - window.gamma) > jitter) {
      this.window = { alpha, beta, gamma, at, alphaSum: 0, betaSum: beta, gammaSum: gamma, count: 1 };
      return;
    }
    window.alphaSum += delta;
    window.betaSum += beta;
    window.gammaSum += gamma;
    window.count++;
    if (at - window.at < this.config.stabilityMs) return;
    this.neutral = Object.freeze({
      alpha: (window.alpha + window.alphaSum / window.count + 360) % 360,
      beta: window.betaSum / window.count, gamma: window.gammaSum / window.count,
    });
    this.window = null;
    this.calibrating = false;
  }

  update(sample, now = sample?.at) {
    const { sampleMaxAgeMs, sampleMaxGapMs, filterWeight, signs } = this.config;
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
    if (this.calibrating) this.calibrate(sample);
    if (!this.neutral) return { kind: this.calibrating ? 'calibrating' : 'uncalibrated', code: null };

    const relative = {
      alpha: circularDifference(sample.alpha, this.neutral.alpha) * signs.alphaRight,
      beta: circularDifference(sample.beta, this.neutral.beta) * signs.betaForward,
      gamma: (sample.gamma - this.neutral.gamma) * signs.gammaRight,
    };
    if (this.filtered) {
      relative.alpha = circularDifference(
        this.filtered.alpha + circularDifference(relative.alpha, this.filtered.alpha) * filterWeight, 0);
      for (const axis of ['beta', 'gamma']) {
        relative[axis] = this.filtered[axis] + (relative[axis] - this.filtered[axis]) * filterWeight;
      }
    }
    this.filtered = relative;
    const { tiltEnter, tiltExit, turnEnter, turnExit } = this.config;
    this.zones = {
      alpha: axisZone(relative.alpha, this.zones.alpha, turnEnter, turnExit),
      beta: axisZone(relative.beta, this.zones.beta, tiltEnter, tiltExit),
      gamma: axisZone(relative.gamma, this.zones.gamma, tiltEnter, tiltExit),
    };
    const { alpha, beta, gamma } = this.zones;
    const tilt = TILT_COMMANDS[beta + 1][gamma + 1];
    if (alpha && tilt !== STOP) return { kind: 'conflict', code: STOP, relative };
    if (alpha) return { kind: 'turn', code: alpha < 0 ? TURN_COMMANDS.left : TURN_COMMANDS.right, relative };
    return { kind: tilt === STOP ? 'neutral' : 'tilt', code: tilt, relative };
  }
}
