import { COMMANDS, CONFIG, STOP } from './config.js';
import { API_STATUS } from './api-client.js';
import { WSS_STATUS } from './ws-client.js';

export const byId = id => document.getElementById(id);

function write(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

const fixed = (value, places = 1) => Number.isFinite(value) ? value.toFixed(places) : '—';
const sensorLabels = {
  off: 'Desactivados', pending: 'Permiso', waiting: 'En espera', active: 'Activos',
  invalid: 'Lectura inválida', stale: 'Sin muestras', sim: 'Simulados',
};
const stateLabels = { DESARMADO: 'Desarmado', ARMADO: 'Armado', LOCAL: 'Simulando', ERROR: 'Error' };

export class ControlView {
  constructor() {
    this.phone = byId('phone');
    this.compass = byId('compass-dial');
    this.directions = Array.from(document.querySelectorAll('[data-direction]'));
    for (const button of this.directions) {
      const command = COMMANDS[Number(button.dataset.direction)];
      write(button, command.arrow);
      button.setAttribute('aria-label', command.label);
    }
    this.angles = ['alpha', 'beta', 'gamma'].map(axis => [axis, byId('angle-' + axis)]);
    this.acceleration = ['x', 'y', 'z'].map(axis => [axis, byId('accel-' + axis)]);
    for (const output of document.querySelectorAll('.stage output, .readouts output')) {
      output.setAttribute('aria-live', 'off');
    }

    write(byId('api-status'), API_STATUS.api);
    write(byId('rds-status'), API_STATUS.database);
    write(byId('http-status'), API_STATUS.http);
    write(byId('wss-status'), WSS_STATUS.connection);
    write(byId('ws-event'), WSS_STATUS.event);
  }

  setSource(simulation) {
    write(byId('source-label'), simulation ? 'Simulación de escritorio' : 'Sensores del dispositivo');
    write(byId('sim-toggle'), simulation ? 'Salir de simulación' : 'Activar simulación');
    byId('sim-toggle').setAttribute('aria-pressed', String(simulation));
    byId('sim-fields').disabled = !simulation;
  }

  sensor(state, detail) {
    const badge = byId('sensor-status');
    badge.dataset.tone = state;
    write(badge, sensorLabels[state]);
    write(byId('sensors'), ['off', 'sim'].includes(state) ? 'Activar sensores'
      : ['pending', 'waiting'].includes(state) ? 'Cancelar activación' : 'Desactivar sensores');
    this.hint(detail);
  }

  hint(detail) {
    write(byId('sensor-hint'), detail);
  }

  state(state) {
    const badge = byId('state-badge');
    badge.dataset.state = state;
    write(badge, stateLabels[state]);
    byId('enable').setAttribute('aria-pressed', String(state === 'ARMADO' || state === 'LOCAL'));
  }

  orientation(sample, result, neutral) {
    for (const [axis, node] of this.angles) write(node, fixed(sample?.[axis]));
    const relative = result?.relative;
    write(byId('heading-value'), relative ? fixed(relative.alpha, 0) + '°' : '—');
    write(byId('neutral-value'), neutral
      ? `α ${fixed(neutral.alpha, 0)}° · β ${fixed(neutral.beta, 0)}° · γ ${fixed(neutral.gamma, 0)}°` : 'Sin calibrar');
    const clamp = value => Math.max(-45, Math.min(45, value ?? 0));
    this.phone.style.setProperty('--pitch', clamp(relative?.beta) + 'deg');
    this.phone.style.setProperty('--roll', clamp(relative?.gamma) + 'deg');
    this.phone.style.setProperty('--twist', clamp(relative?.alpha) + 'deg');
    this.compass.style.setProperty('--heading', (relative?.alpha ?? 0) + 'deg');
  }

  motion(data, detail) {
    for (const [axis, node] of this.acceleration) write(node, fixed(data?.acceleration[axis], 2));
    this.motionDetail = detail;
    this.motionKind = data?.kind;
  }

  shake(result, simulation) {
    const label = this.motionKind === 'linear' ? 'Acel. lineal' : this.motionKind === 'with-gravity'
      ? 'Acel. con gravedad' : 'Sin aceleración';
    const messages = {
      unavailable: 'Sacudidas no disponibles', gravity: 'Validando gravedad',
      resting: 'Esperando reposo', ready: 'Detector listo',
      tracking: 'Impulso y frenado', cooldown: 'Pausa de sacudidas',
    };
    const prefix = simulation ? 'Datos simulados' : (this.motionDetail ?? label).replace(/\.$/, '');
    const note = byId('motion-note');
    note.dataset.shakeState = result.state;
    const vertical = Number.isFinite(result.vertical) ? ' · Vertical ' + fixed(result.vertical) + ' m/s²' : '';
    write(note, prefix + ' · ' + messages[result.state] + vertical);
  }

  intent(intent, active) {
    const labels = { invalid: 'Sin lectura válida', uncalibrated: 'Sin calibrar', calibrating: 'Calibrando',
      neutral: 'Neutral', conflict: 'Conflicto · Detener', stop: intent?.direction === 'down' ? 'Sacudida descendente' : 'Parada',
      shake: 'Sacudida ascendente', suspended: intent?.tracking ? 'Reconociendo sacudida' : 'Vuelve a neutral' };
    write(byId('gesture'), labels[intent?.kind] ?? COMMANDS[intent?.code]?.label ?? '—');
    for (const button of this.directions) {
      const code = Number(button.dataset.direction);
      button.dataset.preview = String(code === intent?.code);
      button.dataset.active = String(code === active);
    }
    byId('neutral-stop').dataset.neutral = String(intent?.kind === 'neutral' || active === STOP);
  }

  command(command, reason) {
    write(byId('command'), command.name + ' · Local');
    this.log(command.name + ' · ' + reason, command.code);
  }

  log(message, code) {
    const list = byId('console-log');
    const time = document.createElement('time');
    const now = new Date();
    time.dateTime = now.toISOString();
    time.textContent = now.toLocaleTimeString('es-MX', { hour12: false });
    const entry = document.createElement('li');
    if (code !== undefined) entry.dataset.code = String(code);
    const description = document.createElement('span');
    description.textContent = message;
    entry.append(time, description);
    list.append(entry);
    while (list.childElementCount > CONFIG.logLimit) list.firstElementChild.remove();
    list.scrollTop = list.scrollHeight;
  }
}

// Captura de un solo puntero o tecla por botón. Soltar o perder captura termina la acción.
export function bindHeld(button, start, end) {
  let active = null;
  const push = (type, id) => {
    if (active) return;
    active = { type, id };
    start();
  };
  const release = (type, id) => {
    if (active?.type !== type || active.id !== id) return;
    active = null;
    end();
  };
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0 || active) return;
    try {
      button.setPointerCapture(event.pointerId);
    } catch {
      return;
    }
    push('pointer', event.pointerId);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(name, event => release('pointer', event.pointerId));
  }
  button.addEventListener('keydown', event => {
    if (!['Space', 'Enter'].includes(event.code)) return;
    event.preventDefault();
    if (!event.repeat) push('key', event.code);
  });
  button.addEventListener('keyup', event => {
    if (!['Space', 'Enter'].includes(event.code)) return;
    event.preventDefault();
    release('key', event.code);
  });
  button.addEventListener('blur', () => {
    if (active?.type === 'key') release('key', active.id);
  });
}
