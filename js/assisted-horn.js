import { ASSISTED_HORN, CONFIG } from './config.js';

export class AssistedHorn {
  constructor() {
    this.reset();
  }

  reset() {
    this.state = 'idle';
    this.since = null;
    this.preparedAt = null;
    this.lastAt = null;
  }

  get suspended() {
    return ['preparing', 'prepared', 'return'].includes(this.state);
  }

  finish() {
    this.state = 'return';
    this.since = null;
  }

  expired(now) {
    return this.state === 'prepared' && now - this.preparedAt > ASSISTED_HORN.readyMs;
  }

  update({ at, heading, tilt, wheel, upright }, { ready, neutral, returning }) {
    const { headingMin, headingMax, poseLimit, stabilityMs } = ASSISTED_HORN;
    const before = this.state;
    if (this.lastAt !== null && at - this.lastAt > CONFIG.shakeMaxSkewMs) this.since = null;
    this.lastAt = at;
    if (before === 'idle' && neutral) this.state = 'eligible';
    if (before === 'prepared') return;
    if (before === 'return') {
      this.since = neutral && returning ? this.since ?? at : null;
      if (this.since !== null && at - this.since >= stabilityMs) this.state = 'eligible';
      return;
    }
    const inPosition = upright && heading >= headingMin && heading <= headingMax &&
      tilt <= poseLimit && Math.abs(wheel) <= poseLimit;
    if (this.state === 'eligible' && inPosition) {
      this.state = 'preparing';
      this.since = at;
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
