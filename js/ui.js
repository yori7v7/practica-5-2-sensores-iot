import { COMMANDS, CONFIG, SHAKE_COMMANDS, SHAKE_PROFILES, STOP } from './config.js';
import { API_STATUS } from './api-client.js';
import { WSS_STATUS } from './ws-client.js';
import { circularDifference } from './rotation.js';

export const byId = id => document.getElementById(id);

function write(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

const fixed = (value, places = 1) => Number.isFinite(value) ? value.toFixed(places) : '—';
const sensorLabels = {
  off: 'Desactivados', pending: 'Permiso', waiting: 'En espera', active: 'Activos',
  invalid: 'Lectura inválida', stale: 'Sin muestras', sim: 'Simulados',
  paused: 'En pausa', resuming: 'En espera',
};
const stateLabels = { DESARMADO: 'Desarmado', ARMADO: 'Armado', LOCAL: 'Simulando', ERROR: 'Error' };
const syncLabels = { exact: 'exacta', previous: 'previa', interpolated: 'interpolada', pending: 'en espera',
  discarded: 'descartada', cancelled: 'cancelada' };
const shakeLabels = { unavailable: 'no disponible', gravity: 'validando gravedad', resting: 'esperando reposo',
  ready: 'listo', tracking: 'impulso y frenado', cooldown: 'en pausa' };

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
    write(byId('heading-value'), relative ? fixed(relative.heading, 0) + '°' : '—');
    write(byId('neutral-value'), neutral
      ? `α ${fixed(neutral.alpha, 0)}° · β ${fixed(neutral.beta, 0)}° · γ ${fixed(neutral.gamma, 0)}°` : 'Sin calibrar');
    this.drawPhone(result?.kind === 'neutral' ? null : result?.pose, sample?.at);
    this.compass.style.setProperty('--heading', (relative?.heading ?? 0) + 'deg');
  }

  drawPhone(target, at) {
    const { visualTimeMs, visualGain, visualTiltLimit, visualTurnLimit, updateMs } = CONFIG;
    const previous = this.phonePose ?? { at: at - updateMs, forward: 0, right: 0, heading: 0 };
    const weight = 1 - Math.exp(-Math.max(0, at - previous.at) / visualTimeMs);
    const damp = axis => previous[axis] + (target[axis] - previous[axis]) * weight;
    const pose = target && Number.isFinite(at) ? { at, forward: damp('forward'), right: damp('right'),
      heading: circularDifference(previous.heading + circularDifference(target.heading, previous.heading) * weight, 0) }
      : { at, forward: 0, right: 0, heading: 0 };
    this.phonePose = Number.isFinite(at) ? pose : null;
    const degrees = (value, limit) => Math.max(-limit, Math.min(limit, value * visualGain)).toFixed(2) + 'deg';
    this.phone.style.setProperty('--pitch', degrees(pose.forward, visualTiltLimit));
    this.phone.style.setProperty('--roll', degrees(pose.right, visualTiltLimit));
    this.phone.style.setProperty('--yaw', degrees(pose.heading, visualTurnLimit));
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

  diagnostics(orientation, shake, intent, pending, { profile, gapMs, lateral, rejection, attempt }, sync) {
    const output = byId('gesture-debug-values');
    if (!output.parentElement.open) return;
    const { wheel, relative } = orientation ?? {};
    const candidate = shake.state === 'tracking'
      ? (profile === SHAKE_PROFILES.assisted.label ? 'CLAXON' : COMMANDS[SHAKE_COMMANDS[shake.direction]]?.name ?? 'Ascenso sin acción')
      : COMMANDS[pending ?? intent.code]?.name ?? '—';
    const reason = shake.reason ?? intent.reason ?? (
      shake.state === 'gravity' ? 'Esperando una referencia fiable de gravedad.'
        : shake.state === 'resting' ? 'El detector requiere reposo o más amplitud.' : '—');
    write(output, `Volante ${fixed(wheel?.angle)}° · Desviación ${fixed(wheel?.swing)}° · Rumbo ${fixed(relative?.heading)}° · ` +
      `Inclinación frontal ${fixed(relative?.forward)}° · Lateral ${fixed(relative?.right)}° · ` +
      `Vertical ${fixed(shake.vertical)} m/s² · Lateral ${fixed(lateral)} m/s² · Intervalo de aceleración ${fixed(gapMs)} ms · ` +
      `Perfil activo ${profile} · Candidato ${candidate} · Detector ${shake.state} · Motivo ${reason} · Último rechazo ${rejection ?? '—'}`);
    write(byId('shake-last-attempt'), attempt
      ? `Historial · Último intento guardado (${attempt.profile}) · Vertical mín. ${fixed(attempt.verticalMin, 2)} / máx. ${fixed(attempt.verticalMax, 2)} m/s² · ` +
        `Lateral máx. ${fixed(attempt.lateralMax, 2)} m/s² · Intervalo ${fixed(attempt.gapMin)}–${fixed(attempt.gapMax || null)} ms · ${attempt.reason}`
      : 'El último intento se mostrará aquí al terminar.');
    write(byId('shake-sync-status'), `Sincronización ${syncLabels[sync.state] ?? 'sin muestras'} · Pendientes ${sync.pending} · ` +
      `Orientaciones ${sync.buffered} · Recuperadas con espera ${sync.delayed} · Descartes ${sync.discarded} · ` +
      `Aceleración ${fixed(sync.motionAt)} ms · Orientación previa ${fixed(sync.beforeAt)} ms · ` +
      `Posterior ${fixed(sync.afterAt)} ms · Edad previa ${fixed(sync.ageMs)} ms · ${sync.reason ?? '—'}`);
  }

  assistance(status) {
    const panel = byId('assisted-readiness');
    panel.hidden = status.profileId !== 'assisted';
    if (panel.hidden) return;
    panel.dataset.state = status.state;
    const { pose, conditions } = status;
    write(byId('assisted-phase'), `${status.profile} · ${status.held ? 'Habilitado' : 'Desarmado'} · ${status.phase}` +
      (status.outcome ? ` · ${status.outcome}` : ''));
    write(byId('assisted-pose'), `Rumbo filtrado/usado ${fixed(pose.heading)}° · Instantáneo ${fixed(pose.rawHeading)}° · ` +
      `Inclinación ${fixed(pose.tilt)}° · Volante ${fixed(pose.wheel)}° · Vertical física ${fixed(pose.vertical)}° ` +
      `(neutral ${fixed(pose.neutralVertical)}°, límite ${fixed(pose.verticalLimit)}°) · ` +
      `Acelerómetro ${shakeLabels[status.accelerometer]} · Sincronización ${syncLabels[status.synchronization] ?? 'sin muestras'}` +
      ` (${status.pending} pendientes) · Preparación ${status.preparationMs}/250 ms`);
    const fulfilled = conditions.filter(condition => condition.met).map(condition => condition.label);
    const unmet = conditions.filter(condition => !condition.met).map(condition => condition.label);
    write(byId('assisted-conditions'), `Para preparar · Cumple ${fulfilled.join(', ') || '—'} · Pendiente ${unmet.join(', ') || '—'}`);
  }

  intent(intent, active) {
    const labels = { invalid: 'Sin lectura válida', uncalibrated: 'Sin calibrar', calibrating: 'Calibrando',
      neutral: 'DETENER', conflict: 'Conflicto · Detener', stop: 'Parada',
      shake: intent?.assisted ? 'Sacudida asistida' : 'Sacudida descendente',
      suspended: intent?.tracking ? 'Reconociendo sacudida' : intent?.reason ?? 'Vuelve a neutral' };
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
