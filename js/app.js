import { COMMANDS, CONFIG, STOP } from './config.js';
import { OrientationEngine } from './orientation-engine.js';
import { SensorManager, portraitScreen } from './sensor-manager.js';
import { simulatedShake } from './shake-engine.js';
import { arbitrate, CommandController, localAdapter } from './command-controller.js';
import { byId, bindHeld, ControlView } from './ui.js';

const clock = () => performance.now();
const view = new ControlView();
const orientationEngine = new OrientationEngine();
const controls = new CommandController({
  adapter: localAdapter((command, metadata) => view.command(command, metadata.reason)),
  onState: state => view.state(state),
});
const simInputs = Object.fromEntries(['alpha', 'beta', 'gamma', 'x', 'y', 'z'].map(axis => [axis, byId('sim-' + axis)]));
const pressedDirections = new Set();
let simulation = false;
let orientation = null;
let lastSample = null;
let hold = null;
let pulse = null;

function fresh(now) {
  return lastSample !== null && now >= lastSample.at && now - lastSample.at <= CONFIG.sampleMaxAgeMs &&
    (simulation || portraitScreen(window)) && !document.hidden;
}

function expiration(now) {
  if (!pulse || now < pulse.until) return;
  pulse = null;
}

function intentAt(now) {
  expiration(now);
  if (!fresh(now)) return { kind: 'invalid', code: null };
  const directions = [...pressedDirections];
  if (directions.length > 1 || (pulse?.family === 'manual' && directions.length)) {
    return { kind: 'conflict', code: STOP };
  }
  return arbitrate({
    orientation, manual: directions[0] ?? (pulse?.family === 'manual' ? pulse.code : null),
    shake: pulse?.family === 'shake' ? pulse.code : null,
  });
}

function evaluate(now = clock()) {
  const intent = intentAt(now);
  const wasHeld = controls.held;
  controls.update(intent, now);
  if (!controls.held) {
    hold = null;
    if (intent.kind === 'conflict' || intent.kind === 'stop') {
      pressedDirections.clear();
      pulse = null;
    }
    if (wasHeld) {
      view.hint(intent.kind === 'conflict' ? 'Conflicto. Vuelve a neutral y habilita de nuevo.'
        : 'Control desarmado. Vuelve a neutral para habilitar.');
    }
  }
  view.intent(intent, controls.active);
}

function disarm(reason, options) {
  const wasHeld = controls.held;
  const hadCommand = controls.active !== null;
  hold = null;
  pulse = null;
  pressedDirections.clear();
  controls.stop(clock(), reason, options);
  if (wasHeld && !hadCommand && !options?.force) view.log(reason);
  if (wasHeld) view.hint(reason + ' Vuelve a neutral para habilitar.');
  view.intent(intentAt(clock()), null);
}

function clearOrientation() {
  orientationEngine.reset();
  orientation = lastSample = null;
  view.orientation(null, null, null);
  byId('calibrate').disabled = true;
}

function acceptOrientation(sample, now) {
  if (document.hidden) return;
  const wasCalibrating = orientationEngine.calibrating;
  orientation = orientationEngine.update(sample, now);
  if (orientation.kind === 'invalid') {
    invalidOrientation('Muestra de orientación descartada.');
    return;
  }
  lastSample = sample;
  byId('calibrate').disabled = orientationEngine.calibrating;
  view.orientation(sample, orientation, orientationEngine.neutral);
  if (wasCalibrating && orientationEngine.neutral) {
    view.hint('Neutral fijado. Mantén habilitación para controlar.');
    view.log('Calibración neutral completada.');
  }
  evaluate(now);
}

function invalidOrientation(reason) {
  if (simulation) return;
  lastSample = null;
  orientation = orientationEngine.update(null, clock());
  byId('calibrate').disabled = true;
  view.orientation(null, orientation, orientationEngine.neutral);
  disarm(reason, { error: true });
}

const sensors = new SensorManager({
  onStatus: (state, detail) => {
    if (!simulation) view.sensor(state, detail);
    if (state === 'off' && lastSample !== null && !simulation) {
      clearOrientation();
      disarm(detail);
    }
  },
  onOrientation: acceptOrientation,
  onMotion: (data, detail) => {
    if (!simulation) view.motion(data, detail, false);
  },
  onFault: reason => {
    if (sensors.state === 'off') return;
    invalidOrientation(reason);
  },
});

function switchSource(sim) {
  disarm('Cambio de fuente.');
  sensors.deactivate();
  clearOrientation();
  simulation = sim;
  view.setSource(sim);
  view.sensor(sim ? 'sim' : 'off', sim ? 'Centra los valores y calibra el simulador.' : 'Activa sensores o abre el simulador.');
  view.motion(null, null, sim);
  view.log(sim ? 'Simulación de escritorio activada.' : 'Fuente de sensores seleccionada.');
  if (sim) simulate(clock());
}

function simulate(now) {
  const values = Object.fromEntries(Object.entries(simInputs).map(([axis, input]) => [axis, input.valueAsNumber]));
  for (const [axis, value] of Object.entries(values)) {
    const output = byId('sim-' + axis + '-value');
    const label = value + (axis.length > 1 ? '°' : ' m/s²');
    if (output.textContent !== label) output.textContent = label;
  }
  view.motion({ acceleration: values }, null, true);
  acceptOrientation({ ...values, at: now }, now);
}

