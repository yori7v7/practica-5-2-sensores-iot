import { CONFIG, SHAKE_COMMANDS, SHAKE_PROFILES } from './config.js';
import { validAngles } from './orientation-engine.js';

const rad = degrees => degrees * Math.PI / 180;
const axes = ['x', 'y', 'z'];
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = a => Math.hypot(a.x, a.y, a.z);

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
    this.profile = SHAKE_PROFILES.standard;
    this.reset();
  }

  reset() {
    this.lastAt = -Infinity;
    this.cooldownUntil = -Infinity;
    this.observation = null;
    this.lastAttempt = null;
    this.invalidate();
  }

  setProfile(key) {
    if (!Object.hasOwn(SHAKE_PROFILES, key)) return null;
    const profile = SHAKE_PROFILES[key];
    if (profile === this.profile) return null;
    this.profile = profile;
    return this.invalidate('Cambió la sensibilidad del claxon.');
  }

  get diagnostics() {
    return { profile: this.profile.label, gapMs: this.lastGapMs, lateral: this.lastLateral,
      rejection: this.lastRejection, attempt: this.lastAttempt };
  }

  invalidate(reason = 'Aceleración no disponible.') {
    this.kind = null;
    this.gravity = null;
    this.lastGapMs = null;
    this.lastLateral = null;
    this.lastRejection = reason;
    this.interrupt(reason);
    return { state: 'unavailable', vertical: null, reason };
  }

  interrupt(reason = 'Reconocimiento interrumpido.') {
    this.finishAttempt(reason);
    this.rest = null;
    this.candidate = null;
  }

  finishAttempt(reason) {
    if (!this.observation) return;
    this.lastAttempt = { ...this.observation, reason };
    this.observation = null;
  }

  observe(at, vertical, lateral, ready) {
    if (this.observation && !this.candidate && at - this.observation.at > this.config.shakeMaxMs) {
      this.finishAttempt(this.observation.reason);
    }
    if (!this.observation && this.rest?.ready && Math.max(Math.abs(vertical), lateral) >= Math.min(0.75, this.profile.quiet)) {
      this.observation = { at, profile: this.profile.label, verticalMin: vertical, verticalMax: vertical,
        lateralMax: lateral, gapMin: Infinity, gapMax: 0, reason: !ready ? 'La postura cambió desde el reposo.'
          : lateral > this.profile.maxLateral ? 'Aceleración lateral excesiva.' : 'No alcanzó el umbral de impulso.' };
    }
    const observation = this.observation;
    if (!observation) return;
    observation.verticalMin = Math.min(observation.verticalMin, vertical);
    observation.verticalMax = Math.max(observation.verticalMax, vertical);
    observation.lateralMax = Math.max(observation.lateralMax, lateral);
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
      if (this.observation && now - this.observation.at > this.config.shakeMaxMs) {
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
    if (!this.rest || dot(up, this.rest.up) < Math.cos(rad(maxTilt))) {
      this.rest = { up, at, mean: projected, count: 1 };
      return false;
    }
    this.rest.count++;
    this.rest.mean += (projected - this.rest.mean) / this.rest.count;
    this.rest.ready = this.rest.count >= 3 && at - this.rest.at >= restMs;
    return this.rest.ready;
  }

  update(sample, orientation, now) {
    const c = this.config;
    const p = this.profile;
    const { at, acceleration, kind } = sample ?? {};
    const up = worldUp(orientation);
    if (!Number.isFinite(now) || !Number.isFinite(at) || at > now || now - at > c.shakeMaxSkewMs || at <= this.lastAt) {
      return this.invalidate('Aceleración tardía, duplicada o sin marca de tiempo.');
    }
    if (!up || !Number.isFinite(orientation.at) || orientation.at > at || at - orientation.at > c.shakeMaxSkewMs) {
      return this.invalidate('No hay orientación reciente que preceda a esta aceleración.');
    }
    if (!['linear', 'with-gravity'].includes(kind) || !axes.every(axis => Number.isFinite(acceleration?.[axis])) ||
      norm(acceleration) > c.shakeMaxAcceleration) return this.invalidate('Aceleración incompleta o saturada.');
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

    const ready = this.rest?.ready && dot(up, this.rest.up) >= Math.cos(rad(p.maxTilt));
    this.observe(at, vertical, lateral, ready);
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
    // Ambos sentidos entran en pausa para consumir su frenado y posibles rebotes.
    this.cooldownUntil = at + c.shakeCooldownMs;
    const code = SHAKE_COMMANDS[direction];
    this.interrupt(code === undefined ? 'Ascenso confirmado. Sin acción.' : 'Descenso confirmado. CLAXON.');
    return code === undefined ? { state: 'cooldown', vertical }
      : { state: 'cooldown', vertical, event: { direction, code, at } };
  }
}

// Los botones del simulador producen dos fases sintéticas. Las interpreta el mismo detector.
export function simulatedAcceleration(direction, elapsed, orientation) {
  if (!['up', 'down'].includes(direction) || elapsed < 0 || elapsed >= 300) return null;
  const up = worldUp(orientation);
  if (!up) return null;
  const first = direction === 'up' ? 7 : -7;
  const vertical = elapsed < 115 ? first : elapsed < 130 || elapsed >= 235 ? 0 : -first;
  return Object.fromEntries(axes.map(axis => [axis, up[axis] * vertical]));
}
