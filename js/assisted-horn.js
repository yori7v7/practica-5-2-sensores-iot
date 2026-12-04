import { ASSISTED_HORN, CONFIG } from './config.js';

export function assistedUprightLimit(neutralDeviation) {
  const { uprightLimit, maxNeutralDeviation, neutralMargin } = ASSISTED_HORN;
  if (!Number.isFinite(neutralDeviation) || neutralDeviation > maxNeutralDeviation + 1e-9) return null;
  if (neutralDeviation <= uprightLimit + 1e-9) return uprightLimit;
  return Math.min(maxNeutralDeviation, neutralDeviation + neutralMargin);
}

export function preparationPosture({ heading, tilt, wheel, upright }) {
  const { headingMin, headingMax, poseLimit } = ASSISTED_HORN;
  return {
    heading: Number.isFinite(heading) && heading >= headingMin && heading <= headingMax,
    tilt: Number.isFinite(tilt) && tilt <= poseLimit,
    wheel: Number.isFinite(wheel) && Math.abs(wheel) <= poseLimit,
    upright: upright === true,
  };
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
  }

  get suspended() {
    return ['preparing', 'prepared', 'return'].includes(this.state);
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

  update(reading, { ready, neutral, returning }) {
    const { at } = reading;
    const { stabilityMs } = ASSISTED_HORN;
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
    const inPosition = Object.values(preparationPosture(reading)).every(Boolean);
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
