import { ASSISTED_HORN, COMMANDS, CONFIG, STOP } from './config.js';
import { OrientationEngine } from './orientation-engine.js';
import { deviceRotation, relativePose, screenTurn, simulatedAngles, simulatorControls } from './rotation.js';
import { SensorManager, portraitScreen, screenReference } from './sensor-manager.js';
import { ShakeEngine, simulatedAcceleration, validShakeAcceleration, worldUp } from './shake-engine.js';
import { ShakeSynchronizer } from './shake-sync.js';
import { AssistedHorn } from './assisted-horn.js';
import { arbitrate, CommandController, localAdapter } from './command-controller.js';
import { byId, bindHeld, ControlView } from './ui.js';
import { bindPortraitLock } from './portrait-lock.js';

const clock = () => performance.now();
const view = new ControlView();
const orientationEngine = new OrientationEngine();
const shakeEngine = new ShakeEngine();
const shakeSync = new ShakeSynchronizer();
const assistedHorn = new AssistedHorn();
const controls = new CommandController({
  adapter: localAdapter((command, metadata) => view.command(command, metadata.reason)),
  onState: state => view.state(state),
});
const simInputs = Object.fromEntries(['alpha', 'beta', 'gamma', 'x', 'y', 'z'].map(axis => [axis, byId('sim-' + axis)]));
const pressedDirections = new Set();
let simulation = false;
let startingSensorsFrom = null;
let orientation = null;
let lastSample = null;
let shakeSyncTimer;
let shakeFrame = null;
let hold = null;
let pulse = null;
let shakePulse = null;
let shakeResult = { state: 'unavailable', vertical: null };
let shakeLocked = false;
let neutralSince = null;
let simShake = null;
let calibrationFrame = null;
let recoveringScreen = false;
let screenNeutralSince = null;

const trackingShake = () => shakeResult.state === 'tracking';

function fresh(now) {
  return lastSample !== null && now >= lastSample.at && now - lastSample.at <= CONFIG.sampleMaxAgeMs &&
    (simulation || portraitScreen(window)) && !document.hidden;
}

function expiration(now) {
  if (pulse && now >= pulse.until) pulse = null;
  if (shakePulse && now >= shakePulse.until) shakePulse = null;
}

function checkShakeNeutral(now) {
  if (!shakeLocked) return;
  if (shakePulse || trackingShake() || !validNeutral()) {
    neutralSince = null;
  } else {
    neutralSince ??= now;
    if (lastSample.at - neutralSince >= CONFIG.stabilityMs) {
      shakeLocked = false;
      neutralSince = null;
    }
  }
}

function validNeutral() {
  if (orientation?.kind !== 'neutral') return false;
  const { pose, wheel } = orientation;
  const turned = orientationEngine.wheelAvailable && wheel.swing <= CONFIG.wheelMaxSwing &&
    Math.abs(wheel.angle) >= CONFIG.tiltEnter;
  return !turned && Math.hypot(pose.forward, pose.right) < CONFIG.tiltEnter;
}

function assistedNeutral() {
  return validNeutral() && Math.abs(orientation.pose.heading) <= ASSISTED_HORN.neutralHeading &&
    Math.abs(orientation.wheel.angle) <= ASSISTED_HORN.poseLimit;
}

function updateAssistance(sample, now) {
  if (!shakeEngine.profile.assisted || !controls.held || recoveringScreen || !orientation?.pose) return;
  const { pose, wheel } = orientation;
  const previous = assistedHorn.state;
  assistedHorn.update({ at: sample.at, heading: pose.heading, tilt: Math.hypot(pose.forward, pose.right), wheel: wheel.angle,
    upright: worldUp(sample).y >= Math.cos(ASSISTED_HORN.uprightLimit * Math.PI / 180) },
  { ready: shakeResult.state === 'ready' && now - shakeEngine.lastAt <= CONFIG.shakeMaxGapMs,
    neutral: assistedNeutral(), returning: !shakePulse && !trackingShake() });
  if (assistedHorn.state === 'prepared' && previous !== 'prepared') {
    // Tras 250 ms sin inclinación ni volante, libera el enclavamiento discreto anterior.
    controls.update({ kind: 'neutral', code: STOP }, now);
  } else if (previous === 'preparing' && assistedHorn.state === 'return') {
    const reason = 'La postura salió del rango de preparación.';
    shakeEngine.interrupt(reason, cancelShakeSync(reason, now));
  }
}

