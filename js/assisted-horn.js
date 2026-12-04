import { ASSISTED_HORN, CONFIG } from './config.js';

export function inversionError({ wheel, swing }) {
  if (!Number.isFinite(wheel) || !Number.isFinite(swing)) return null;
  const halfAngle = Math.PI / 360;
  const alignment = Math.cos((180 - Math.abs(wheel)) * halfAngle) * Math.cos(swing * halfAngle);
  return Math.acos(Math.min(1, alignment)) / halfAngle;
}

export function inverted(reading) {
  const error = inversionError(reading);
  return error !== null && error <= ASSISTED_HORN.inversionTolerance + 1e-9;
}

export class AssistedHorn {
  constructor() {
    this.reset();
  }

  reset() {
    this.state = 'idle';
    this.since = null;
    this.preparedAt = null;
    this.lastAt = null;
    this.wheelAnchor = null;
  }

  get suspended() {
    return ['travel', 'preparing', 'prepared', 'return'].includes(this.state);
  }

  get preparationMs() {
    if (this.since === null || !['preparing', 'prepared'].includes(this.state)) return 0;
    return (this.preparedAt ?? this.lastAt) - this.since;
  }

  finish() {
    this.state = 'return';
    this.since = null;
  }

  expired(now) {
    return this.state === 'prepared' && now - this.preparedAt > ASSISTED_HORN.readyMs;
  }

  wheelPause(wheel) {
    const { wheelPauseMin, wheelPauseMax, wheelPauseDrift } = ASSISTED_HORN;
    const inBand = Math.abs(wheel) >= wheelPauseMin && Math.abs(wheel) <= wheelPauseMax;
    const moved = this.wheelAnchor !== null && Math.abs(wheel - this.wheelAnchor) > wheelPauseDrift;
    if (!inBand || moved) this.wheelAnchor = null;
    if (inBand && this.wheelAnchor === null) this.wheelAnchor = wheel;
    return inBand && !moved;
  }

  update(reading, { ready, neutral, returning, tracking = false }) {
    const { at, wheel, swing } = reading;
    const { stabilityMs } = ASSISTED_HORN;
    const before = this.state;
    if (this.lastAt !== null && at - this.lastAt > CONFIG.shakeMaxSkewMs) this.since = null;
    this.lastAt = at;
    if (before === 'idle' && neutral) this.state = 'eligible';
    if (before === 'prepared') {
      if (!tracking && Math.abs(wheel) < ASSISTED_HORN.inversionExit) this.finish();
      return;
    }
    if (before === 'return') {
      this.since = neutral && returning ? this.since ?? at : null;
      if (this.since !== null && at - this.since >= stabilityMs) this.state = 'eligible';
      return;
    }
    const inPosition = inverted(reading);
    if (this.state === 'eligible' && Math.abs(wheel) > ASSISTED_HORN.wheelPauseMax && swing <= CONFIG.wheelMaxSwing) {
      this.state = 'travel';
    }
    if (this.state === 'travel' && inPosition) {
      this.state = 'preparing';
      this.since = at;
    } else if (this.state === 'travel' && neutral) {
      this.finish();
    } else if (before === 'preparing') {
      if (!inPosition) this.finish();
      else {
        this.since ??= at;
        if (ready && at - this.since >= stabilityMs) {
          this.state = 'prepared';
          this.preparedAt = at;
        }
      }
    }
  }
}