function startHold(source) {
  if (hold !== null) return;
  const now = clock();
  if (!controls.start(intentAt(now), now)) {
    view.hint('Para habilitar, calibra y vuelve a neutral con lecturas recientes.');
    return;
  }
  hold = source;
  view.hint('Habilitación mantenida. Suelta para desarmar.');
}

function endHold(source) {
  if (source !== hold) return;
  disarm('Habilitación liberada.');
  view.hint('Desarmado. Vuelve a neutral para habilitar.');
}

function emergencyStop() {
  disarm('DETENER prioritario.', { force: true });
  view.hint('Parada local. Vuelve a neutral para habilitar.');
}

function startPulse(code, family, until) {
  if (!controls.held) {
    view.hint('Mantén habilitación para simular esta acción.');
    return;
  }
  const now = clock();
  expiration(now);
  if (pulse) {
    if (pulse.code !== code || pulse.family !== family) {
      disarm('Conflicto entre acciones locales.', { force: true });
      view.hint('Conflicto. Vuelve a neutral y habilita de nuevo.');
    }
    return;
  }
  pulse = { code, family, until: until ?? now + CONFIG.pulseMs };
  evaluate(now);
}

byId('sensors').addEventListener('click', () => {
  if (simulation) switchSource(false);
  if (sensors.state === 'off') {
    void sensors.activate();
    return;
  }
  disarm('Sensores desactivados.');
  sensors.deactivate();
  clearOrientation();
  view.log('Sensores desactivados.');
});

byId('calibrate').addEventListener('click', () => {
  if (!fresh(clock())) return;
  disarm('Calibración iniciada.');
  orientationEngine.beginCalibration();
  orientation = { kind: 'calibrating', code: null };
  view.orientation(lastSample, orientation, null);
  view.intent(orientation, null);
  byId('calibrate').disabled = true;
  view.hint('Mantén estable el teléfono para fijar el neutral.');
});

byId('sim-toggle').addEventListener('click', () => switchSource(!simulation));
byId('simulator').addEventListener('toggle', event => {
  event.target.querySelector('.summary-action').firstChild.nodeValue = event.target.open ? 'Cerrar ' : 'Abrir ';
});
byId('sim-neutral').addEventListener('click', () => {
  for (const [axis, input] of Object.entries(simInputs)) input.value = Math.round(orientationEngine.neutral?.[axis] ?? 0) % 360;
});
for (const button of document.querySelectorAll('[data-shake]')) {
  button.addEventListener('click', () => {
    if (!simulation) return;
    const shock = simulatedShake(button.dataset.shake, clock());
    if (shock.code === STOP) {
      emergencyStop();
      view.intent({ kind: 'stop', code: STOP }, null);
    } else startPulse(shock.code, 'shake', shock.until);
  });
}

for (const button of document.querySelectorAll('[data-action]')) {
  button.addEventListener('click', () => startPulse(Number(button.dataset.action), 'manual'));
}

for (const button of view.directions) {
  const code = Number(button.dataset.direction);
  bindHeld(button, () => {
    if (controls.held && COMMANDS[code]?.kind === 'direction') {
      pressedDirections.add(code);
      evaluate();
    } else view.hint('Mantén habilitación para usar la cruceta.');
  }, () => {
    if (pressedDirections.delete(code)) evaluate();
  });
}

bindHeld(byId('enable'), () => startHold('button'), () => endHold('button'));
for (const id of ['stop', 'neutral-stop']) {
  byId(id).addEventListener('pointerdown', event => {
    if (event.button === 0) emergencyStop();
  });
  byId(id).addEventListener('click', emergencyStop);
}
window.addEventListener('keydown', event => {
  if (event.code === 'Escape') {
    if (!event.repeat) emergencyStop();
    return;
  }
  if (event.code === 'KeyH' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.repeat) startHold('keyboard');
});
window.addEventListener('keyup', event => {
  if (event.code === 'KeyH') endHold('keyboard');
});

function screenChanged() {
  disarm('Cambió la orientación de pantalla.');
  if (!simulation) {
    sensors.deactivate('Pantalla girada. Activa los sensores en vertical.');
    clearOrientation();
  }
  view.log('Pantalla girada. Control desarmado.');
}

if (window.screen?.orientation?.addEventListener) {
  window.screen.orientation.addEventListener('change', screenChanged);
} else if ('onorientationchange' in window) {
  window.addEventListener('orientationchange', screenChanged);
} else {
  window.matchMedia('(orientation: portrait)').addEventListener('change', screenChanged);
}

window.addEventListener('blur', () => disarm('Ventana sin foco.'));
window.addEventListener('pagehide', () => disarm('Página cerrada.'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) disarm('Página oculta.');
});

setInterval(() => {
  if (document.hidden) return;
  const now = clock();
  if (simulation) simulate(now);
  else {
    sensors.check(now);
    if (pulse && now >= pulse.until) evaluate(now);
  }
}, CONFIG.updateMs);

view.log('Modo local. Los comandos se registran en este navegador.');
