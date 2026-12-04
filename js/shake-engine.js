import { CONFIG, SHAKE_COMMANDS, SHAKE_PROFILES } from './config.js';
import { validAngles } from './orientation-engine.js';

const rad = degrees => degrees * Math.PI / 180;
const axes = ['x', 'y', 'z'];
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = a => Math.hypot(a.x, a.y, a.z);
const traceSamples = 512;
const traceMs = 3500;

function relativeSync(sync, origin) {
  if (!sync) return null;
  const { motionAt, motionReceivedAt, beforeAt, beforeReceivedAt, afterAt, afterReceivedAt, lateAt, lateReceivedAt, ...rest } = sync;
  const relative = at => Number.isFinite(at) ? at - origin : null;
  return { ...rest, motionMs: relative(motionAt), motionReceivedMs: relative(motionReceivedAt),
    beforeMs: relative(beforeAt), beforeReceivedMs: relative(beforeReceivedAt),
    afterMs: relative(afterAt), afterReceivedMs: relative(afterReceivedAt),
    lateMs: relative(lateAt), lateReceivedMs: relative(lateReceivedAt) };
}

export const validShakeAcceleration = (sample, config = CONFIG) => ['linear', 'with-gravity'].includes(sample?.kind) &&
  axes.every(axis => Number.isFinite(sample.acceleration?.[axis])) && norm(sample.acceleration) <= config.shakeMaxAcceleration;

function evidence(previous, at, magnitude, threshold, profile) {
  const floor = threshold * profile.support;
  if (magnitude < floor) return null;
  const excess = magnitude - floor;
  const gap = at - previous?.at;
  const adjacent = gap > 0 && gap <= profile.evidenceGapMs;
  return { at, excess, peak: adjacent ? Math.max(previous.peak, magnitude) : magnitude,
    area: adjacent ? previous.area + (previous.excess + excess) * gap / 2000 : 0 };
}

const enough = (lobe, threshold, area) => lobe?.peak >= threshold && lobe.area >= area;

// Fila Z de Rz(alpha) Rx(beta) Ry(gamma), expresada en el marco del teléfono.
export function worldUp(orientation) {
  if (!validAngles(orientation)) return null;
  const beta = rad(orientation.beta);
  const gamma = rad(orientation.gamma);
  return { x: -Math.cos(beta) * Math.sin(gamma), y: Math.sin(beta), z: Math.cos(beta) * Math.cos(gamma) };
}

export class ShakeEngine {
  constructor(config = CONFIG) {
    this.config = config;
    this.profileKey = 'standard';
    this.profile = SHAKE_PROFILES.standard;
    this.lastAttempt = null;
    this.reset();
  }

  reset() {
    this.lastAt = -Infinity;
    this.cooldownUntil = -Infinity;
    this.invalidate('Se reinició la entrada sensorial.');
  }

  setProfile(key, sync) {
    if (!Object.hasOwn(SHAKE_PROFILES, key)) return null;
    const profile = SHAKE_PROFILES[key];
    if (profile === this.profile) return null;
    this.profileKey = key;
    this.profile = profile;
    return this.invalidate('Cambió la sensibilidad del claxon.', sync);
  }

  get diagnostics() {
    return { profile: this.profile.label, gapMs: this.lastGapMs, lateral: this.lastLateral,
      rejection: this.lastRejection, attempt: this.lastAttempt };
  }

  get lastTrace() {
    const attempt = this.lastAttempt;
    if (!attempt) return null;
    const { profile, source, reason, omitted, synchronization, samples } = attempt;
    return { profile, source, result: reason, omitted, synchronization, samples };
  }

  get lastSummary() {
    return this.summarize(this.lastAttempt);
  }

  get activeSummary() {
    return this.summarize(this.observation, true);
  }