function expireAssistance(now) {
  if (!trackingShake() && assistedHorn.expired(now) && (!shakeSync.pending || assistedHorn.expired(shakeSync.oldestAt))) {
    const reason = 'Terminó el plazo de claxon preparado sin confirmar una sacudida.';
    shakeEngine.interrupt(reason, cancelShakeSync(reason, now));
    assistedHorn.finish();
    shakeResult = { state: 'resting', vertical: null, reason };
    view.shake(shakeResult, simulation);
  }
}

function intentAt(now) {
  expiration(now);
  expireAssistance(now);
  if (!fresh(now)) return { kind: 'invalid', code: null };
  if (recoveringScreen) return { kind: 'suspended', code: null };
  if (shakePulse?.assisted) return { kind: 'shake', code: shakePulse.code, assisted: true };
  if (assistedHorn.suspended) {
    const prepared = shakeSync.pending ? 'Sincronizando sacudida' : trackingShake() ? 'Reconociendo sacudida' : 'Claxon preparado';
    const reasons = { preparing: 'Preparando claxon', prepared,
      return: 'Vuelve a neutral' };
    return { kind: 'suspended', code: null, reason: reasons[assistedHorn.state] };
  }
  const directions = [...pressedDirections];
  if (directions.length > 1 || (pulse && directions.length) ||
    ((pulse || directions.length) && (trackingShake() || shakePulse))) {
    return { kind: 'conflict', code: STOP };
  }
  if (shakePulse) return { kind: 'shake', code: shakePulse.code };
  checkShakeNeutral(now);
  if (shakeLocked) return { kind: 'suspended', code: null, tracking: trackingShake() };
  if (orientation.kind === 'wheel-transition') {
    return { kind: 'suspended', code: null, reason: 'Giro de volante en transición.' };
  }
  if (orientation.kind === 'turn' && shakeResult.state === 'cooldown') {
    return { kind: 'suspended', code: null, reason: 'Giro de volante en pausa por sacudida.' };
  }
  return arbitrate({ orientation, manual: directions[0] ?? pulse?.code });
}

function evaluate(now = clock()) {
  if (orientation?.kind === 'wheel-transition' || assistedHorn.suspended) {
    pressedDirections.clear();
    pulse = null;
  }
  const intent = intentAt(now);
  const wasHeld = controls.held;
  controls.update(intent, now);
  if (!controls.held) {
    hold = null;
    if (wasHeld) {
      pressedDirections.clear();
      pulse = null;
      shakePulse = simShake = null;
      neutralSince = null;
      const sync = cancelShakeSync('Control desarmado.', now);
      if (shakeResult.state === 'tracking') shakeResult = shakeEngine.invalidate('Control desarmado.', sync);
      if (assistedHorn.suspended) shakeEngine.interrupt('Control desarmado.', sync);
      assistedHorn.reset();
      view.hint(intent.kind === 'conflict' ? 'Conflicto. Vuelve a neutral y habilita de nuevo.'
        : 'Control desarmado. Vuelve a neutral para habilitar.');
    }
  }
  view.intent(intent, controls.active);
  view.diagnostics(orientation, shakeResult, intent, controls.pending?.code, shakeEngine.diagnostics, shakeSync.diagnostics);
}

function disarm(reason, options) {
  const wasHeld = controls.held;
  const hadCommand = controls.active !== null;
  hold = null;
  screenNeutralSince = null;
  pulse = null;
  shakePulse = simShake = null;
  neutralSince = null;
  const sync = cancelShakeSync(reason, clock());
  if (assistedHorn.suspended && shakeEngine.profile.assisted) shakeEngine.interrupt(reason, sync);
  assistedHorn.reset();
  if (shakeResult.state === 'tracking') {
    shakeEngine.interrupt(reason, sync);
    shakeResult = { state: 'resting', vertical: null };
    view.shake(shakeResult, simulation);
  }
  pressedDirections.clear();
  controls.stop(clock(), reason, options);
  if (wasHeld && !hadCommand && !options?.force) view.log(reason);
  if (wasHeld) view.hint(reason + ' Vuelve a neutral para habilitar.');
  view.intent(intentAt(clock()), null);
}

