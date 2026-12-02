import { CONFIG } from './config.js';
import { validAngles } from './orientation-engine.js';

export function portraitScreen(platform) {
  const type = platform.screen?.orientation?.type;
  if (type) return type.startsWith('portrait');
  if (typeof platform.orientation === 'number') return Math.abs(platform.orientation) % 180 === 0;
  return platform.matchMedia?.('(orientation: portrait)').matches ?? false;
}

const finite = value => Number.isFinite(value) ? value : null;

function vector(source) {
  return { x: finite(source?.x), y: finite(source?.y), z: finite(source?.z) };
}

export function readMotion(event) {
  const linear = vector(event.acceleration);
  const withGravity = vector(event.accelerationIncludingGravity);
  const acceleration = Object.values(linear).every(Number.isFinite) ? linear
    : Object.values(withGravity).some(Number.isFinite) ? withGravity : linear;
  const angularRate = Object.fromEntries(['alpha', 'beta', 'gamma']
    .map(axis => [axis, finite(event.rotationRate?.[axis])]));
  const kind = acceleration === withGravity ? 'with-gravity'
    : Object.values(linear).some(Number.isFinite) ? 'linear' : 'unavailable';
  return { acceleration, angularRate, kind };
}

function requestPermission(api) {
  try {
    return Promise.resolve(typeof api.requestPermission === 'function' ? api.requestPermission() : 'granted');
  } catch (error) {
    return Promise.reject(error);
  }
}

export class SensorManager {
  constructor({ platform = window, clock = () => platform.performance.now(),
    onOrientation, onMotion, onStatus, onFault, config = CONFIG }) {
    Object.assign(this, { platform, clock, onOrientation, onMotion, onStatus, onFault, config });
    this.generation = 0;
    this.state = 'off';
  }

  status(state, description) {
    this.state = state;
    this.onStatus(state, description);
  }

  async activate() {
    if (this.state !== 'off') return;
    const platform = this.platform;
    if (!platform.isSecureContext || !platform.DeviceOrientationEvent) {
      this.status('off', 'Orientación requiere un navegador con sensores y contexto seguro.');
      return;
    }
    if (!portraitScreen(platform)) {
      this.status('off', 'Coloca el teléfono en vertical para activar sensores.');
      return;
    }
    const generation = ++this.generation;
    // Invocar ambos métodos durante el mismo gesto del usuario, antes del primer await.
    const orientationAccess = requestPermission(platform.DeviceOrientationEvent);
    const motionAccess = platform.DeviceMotionEvent
      ? requestPermission(platform.DeviceMotionEvent) : Promise.resolve('unavailable');
    this.status('pending', 'Solicitando acceso a los sensores.');
    const [orientation, motion] = await Promise.allSettled([orientationAccess, motionAccess]);
    if (generation !== this.generation) return;
    if (orientation.status !== 'fulfilled' || orientation.value !== 'granted') {
      this.status('off', 'Permiso de orientación denegado o no disponible.');
      return;
    }
    if (!portraitScreen(platform)) {
      this.status('off', 'Se requiere orientación vertical.');
      return;
    }
    const motionGranted = motion.status === 'fulfilled' && motion.value === 'granted';
    this.listeners = new AbortController();
    this.lastOrientation = this.clock();
    this.lastMotion = -Infinity;
    this.motionWaiting = motionGranted;
    this.motionDeadline = this.lastOrientation + this.config.sampleMaxAgeMs;
    const options = { signal: this.listeners.signal };
    platform.addEventListener('deviceorientation', this.receiveOrientation, options);
    if (motionGranted) platform.addEventListener('devicemotion', this.receiveMotion, options);
    this.status('waiting', 'Esperando una lectura válida de orientación.');
    if (!motionGranted) this.onMotion(null, 'Aceleración sin permiso o no disponible.');
  }

  timestamp(event, now) {
    const stamp = event.timeStamp;
    if (!Number.isFinite(stamp)) return null;
    const at = stamp > 1e12 ? stamp - this.platform.performance.timeOrigin : stamp;
    return at >= 0 && at <= now && now - at <= this.config.sampleMaxAgeMs ? at : null;
  }

  receiveOrientation = event => {
    if (!portraitScreen(this.platform)) return this.deactivate('Usa el teléfono en vertical.');
    const now = this.clock();
    const at = this.timestamp(event, now);
    const sample = { alpha: event.alpha, beta: event.beta, gamma: event.gamma, at };
    if (at === null || !validAngles(sample) || (this.hasSample && at <= this.lastOrientation)) {
      if (this.state !== 'invalid') this.status('invalid', 'Muestra de orientación inválida o atrasada.');
      this.onFault('Orientación inválida o atrasada.');
      return;
    }
    this.lastOrientation = at;
    this.hasSample = true;
    if (this.state !== 'active') this.status('active', 'Orientación recibida del dispositivo.');
    this.onOrientation(sample, now);
  };

  receiveMotion = event => {
    const at = this.timestamp(event, this.clock());
    if (at === null || at <= this.lastMotion) return;
    this.lastMotion = at;
    this.motionWaiting = true;
    this.motionDeadline = at + this.config.sampleMaxAgeMs;
    this.onMotion(readMotion(event));
  };

  check(now = this.clock()) {
    if (!this.listeners) return;
    if (this.state !== 'stale' && now - this.lastOrientation > this.config.sampleMaxAgeMs) {
      this.status('stale', 'Sin muestras recientes de orientación.');
      this.onFault('Orientación sin muestras recientes.');
    }
    if (this.motionWaiting && now > this.motionDeadline) {
      this.motionWaiting = false;
      this.onMotion(null, 'Sin muestras recientes de aceleración.');
    }
  }

  deactivate(reason = 'Sensores desactivados.') {
    this.generation++;
    this.listeners?.abort();
    this.listeners = null;
    this.hasSample = false;
    this.status('off', reason);
    this.onMotion(null);
    this.onFault(reason);
  }
}