  summarize(attempt, active = false) {
    if (!attempt) return null;
    const { profile, source, reason, omitted, synchronization, recent, samples } = attempt;
    const round = value => Number.isFinite(value) ? Math.round(value * 100) / 100 : value;
    const relevant = recent.slice(-6).map(row => ({ tMs: round(row.tMs), xyz: axes.map(axis => round(row.acceleration?.[axis] ?? null)),
      vertical: round(row.vertical), lateral: round(row.lateral), phase: row.phase, candidate: row.candidate,
      heading: round(row.relative?.heading ?? null), reason: row.reason, sync: row.synchronization &&
        Object.fromEntries(Object.entries(row.synchronization).map(([key, value]) => [key, round(value)])) }));
    return { profile, source, result: active ? null : reason, samples: samples.length, omitted, synchronization,
      preparation: attempt.preparation ?? null, recent: relevant };
  }

  beginAssistedAttempt(at, source) {
    if (this.profile.assisted && !this.observation) this.beginAttempt(at, source, 'Intento asistido desde habilitación.');
  }

  describeAssistance(status) {
    if (this.profile.assisted && this.observation) this.observation.preparation = status;
  }

  invalidate(reason = 'Aceleración no disponible.', sync) {
    this.kind = null;
    this.gravity = null;
    this.lastGapMs = null;
    this.lastLateral = null;
    this.lastRejection = reason;
    this.interrupt(reason, sync);
    return { state: 'unavailable', vertical: null, reason };
  }

  interrupt(reason = 'Reconocimiento interrumpido.', sync) {
    this.finishAttempt(reason, sync);
    this.rest = null;
    this.candidate = null;
  }

  finishAttempt(reason, sync) {
    if (!this.observation) return;
    if (sync) this.observation.synchronization = relativeSync(sync, this.observation.at);
    this.lastAttempt = { ...this.observation, reason };
    this.observation = null;
  }

  beginAttempt(at, source, reason) {
    this.observation = { at, profile: this.profile.label, source, verticalMin: null, verticalMax: null,
      lateralMax: null, gapMin: Infinity, gapMax: 0, reason, samples: [], recent: [], omitted: 0 };
  }

  observe(at, vertical, lateral, ready, source) {
    if (!this.profile.assisted && this.observation && !this.candidate && at - this.observation.at > this.config.shakeMaxMs) {
      this.finishAttempt(this.observation.reason);
    }
    if (!this.profile.assisted && !this.observation && this.rest?.ready &&
      Math.max(Math.abs(vertical), lateral) >= Math.min(0.75, this.profile.quiet)) {
      const reason = !ready ? 'La postura cambió desde el reposo.'
        : lateral > this.profile.maxLateral ? 'Aceleración lateral excesiva.' : 'No alcanzó el umbral de impulso.';
      this.beginAttempt(at, source, reason);
    }
    const observation = this.observation;
    if (!observation) return;
    observation.verticalMin = Math.min(observation.verticalMin ?? vertical, vertical);
    observation.verticalMax = Math.max(observation.verticalMax ?? vertical, vertical);
    observation.lateralMax = Math.max(observation.lateralMax ?? lateral, lateral);
    if (this.lastGapMs !== null) {
      observation.gapMin = Math.min(observation.gapMin, this.lastGapMs);
      observation.gapMax = Math.max(observation.gapMax, this.lastGapMs);
    }
  }

  expire(now) {
    if (this.kind && now - this.lastAt > this.config.shakeMaxGapMs) {
      return this.invalidate(`Más de ${this.config.shakeMaxGapMs} ms sin una muestra de aceleración.`);
    }
    if (!this.candidate) {
      if (!this.profile.assisted && this.observation && now - this.observation.at > this.config.shakeMaxMs) {
        this.finishAttempt(this.observation.reason);
      }
      return null;
    }
    if (now - this.candidate.at <= this.config.shakeMaxMs) return null;
    this.lastRejection = this.candidate.brakeConfirmed ? 'Faltó reposo tras el frenado.' : 'Se agotó la ventana para el frenado.';
    this.interrupt(this.lastRejection);
    return { state: 'resting', vertical: null, reason: this.lastRejection };
  }