function clearOrientation(barrier = clock()) {
  const reason = 'Se reinició la entrada sensorial.';
  const sync = cancelShakeSync(reason, clock(), true, barrier);
  shakeEngine.interrupt(reason, sync);
  shakeFrame = null;
  orientationEngine.reset();
  assistedHorn.reset();
  shakeEngine.reset();
  shakeResult = { state: 'unavailable', vertical: null };
  shakeLocked = false;
  neutralSince = null;
  calibrationFrame = null;
  recoveringScreen = false;
  screenNeutralSince = null;
  orientation = lastSample = null;
  view.orientation(null, null, null);
  byId('calibrate').disabled = true;
}

const physicalShakeFrame = () => JSON.stringify({ screen: screenReference(window), absolute: sensors.absolute });

function acceptOrientation(sample, now, dispatch = true) {
  if (document.hidden) return;
  const frame = simulation ? null : { screen: screenReference(window), absolute: sensors.absolute };
  if (frame && calibrationFrame && orientationEngine.neutral && (frame.screen !== calibrationFrame.screen ||
    (frame.absolute !== null && calibrationFrame.absolute !== null && frame.absolute !== calibrationFrame.absolute))) {
    clearOrientation(sample.at);
    disarm('Cambió la referencia de orientación.');
    view.hint('Cambió la referencia del sensor. Calibra de nuevo en vertical.');
  }
  const frameKey = frame ? JSON.stringify(frame) : 'simulator';
  if (shakeFrame !== frameKey) {
    if (shakeFrame !== null) {
      const reason = 'Cambió el marco de las muestras de orientación.';
      shakeResult = shakeEngine.invalidate(reason, cancelShakeSync(reason, now, true, sample.at));
      if (assistedHorn.suspended) assistedHorn.finish();
      view.shake(shakeResult, simulation);
    }
    shakeFrame = frameKey;
  }
  const wasCalibrating = orientationEngine.calibrating;
  orientation = orientationEngine.update(sample, now);
  if (orientation.kind === 'invalid') {
    invalidOrientation('Muestra de orientación descartada.');
    return;
  }
  if (recoveringScreen && (!lastSample || sample.at - lastSample.at > CONFIG.sampleMaxGapMs)) screenNeutralSince = null;
  lastSample = sample;
  const relative = orientation.pose ? { ...orientation.pose, wheel: orientation.wheel.angle } : null;
  shakeSync.remember({ ...sample, relative }, now);
  byId('calibrate').disabled = orientationEngine.calibrating;
  view.orientation(sample, orientation, orientationEngine.neutral);
  if (wasCalibrating && orientationEngine.neutral) {
    calibrationFrame = frame;
    recoveringScreen = false;
    view.hint('Neutral fijado. Mantén habilitación para controlar.');
    view.log('Calibración neutral completada.');
  } else if (recoveringScreen) {
    if (validNeutral()) {
      screenNeutralSince ??= sample.at;
      if (sample.at - screenNeutralSince >= CONFIG.stabilityMs) {
        recoveringScreen = false;
        view.hint('Neutral recuperado. Vuelve a mantener la habilitación.');
      }
    } else {
      screenNeutralSince = null;
      view.hint('Vuelve a la posición neutral para recuperar el control.');
    }
  }
  updateAssistance(sample, now);
  if (shakeSync.pending) drainShakeSync(now);
  if (dispatch) evaluate(now);
}

function invalidOrientation(reason) {
  if (simulation) return;
  screenNeutralSince = null;
  lastSample = null;
  shakeResult = shakeEngine.invalidate(reason, cancelShakeSync(reason, clock(), true));
  view.shake(shakeResult, false);
  orientation = orientationEngine.update(null, clock());
  byId('calibrate').disabled = true;
  view.orientation(null, orientation, orientationEngine.neutral);
  disarm(reason, { error: true });
}

