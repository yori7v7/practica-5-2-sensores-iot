import { ORIENTATION_HORN, CONFIG } from './config.js';

export function inversionError({ wheel, swing }) {
  // Con el giro de pantalla matemáticamente indeterminado, el ángulo devuelto no es utilizable.
  if (!Number.isFinite(wheel) || !Number.isFinite(swing) || swing >= 180 - 1e-6) return null;
  return 180 - Math.abs(wheel);
}

export function inverted(reading) {
  const error = inversionError(reading);
  return error !== null && error <= 180 - ORIENTATION_HORN.inversionMin + 1e-9;
}

export class OrientationHorn {
  constructor() {
    this.reset();
  }

  reset() {
    this.state = 'idle';
    this.since = null;
    this.lastAt = null;
    this.wheelAnchor = null;
  }

  get suspended() {
    return ['travel', 'preparing', 'return'].includes(this.state);
  }

  get preparationMs() {
    return this.since !== null && this.state === 'preparing' ? this.now - this.since : 0;
  }

  finish() {
    this.state = 'return';
    this.since = null;
  }

  wheelPause(wheel) {
    const { wheelPauseMin, wheelPauseMax, wheelPauseDrift } = ORIENTATION_HORN;
    const inBand = Math.abs(wheel) >= wheelPauseMin && Math.abs(wheel) <= wheelPauseMax;
    const moved = this.wheelAnchor !== null && Math.abs(wheel - this.wheelAnchor) > wheelPauseDrift;
    if (!inBand || moved) this.wheelAnchor = null;
    if (inBand && this.wheelAnchor === null) this.wheelAnchor = wheel;
    return inBand && !moved;
  }

  update(reading, { neutral, returning }, now = reading.at) {
    const { at, wheel } = reading;
    const { stabilityMs } = ORIENTATION_HORN;
    const before = this.state;
    if (this.lastAt !== null && at - this.lastAt > CONFIG.sampleMaxGapMs) this.since = null;
    this.lastAt = at;
    this.now = now;
    if (before === 'idle' && neutral) this.state = 'eligible';
    if (before === 'return') {
      this.since = neutral && returning ? this.since ?? now : null;
      if (this.since !== null && now - this.since >= stabilityMs) this.state = 'eligible';
      return;
    }
    const inPosition = inverted(reading);
    if (this.state === 'eligible' && Math.abs(wheel) > ORIENTATION_HORN.wheelPauseMax && inversionError(reading) !== null) {
      this.state = 'travel';
    }
    if (this.state === 'travel' && inPosition) {
      this.state = 'preparing';
      this.since = now;
    } else if (this.state === 'travel' && neutral) {
      this.finish();
    } else if (before === 'preparing') {
      if (!inPosition) this.finish();
      else {
        this.since ??= now;
        if (now - this.since >= stabilityMs) {
          this.finish();
          return true;
        }
      }
    }
  }
}
