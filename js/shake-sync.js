import { CONFIG, SHAKE_SYNC } from './config.js';
import { deviceAngles, deviceRotation, normalizeRotation, rotationDot } from './rotation.js';

function interpolate(before, after, at) {
  const left = deviceRotation(before);
  const right = deviceRotation(after);
  const dot = rotationDot(left, right);
  // Arco corto, también cuando los ángulos de Euler atraviesan una singularidad.
  const aligned = dot < 0 ? right.map(value => -value) : right;
  const fraction = (at - before.at) / (after.at - before.at);
  const angle = Math.acos(Math.min(1, Math.abs(dot)));
  const scale = Math.sin(angle);
  const a = scale < 1e-6 ? 1 - fraction : Math.sin((1 - fraction) * angle) / scale;
  const b = scale < 1e-6 ? fraction : Math.sin(fraction * angle) / scale;
  return { ...deviceAngles(normalizeRotation(left.map((value, i) => a * value + b * aligned[i]))),
    at, relative: before.relative };
}

export class ShakeSynchronizer {
  constructor() {
    this.history = [];
    this.queue = [];
    this.barrier = -Infinity;
    this.processed = -Infinity;
    this.discarded = 0;
    this.delayed = 0;
    this.last = null;
  }

  get pending() { return this.queue.length; }
  get oldestAt() { return this.queue[0]?.at; }
  get deadline() { return this.queue[0]?.deadline; }

  get diagnostics() {
    return { ...this.last, pending: this.pending, buffered: this.history.length, discarded: this.discarded, delayed: this.delayed };
  }

  remember(sample, receivedAt) {
    if (sample.at < this.barrier || this.history.some(item => item.at === sample.at)) return false;
    this.history.push({ ...sample, receivedAt });
    this.history.sort((a, b) => b.at - a.at);
    this.history = this.history.filter(item => this.history[0].at - item.at <= SHAKE_SYNC.historyMs).slice(0, SHAKE_SYNC.historyLimit);
    return true;
  }

  canReorder(at) {
    return this.pending > 0 && at >= this.barrier && at > this.processed && !this.queue.some(item => item.at === at);
  }

  enqueue(sample, at, receivedAt) {
    const item = { sample, at, receivedAt, deadline: Math.min(receivedAt + SHAKE_SYNC.waitMs, at + CONFIG.shakeMaxSkewMs) };
    if (at < this.barrier) {
      this.report('discarded', item, receivedAt, null, null, 'Aceleración anterior al cambio de referencia o al desarme.');
      return null;
    }
    if (at <= this.processed || this.queue.some(entry => entry.at === at)) {
      return this.report('discarded', item, receivedAt, null, null, 'Aceleración duplicada o anterior a una muestra ya procesada.');
    }
    if (this.pending >= SHAKE_SYNC.queueLimit) {
      return this.report('discarded', item, receivedAt, null, null, 'Búfer de aceleración lleno.');
    }
    this.queue.push(item);
    this.queue.sort((a, b) => a.at - b.at);
    return null;
  }

  reject(at, now, reason) {
    const before = this.history.find(sample => sample.at <= at && at !== null);
    const after = this.history.findLast(sample => sample.at > at && at !== null);
    return this.report('discarded', { at, receivedAt: now }, now, before, after, reason);
  }

  report(state, item, now, before, after, reason = null, late = null) {
    if (state === 'discarded') this.discarded++;
    const at = item?.at ?? null;
    this.last = { state, motionAt: at, motionReceivedAt: item?.receivedAt ?? null,
      beforeAt: before?.at ?? null, beforeReceivedAt: before?.receivedAt ?? null,
      afterAt: after?.at ?? null, afterReceivedAt: after?.receivedAt ?? null,
      lateAt: late?.at ?? null, lateReceivedAt: late?.receivedAt ?? null,
      ageMs: before && at !== null ? at - before.at : null,
      waitedMs: item ? now - item.receivedAt : null, reason };
    return this.diagnostics;
  }

  take(now) {
    const item = this.queue[0];
    if (!item) return null;
    const { at, deadline } = item;
    const history = this.history.filter(sample => sample.receivedAt <= deadline);
    const before = history.find(sample => sample.at <= at);
    const after = history.findLast(sample => sample.at > at);
    const age = before ? at - before.at : Infinity;
    const fresh = age <= CONFIG.shakeMaxSkewMs;
    let orientation, state, reason, late;
    if (now - at > CONFIG.shakeMaxSkewMs) {
      reason = 'La aceleración superó su antigüedad máxima antes de emparejarse.';
    } else if (age === 0) {
      orientation = before;
      state = 'exact';
    } else if (fresh && after && after.at - before.at <= SHAKE_SYNC.interpolationSpanMs) {
      orientation = interpolate(before, after, at);
      state = 'interpolated';
    } else if (age <= SHAKE_SYNC.immediateAgeMs || (now >= deadline && fresh)) {
      orientation = before;
      state = 'previous';
    } else if (now < deadline) {
      this.report('pending', item, now, before, after, 'Esperando una orientación previa o dos muestras que encierren la aceleración.');
      return null;
    } else {
      late = this.history.find(sample => sample.receivedAt > deadline && sample.at <= at && at - sample.at <= CONFIG.shakeMaxSkewMs);
      reason = late ? 'La orientación previa válida llegó después del plazo de sincronización.'
        : before ? `La orientación previa superó ${CONFIG.shakeMaxSkewMs} ms y no hubo un intervalo válido.`
          : after ? 'Solo se recibió orientación posterior dentro del plazo.'
            : 'No llegó orientación del mismo marco dentro del plazo.';
    }
    this.queue.shift();
    this.processed = at;
    if (orientation && now > item.receivedAt) this.delayed++;
    const synchronization = this.report(state ?? 'discarded', item, now, before, after, reason, late);
    return { ...item, orientation, synchronization };
  }

  cancel(reason, now, clearHistory = false, barrier = now) {
    const first = this.queue[0];
    const dropped = this.pending;
    const before = first ? this.history.find(sample => sample.at <= first.at) : null;
    const after = first ? this.history.findLast(sample => sample.at > first.at) : null;
    this.queue.length = 0;
    this.barrier = barrier;
    if (clearHistory) this.history.length = 0;
    if (!dropped && !clearHistory) return null;
    this.discarded += dropped;
    return { ...this.report('cancelled', first, now, before, after, reason), dropped };
  }
}