const sensors = new SensorManager({
  onStatus: (state, detail) => {
    if (state === 'paused' || state === 'resuming') suspendPhysicalControl();
    if (!simulation) view.sensor(state, detail);
    if (state === 'active') startingSensorsFrom = null;
    if (state === 'off' && startingSensorsFrom !== null) {
      const resumeSimulation = startingSensorsFrom === 'simulation';
      startingSensorsFrom = null;
      if (resumeSimulation) switchSource(true);
      offerSimulator(detail);
      return;
    }
    if (state === 'off' && lastSample !== null && !simulation) {
      clearOrientation();
      disarm(detail);
    }
  },
  onOrientation: acceptOrientation,
  onLateOrientation: (sample, now) => {
    if (!shakeSync.pending || shakeFrame !== physicalShakeFrame()) return false;
    const rotation = deviceRotation(sample);
    const pose = orientationEngine.neutral && relativePose(rotation, orientationEngine.neutralRotation, orientationEngine.right);
    const relative = pose ? { ...pose, wheel: screenTurn(rotation, orientationEngine.neutralRotation).angle } : null;
    if (!shakeSync.remember({ ...sample, relative }, now)) return false;
    drainShakeSync(now);
    return true;
  },
  canReorderMotion: at => shakeSync.canReorder(at),
  onMotion: (data, detail, at, now) => {
    if (!simulation) acceptMotion(data, detail, at, now ?? clock());
  },
  onFault: reason => {
    if (sensors.state === 'off') return;
    invalidOrientation(reason);
  },
});

function suspendPhysicalControl() {
  lastSample = null;
  orientation = null;
  if (orientationEngine.neutral) orientationEngine.update(null, clock());
  else orientationEngine.reset();
  recoveringScreen = Boolean(orientationEngine.neutral);
  screenNeutralSince = null;
  const reason = 'Cambió la orientación de pantalla.';
  const sync = cancelShakeSync(reason, clock(), true);
  shakeFrame = null;
  shakeResult = shakeEngine.invalidate(reason, sync);
  shakeLocked = false;
  neutralSince = null;
  disarm('Cambió la orientación de pantalla.');
  view.orientation(null, null, orientationEngine.neutral);
  view.motion(null);
  view.shake(shakeResult, false);
  byId('calibrate').disabled = true;
}

function cancelShakeSync(reason, now, clearHistory = false, barrier = now) {
  clearTimeout(shakeSyncTimer);
  shakeSyncTimer = undefined;
  return shakeSync.cancel(reason, now, clearHistory, barrier);
}

function processShake(data, at, now, pairedOrientation, synchronization) {
  const wasTracking = trackingShake();
  const prepared = assistedHorn.state === 'prepared';
  const context = { source: simulation ? 'simulator' : 'device-events',
    gate: shakeEngine.profile.assisted ? assistedHorn.state : null,
    enabled: prepared && at >= assistedHorn.preparedAt && (wasTracking || !assistedHorn.expired(at)), synchronization };
  shakeResult = data ? shakeEngine.update({ ...data, at }, pairedOrientation, now, context)
    : shakeEngine.invalidate(synchronization.reason, synchronization);
  view.shake(shakeResult, simulation);
  const preparing = assistedHorn.state === 'preparing';
  if (((prepared || preparing) && shakeResult.state === 'unavailable') ||
    (prepared && (shakeResult.event || (wasTracking && !trackingShake())))) {
    assistedHorn.finish();
  }
  if (trackingShake() && orientationEngine.neutral && !shakeEngine.profile.assisted) {
    shakeLocked = true;
    neutralSince = null;
  }
  const event = shakeResult.event;
  if (event && orientationEngine.neutral && fresh(now)) {
    if (!event.assisted) shakeLocked = true;
    neutralSince = null;
    shakePulse = { ...event, until: now + CONFIG.pulseMs };
  }
  evaluate(now);
}

function drainShakeSync(now) {
  clearTimeout(shakeSyncTimer);
  shakeSyncTimer = undefined;
  let match;
  while ((match = shakeSync.take(now))) {
    const { sample, at, orientation: paired, synchronization } = match;
    if (!paired) {
      const cancelled = cancelShakeSync(synchronization.reason, now);
      if (cancelled) Object.assign(synchronization, { dropped: cancelled.dropped, pending: 0, discarded: cancelled.discarded });
    }
    processShake(sample, at, now, paired, synchronization);
  }
  if (shakeSync.pending) {
    shakeSyncTimer = setTimeout(() => drainShakeSync(clock()), Math.max(1, shakeSync.deadline - clock()));
    if (assistedHorn.suspended || trackingShake()) evaluate(now);
  }
}