  stationary(up, at, projected, quiet) {
    const { maxTilt, restMs } = this.profile;
    if (!quiet) {
      this.rest = null;
      return false;
    }
    if (!this.rest || (maxTilt !== undefined && dot(up, this.rest.up) < Math.cos(rad(maxTilt)))) {
      this.rest = { up, at, mean: projected, count: 1 };
      return false;
    }
    this.rest.count++;
    this.rest.mean += (projected - this.rest.mean) / this.rest.count;
    this.rest.ready = this.rest.count >= 3 && at - this.rest.at >= restMs;
    return this.rest.ready;
  }

  update(sample, orientation, now, context = {}) {
    const previousAttempt = this.lastAttempt;
    const previousCandidate = this.candidate;
    const at = sample?.at;
    if (this.profile.assisted && ['preparing', 'prepared'].includes(context.gate) &&
      !this.observation && Number.isFinite(at)) {
      this.beginAttempt(at, context.source, 'No se confirmó la sacudida preparada.');
    }
    const result = this.detect(sample, orientation, now, context);
    const completed = this.lastAttempt !== previousAttempt ? this.lastAttempt : null;
    const attempt = this.observation ?? completed;
    if (!attempt || (Number.isFinite(at) && at < attempt.at)) return result;
    const t = (Number.isFinite(at) ? at : now) - attempt.at;
    const candidate = this.candidate ?? previousCandidate;
    const direction = result.event?.direction ?? result.direction ??
      (candidate ? (candidate.axis ? '3d' : candidate.sign < 0 ? 'down' : 'up') : null);
    const synchronization = relativeSync(context.synchronization, attempt.at);
    if (synchronization) attempt.synchronization = synchronization;
    const row = { tMs: t, acceleration: sample?.acceleration ?? null, kind: sample?.kind ?? null,
      vertical: result.vertical, lateral: this.lastLateral, gapMs: this.lastGapMs,
      orientationAgeMs: Number.isFinite(orientation?.at) && Number.isFinite(at) ? at - orientation.at : null,
      deliveryMs: Number.isFinite(at) ? now - at : null, relative: orientation?.relative ?? null,
      preparation: context.gate ?? null, candidate: direction,
      phase: result.state === 'tracking' ? (candidate?.braking ? 'braking' : 'impulse') : result.state,
      reason: result.reason ?? completed?.reason ?? null, synchronization };
    if (t > traceMs || attempt.samples.length >= traceSamples) attempt.omitted++;
    else attempt.samples.push(row);
    attempt.recent.push(row);
    if (attempt.recent.length > 6) attempt.recent.shift();
    return result;
  }

