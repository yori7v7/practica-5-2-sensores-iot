import { CONFIG, SHAKE_COMMANDS } from './config.js';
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
    this.reset();
  }

  reset() {
    this.lastAt = -Infinity;
    this.cooldownUntil = -Infinity;
    this.invalidate();
  }

  invalidate(reason = 'Aceleración no disponible.') {
    this.kind = null;
    this.gravity = null;
    this.lastGapMs = null;
    this.lastRejection = reason;
    this.interrupt();
    return { state: 'unavailable', vertical: null, reason };
  }

  interrupt() {
    this.rest = null;
    this.candidate = null;
  }

  expire(now) {
    if (this.kind && now - this.lastAt > this.config.shakeMaxGapMs) {
      return this.invalidate(`Más de ${this.config.shakeMaxGapMs} ms sin una muestra de aceleración.`);
    }
    if (!this.candidate || now - this.candidate.at <= this.config.shakeMaxMs) return null;
    this.interrupt();
    this.lastRejection = 'Se agotó la ventana para el frenado.';
    return { state: 'resting', vertical: null, reason: this.lastRejection };
  }

  stationary(up, at, projected, quiet) {
    if (!quiet) {
      this.rest = null;
      return false;
    }
    if (!this.rest || dot(up, this.rest.up) < Math.cos(rad(this.config.shakeMaxTilt))) {
      this.rest = { up, at, mean: projected, count: 1 };
      return false;
    }
    this.rest.count++;
    this.rest.mean += (projected - this.rest.mean) / this.rest.count;
    this.rest.ready = this.rest.count >= 3 && at - this.rest.at >= this.config.shakeRestMs;
    return this.rest.ready;
  }

  update(sample, orientation, now) {
    const c = this.config;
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
    if (kind !== this.kind) this.invalidate('La fuente de aceleración cambió.');
    else if (gap > c.shakeMaxGapMs) this.invalidate('Se interrumpió la cadencia de aceleración.');
    this.kind = kind;
    this.lastAt = at;
    this.lastGapMs = Number.isFinite(gap) ? gap : null;

    const projected = dot(acceleration, up);
    const lateral = Math.sqrt(Math.max(0, dot(acceleration, acceleration) - projected ** 2));
    if (kind === 'with-gravity' && this.gravity === null) {
      if (this.stationary(up, at, projected,
        Math.abs(projected - c.shakeGravity) <= c.shakeGravityTolerance && lateral <= c.shakeQuiet)) {
        this.gravity = this.rest.mean;
      } else return { state: 'gravity', vertical: null };
    }
    const vertical = projected - (this.gravity ?? 0);
    if (at < this.cooldownUntil) return { state: 'cooldown', vertical };

    let reason;
    if (this.candidate) {
      const result = this.track(up, vertical, lateral, at);
      if (result.state) return result;
      reason = result.reason;
      this.lastRejection = reason;
    } else {
      const ready = this.rest?.ready &&
        dot(up, this.rest.up) >= Math.cos(rad(c.shakeMaxTilt));
      if (ready && Math.abs(vertical) >= c.shakeThreshold && lateral <= c.shakeMaxLateral) {
        this.candidate = { at, up, sign: Math.sign(vertical), impulse: 1, brake: 0, braking: false };
        this.rest = null;
        this.lastRejection = null;
        return { state: 'tracking', vertical, direction: vertical < 0 ? 'down' : 'up' };
      }
    }
    const quiet = Math.abs(vertical) <= c.shakeQuiet && lateral <= c.shakeQuiet;
    return { state: this.stationary(up, at, projected, quiet) ? 'ready' : 'resting', vertical, reason };
  }

  track(up, vertical, lateral, at) {
    const c = this.config;
    const candidate = this.candidate;
    const elapsed = at - candidate.at;
    const signed = candidate.sign * vertical;
    const aligned = dot(up, candidate.up) >= Math.cos(rad(c.shakeMaxTilt)) && lateral <= c.shakeMaxLateral;
    const braking = signed <= -c.shakeBrake;
    if (!aligned || elapsed > c.shakeMaxMs || (braking && candidate.impulse < 2) ||
      (candidate.braking && signed >= c.shakeThreshold)) {
      this.interrupt();
      return { reason: !aligned ? 'Cambió la inclinación o hubo demasiada aceleración lateral.'
        : elapsed > c.shakeMaxMs ? 'Se agotó la ventana para el frenado.'
          : candidate.impulse < 2 ? 'Faltó una segunda muestra del impulso inicial.'
            : 'El impulso reapareció durante el frenado.' };
    }
    if (signed >= c.shakeThreshold) candidate.impulse++;
    // El frenado puede comenzar temprano; se confirma con dos muestras dentro de la ventana.
    if (braking) candidate.braking = true;
    candidate.brake = braking && elapsed >= c.shakeMinMs ? candidate.brake + 1 : 0;
    const direction = candidate.sign > 0 ? 'up' : 'down';
    if (candidate.brake < 2) return { state: 'tracking', vertical, direction };
    this.interrupt();
    // Ambos sentidos entran en pausa para consumir su frenado y posibles rebotes.
    this.cooldownUntil = at + c.shakeCooldownMs;
    const code = SHAKE_COMMANDS[direction];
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
  const vertical = elapsed < 120 ? first : elapsed < 150 ? 0 : -first;
  return Object.fromEntries(axes.map(axis => [axis, up[axis] * vertical]));
}