function acceptMotion(data, detail, at, now) {
  if (document.hidden) return;
  view.motion(data, detail);
  if (!simulation && shakeFrame !== null && shakeFrame !== physicalShakeFrame()) {
    const reason = 'Cambió el marco de orientación antes de emparejar la aceleración.';
    shakeResult = shakeEngine.invalidate(reason, cancelShakeSync(reason, now, true));
    disarm(reason);
    view.shake(shakeResult, simulation);
    return;
  }
  if (!validShakeAcceleration(data) || !Number.isFinite(at)) {
    const reason = detail ?? 'Aceleración incompleta, saturada o sin marca de tiempo.';
    const cancelled = cancelShakeSync(reason, now);
    const rejected = shakeSync.reject(at ?? null, now, reason);
    if (cancelled) rejected.dropped = cancelled.dropped;
    processShake(data, at, now, null, rejected);
    return;
  }
  const rejected = shakeSync.enqueue(data, at, now);
  if (rejected) {
    const cancelled = cancelShakeSync(rejected.reason, now);
    if (cancelled) Object.assign(rejected, { dropped: cancelled.dropped, pending: 0, discarded: cancelled.discarded });
    processShake(data, at, now, null, rejected);
    return;
  }
  drainShakeSync(now);
}

function switchSource(sim) {
  startingSensorsFrom = null;
  disarm('Cambio de fuente.');
  if (sensors.state !== 'off') sensors.deactivate();
  clearOrientation();
  simulation = sim;
  view.setSource(sim);
  view.sensor(sim ? 'sim' : 'off', sim ? 'Centra los valores y calibra el simulador.' : 'Activa sensores o abre el simulador.');
  view.motion(null);
  view.shake(shakeResult, sim);
  view.log(sim ? 'Simulación de escritorio activada.' : 'Fuente de sensores seleccionada.');
  if (sim) simulate(clock());
}

function offerSimulator(detail) {
  byId('simulator').open = true;
  view.hint(detail);
}

function simulate(now) {
  const values = Object.fromEntries(Object.entries(simInputs).map(([axis, input]) => [axis, input.valueAsNumber]));
  for (const [axis, value] of Object.entries(values)) {
    const output = byId('sim-' + axis + '-value');
    const label = value + (axis.length > 1 ? '°' : ' m/s²');
    if (output.textContent !== label) output.textContent = label;
  }
  const sample = { ...simulatedAngles(values, true), at: now };
  acceptOrientation(sample, now, false);
  if (simShake) simShake.at ??= now;
  const profile = simShake && simulatedAcceleration(simShake.direction, now - simShake.at, sample, shakeEngine.profile.assisted);
  if (!profile) simShake = null;
  acceptMotion({ acceleration: profile ?? values, kind: 'linear' }, undefined, now, now);
}