  detect(sample, orientation, now, context) {
    const c = this.config;
    const p = this.profile;
    const { at, acceleration, kind } = sample ?? {};
    if (context.synchronization?.state === 'discarded') return this.invalidate(context.synchronization.reason);
    const up = worldUp(orientation);
    if (!Number.isFinite(now) || !Number.isFinite(at) || at > now || now - at > c.shakeMaxSkewMs || at <= this.lastAt) {
      return this.invalidate('Aceleración tardía, duplicada o sin marca de tiempo.');
    }
    if (!up || !Number.isFinite(orientation.at) || orientation.at > at || at - orientation.at > c.shakeMaxSkewMs) {
      return this.invalidate('No hay orientación reciente que preceda a esta aceleración.');
    }
    if (!validShakeAcceleration(sample, c)) return this.invalidate('Aceleración incompleta o saturada.');
    const gap = at - this.lastAt;
    if (this.kind && kind !== this.kind) this.invalidate('La fuente de aceleración cambió.');
    else if (this.kind && gap > c.shakeMaxGapMs) this.invalidate('Se interrumpió la cadencia de aceleración.');
    this.kind = kind;
    this.lastAt = at;
    this.lastGapMs = Number.isFinite(gap) ? gap : null;

    const projected = dot(acceleration, up);
    const lateral = this.lastLateral = Math.sqrt(Math.max(0, dot(acceleration, acceleration) - projected ** 2));
    if (kind === 'with-gravity' && this.gravity === null) {
      if (this.stationary(up, at, projected,
        Math.abs(projected - c.shakeGravity) <= c.shakeGravityTolerance && lateral <= p.quiet)) {
        this.gravity = this.rest.mean;
      } else return { state: 'gravity', vertical: null };
    }
    const vertical = projected - (this.gravity ?? 0);
    if (at < this.cooldownUntil) return { state: 'cooldown', vertical };

    if (p.assisted) {
      const linear = this.gravity === null ? acceleration : Object.fromEntries(
        axes.map(axis => [axis, acceleration[axis] - this.gravity * up[axis]]));
      return this.detectAssisted(linear, up, vertical, lateral, projected, at, context);
    }
    const ready = this.rest?.ready && dot(up, this.rest.up) >= Math.cos(rad(p.maxTilt));
    this.observe(at, vertical, lateral, ready, context.source);
    let reason;
    if (this.candidate) {
      const result = this.track(up, vertical, lateral, at);
      if (result.state) return result;
      reason = result.reason;
      this.lastRejection = reason;
    } else if (ready && Math.abs(vertical) >= p.impulse && lateral <= p.maxLateral) {
      this.candidate = { at, up, sign: Math.sign(vertical), impulseConfirmed: false,
        brakeAt: null, brakePeak: false, braking: false, brakeConfirmed: false };
      this.rest = null;
      this.lastRejection = null;
      return { state: 'tracking', vertical, direction: vertical < 0 ? 'down' : 'up' };
    }
    const quiet = Math.abs(vertical) <= p.quiet && lateral <= p.quiet;
    return { state: this.stationary(up, at, projected, quiet) ? 'ready' : 'resting', vertical, reason };
  }

  detectAssisted(linear, up, vertical, lateral, projected, at, context) {
    const p = this.profile;
    const magnitude = norm(linear);
    const ready = this.rest?.ready;
    this.observe(at, vertical, lateral, ready, context.source);
    let reason;
    if (this.candidate) {
      const result = this.trackAssisted(linear, vertical, at);
      if (result.state) return result;
      reason = this.lastRejection = result.reason;
    } else if (context.enabled && ready && magnitude >= p.impulse) {
      const axis = Object.fromEntries(axes.map(name => [name, linear[name] / magnitude]));
      this.candidate = { at, axis, impulseConfirmed: false, braking: false,
        impulseEvidence: evidence(null, at, magnitude, p.impulse, p) };
      this.rest = null;
      this.lastRejection = null;
      return { state: 'tracking', vertical, direction: '3d' };
    }
    return { state: this.stationary(up, at, projected, magnitude <= p.quiet) ? 'ready' : 'resting', vertical, reason };
  }

  trackAssisted(linear, vertical, at) {
    const p = this.profile;
    const c = this.config;
    const candidate = this.candidate;
    const elapsed = at - candidate.at;
    const signed = dot(linear, candidate.axis);
    const braking = -signed >= p.brake * p.support;
    let reason;
    if (elapsed > c.shakeMaxMs) reason = 'Se agotó la ventana para el frenado.';
    else if (braking && !candidate.impulseConfirmed) reason = 'Impulso inicial sin apoyo temporal suficiente.';
    else if (candidate.braking && signed >= p.impulse) reason = 'El impulso reapareció durante el frenado.';
    if (reason) {
      this.interrupt(reason);
      return { reason };
    }
    if (!candidate.impulseConfirmed && elapsed <= c.shakeMinMs) {
      const lobe = evidence(candidate.impulseEvidence, at, signed, p.impulse, p);
      candidate.impulseEvidence = lobe;
      candidate.impulseConfirmed = enough(lobe, p.impulse, p.impulseArea);
    }
    if (braking) candidate.braking = true;
    if (elapsed >= p.brakeMinMs) {
      const lobe = evidence(candidate.brakeEvidence, at, -signed, p.brake, p);
      candidate.brakeEvidence = lobe;
      if (enough(lobe, p.brake, p.brakeArea)) return this.confirm('3d', at, vertical);
    }
    return { state: 'tracking', vertical, direction: '3d' };
  }

  track(up, vertical, lateral, at) {
    const c = this.config;
    const p = this.profile;
    const candidate = this.candidate;
    const elapsed = at - candidate.at;
    const signed = candidate.sign * vertical;
    const aligned = dot(up, candidate.up) >= Math.cos(rad(p.maxTilt)) && lateral <= p.maxLateral;
    const braking = signed <= -p.brake * p.support;
    if (!aligned || elapsed > c.shakeMaxMs || (braking && !candidate.impulseConfirmed) ||
      (candidate.braking && signed >= p.impulse)) {
      const reason = !aligned ? 'Cambió la inclinación o hubo demasiada aceleración lateral.'
        : elapsed > c.shakeMaxMs ? (candidate.brakeConfirmed ? 'Faltó reposo tras el frenado.' : 'Se agotó la ventana para el frenado.')
          : !candidate.impulseConfirmed ? 'Faltó una segunda muestra del impulso inicial.'
            : 'El impulso reapareció durante el frenado.';
      this.interrupt(reason);
      return { reason };
    }
    const withinImpulse = p.supportMs === 0 || elapsed <= c.shakeMinMs;
    if (withinImpulse && signed >= p.impulse * p.support && elapsed >= p.supportMs) candidate.impulseConfirmed = true;
    // El frenado puede comenzar temprano; se confirma con dos muestras dentro de la ventana.
    if (braking) candidate.braking = true;
    if (braking && elapsed >= c.shakeMinMs) {
      candidate.brakeAt ??= at;
      if (signed <= -p.brake) candidate.brakePeak = true;
    } else {
      candidate.brakeAt = null;
      candidate.brakePeak = false;
    }
    const direction = candidate.sign > 0 ? 'up' : 'down';
    const settled = p.settleLimit === undefined || (candidate.brakeConfirmed &&
      Math.abs(vertical) <= p.settleLimit && lateral <= p.settleLimit);
    candidate.brakeConfirmed ||= candidate.brakePeak && at !== candidate.brakeAt && at - candidate.brakeAt >= p.supportMs;
    if (!candidate.brakeConfirmed || !settled) {
      return { state: 'tracking', vertical, direction };
    }
    return this.confirm(direction, at, vertical);
  }

  confirm(direction, at, vertical) {
    // Ambos sentidos entran en pausa para consumir su frenado y posibles rebotes.
    const assisted = this.profile.assisted === true;
    this.cooldownUntil = at + this.config.shakeCooldownMs;
    const code = assisted ? SHAKE_COMMANDS.down : SHAKE_COMMANDS[direction];
    this.interrupt(assisted ? 'Sacudida asistida confirmada. CLAXON.'
      : code === undefined ? 'Ascenso confirmado. Sin acción.' : 'Descenso confirmado. CLAXON.');
    return code === undefined ? { state: 'cooldown', vertical }
      : { state: 'cooldown', vertical, event: assisted ? { direction, code, at, assisted } : { direction, code, at } };
  }
}

// Los botones del simulador producen dos fases sintéticas. Las interpreta el mismo detector.
export function simulatedAcceleration(direction, elapsed, orientation, assisted = false) {
  if (!['up', 'down'].includes(direction) || elapsed < 0 || elapsed >= 300) return null;
  const up = worldUp(orientation);
  if (!up) return null;
  const first = direction === 'up' ? 7 : -7;
  const brakeStart = assisted ? 115 : 130;
  const brakeEnd = assisted ? 290 : 235;
  const vertical = elapsed < 115 ? first : elapsed < brakeStart || elapsed >= brakeEnd ? 0 : -first;
  return Object.fromEntries(axes.map(axis => [axis, up[axis] * vertical]));
}