function startHold(source) {
  if (hold !== null) return;
  if (!simulation && !portraitScreen(window)) {
    view.hint('Usa el teléfono en vertical o activa el simulador.');
    return;
  }
  if (recoveringScreen) {
    view.hint('Vuelve a la posición neutral para recuperar el control.');
    return;
  }
  const now = clock();
  if (shakeEngine.profile.assisted && !assistedNeutral()) {
    view.hint('Vuelve a la inclinación y al rumbo neutrales para habilitar.');
    return;
  }
  if (!controls.start(intentAt(now), now)) {
    view.hint('Para habilitar, calibra y vuelve a neutral con lecturas recientes.');
    return;
  }
  hold = source;
  if (shakeEngine.profile.assisted) updateAssistance(lastSample, now);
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

function manualNeedsNeutral() {
  if (orientation?.kind === 'wheel-transition' || assistedHorn.suspended) {
    view.hint('Vuelve a neutral antes de usar otro control.');
    return true;
  }
  if (!shakeLocked || shakePulse || trackingShake()) return false;
  view.hint('Vuelve a neutral antes de usar otro control.');
  return true;
}

function startPulse(code) {
  if (!controls.held) {
    view.hint('Mantén habilitación para simular esta acción.');
    return;
  }
  if (manualNeedsNeutral()) return;
  const now = clock();
  expiration(now);
  if (pulse) {
    if (pulse.code !== code) {
      disarm('Conflicto entre acciones locales.', { force: true });
      view.hint('Conflicto. Vuelve a neutral y habilita de nuevo.');
    }
    return;
  }
  pulse = { code, until: now + CONFIG.pulseMs };
  evaluate(now);
}

byId('sensors').addEventListener('click', () => {
  if (sensors.state === 'off') {
    const issue = sensors.activationIssue();
    if (issue) {
      offerSimulator(issue);
      return;
    }
    const previousSource = simulation ? 'simulation' : 'idle';
    if (simulation) switchSource(false);
    startingSensorsFrom = previousSource;
    void sensors.activate().catch(() => {
      sensors.deactivate('No se pudieron iniciar los sensores. Puedes usar el simulador.');
    });
    return;
  }
  const message = ['pending', 'waiting'].includes(sensors.state) ? 'Activación cancelada.' : 'Sensores desactivados.';
  disarm(message);
  clearOrientation();
  sensors.deactivate(message + ' Puedes activar el simulador.');
  view.log(message);
});

byId('calibrate').addEventListener('click', () => {
  if (!fresh(clock())) return;
  disarm('Calibración iniciada.');
  const reason = 'Calibración iniciada.';
  shakeEngine.interrupt(reason, cancelShakeSync(reason, clock(), true));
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
  const values = simulatorControls(orientationEngine.neutral, true);
  for (const [axis, input] of Object.entries(simInputs)) input.value = values[axis] ?? 0;
});
byId('shake-sensitivity').addEventListener('change', event => {
  const reason = 'Cambió la sensibilidad del claxon.';
  const result = shakeEngine.setProfile(event.target.value, cancelShakeSync(reason, clock()));
  if (!result) return;
  shakeResult = result;
  disarm(reason);
  document.querySelector('[data-shake="up"]').textContent = shakeEngine.profile.assisted
    ? 'Simular sacudida ↑' : 'Probar sacudida ↑ sin acción';
  view.shake(shakeResult, simulation);
  view.hint('Sensibilidad actualizada. Vuelve a neutral y mantén la habilitación de nuevo.');
  evaluate();
});
async function copyShakeTrace(compact) {
  const trace = compact ? shakeEngine.lastSummary : shakeEngine.lastTrace;
  const feedback = byId('shake-copy-status');
  const fallback = byId('shake-trace-text');
  if (!trace) {
    feedback.textContent = 'Aún no hay un intento terminado.';
    return;
  }
  const value = JSON.stringify(trace, null, compact ? 0 : 2);
  try {
    await navigator.clipboard.writeText(value);
    fallback.hidden = true;
    feedback.textContent = compact ? 'Resumen copiado.' : 'Traza copiada.';
  } catch {
    fallback.hidden = false;
    fallback.value = value;
    fallback.select();
    feedback.textContent = 'La traza está seleccionada para copiarla manualmente.';
  }
}
byId('copy-shake-trace').addEventListener('click', () => copyShakeTrace(false));
byId('copy-shake-summary').addEventListener('click', () => copyShakeTrace(true));
for (const button of document.querySelectorAll('[data-shake]')) {
  button.addEventListener('click', () => {
    if (!simulation) return;
    if (simShake || shakeResult.state !== 'ready') {
      view.hint('Para simular una sacudida, espera a que la aceleración esté en reposo.');
      return;
    }
    simShake = { direction: button.dataset.shake };
  });
}

for (const button of document.querySelectorAll('[data-action]')) {
  button.addEventListener('click', () => startPulse(Number(button.dataset.action)));
}

for (const button of view.directions) {
  const code = Number(button.dataset.direction);
  bindHeld(button, () => {
    if (controls.held && COMMANDS[code]?.kind === 'direction') {
      if (manualNeedsNeutral()) return;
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
  if (event.code !== 'KeyH' || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
  event.preventDefault();
  if (!event.repeat) startHold('keyboard');
}, true);
window.addEventListener('keyup', event => {
  if (event.code === 'KeyH') endHold('keyboard');
}, true);

function screenChanged() {
  if (simulation) {
    disarm('Cambió la orientación de pantalla.');
    view.log('Pantalla girada. Control desarmado.');
  } else {
    sensors.syncScreen(clock(), true);
  }
}

bindPortraitLock(byId('portrait-lock'), detail => view.hint(detail), () => disarm('Salida de pantalla completa.'));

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
    const expired = !shakeSync.pending && shakeEngine.expire(now);
    if (expired) {
      shakeResult = expired;
      view.shake(shakeResult, false);
      if (assistedHorn.state === 'prepared') assistedHorn.finish();
    }
    if (expired || assistedHorn.suspended || shakeLocked || pulse || shakePulse) evaluate(now);
  }
}, CONFIG.updateMs);

view.log('Modo local. Los comandos se registran en este navegador.');
