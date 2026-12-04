import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SensorManager, portraitScreen, readMotion } from '../../js/sensor-manager.js';

function setup({ type = 'portrait-primary', orientation = 'granted', motion = 'granted', secure = true } = {}) {
  let now = 100;
  const access = [];
  const states = [];
  const angles = [];
  const readings = [];
  const faults = [];
  const platform = Object.assign(new EventTarget(), {
    isSecureContext: secure, performance: { timeOrigin: 1.8e12 }, screen: { orientation: { type } },
    DeviceOrientationEvent: { requestPermission() { access.push('orientation'); return orientation; } },
    DeviceMotionEvent: { requestPermission() { access.push('motion'); return motion; } },
  });
  const manager = new SensorManager({
    platform, clock: () => now, onStatus: state => states.push(state),
    onOrientation: sample => angles.push(sample), onMotion: reading => readings.push(reading),
    onFault: reason => faults.push(reason),
  });
  const dispatch = (name, time, fields) => {
    const event = Object.assign(new Event(name), fields);
    Object.defineProperty(event, 'timeStamp', { value: time });
    platform.dispatchEvent(event);
  };
  return { manager, platform, dispatch, states, access, angles, readings, faults, advance: value => { now = value; } };
}

test('solicita ambos permisos antes de esperar y gestiona rechazo de orientación', async () => {
  const { manager, access, states } = setup({ orientation: 'denied' });
  const pending = manager.activate();
  assert.deepEqual(access, ['orientation', 'motion']);
  await pending;
  assert.deepEqual(states, ['pending', 'off']);
});

test('orientación funciona cuando Motion no está autorizado, y quita listeners al apagar', async () => {
  const { manager, advance, dispatch, angles, readings } = setup({ motion: 'denied' });
  await manager.activate();
  advance(125);
  dispatch('deviceorientation', 120, { alpha: 359, beta: 11, gamma: -5 });
  assert.deepEqual(angles, [{ alpha: 359, beta: 11, gamma: -5, at: 120 }]);
  assert.deepEqual(readings, [null]);
  manager.deactivate();
  dispatch('deviceorientation', 124, { alpha: 1, beta: 11, gamma: -5 });
  assert.equal(angles.length, 1);
});

test('rechaza horizontal, contexto inseguro o API ausente', async () => {
  for (const fixture of [setup({ type: 'landscape-primary' }), setup({ secure: false }), setup()]) {
    if (fixture.platform.isSecureContext && portraitScreen(fixture.platform)) delete fixture.platform.DeviceOrientationEvent;
    await fixture.manager.activate();
    assert.deepEqual(fixture.access, []);
    assert.deepEqual(fixture.states, ['off']);
  }
});

test('observa tiempo monotónico y caducidad, conserva nulos', async () => {
  const { manager, advance, dispatch, angles, faults, states } = setup();
  await manager.activate();
  advance(140);
  dispatch('deviceorientation', 120, { alpha: 2, beta: 2, gamma: 2 });
  dispatch('deviceorientation', 119, { alpha: 2, beta: 2, gamma: 2 });
  dispatch('deviceorientation', 130, { alpha: null, beta: 2, gamma: 2 });
  advance(621);
  manager.check();
  assert.equal(angles.length, 1);
  assert.equal(faults.length, 2);
  assert.deepEqual(states, ['pending', 'waiting', 'active', 'invalid', 'stale']);
});

test('la orientación reordenada del mismo marco llega solo al sincronizador', async () => {
  const { manager, advance, dispatch, angles, faults } = setup();
  const late = [];
  manager.onLateOrientation = sample => { late.push(sample.at); return true; };
  await manager.activate();
  advance(170);
  const valid = { alpha: 0, beta: 90, gamma: 0, absolute: false };
  dispatch('deviceorientation', 1.8e12 + 150, valid);
  dispatch('deviceorientation', 136, valid);
  assert.deepEqual(angles.map(sample => sample.at), [150]);
  assert.deepEqual(late, [136]);
  assert.deepEqual(faults, []);
  dispatch('deviceorientation', 140, { ...valid, absolute: true });
  assert.deepEqual(late, [136]);
  assert.match(faults[0], /inválida o atrasada/);
});

test('separa aceleración lineal, gravedad y velocidad angular', () => {
  assert.deepEqual(readMotion({ acceleration: { x: 1, y: 2, z: 3 },
    rotationRate: { alpha: 4, gamma: Infinity } }), {
    acceleration: { x: 1, y: 2, z: 3 }, angularRate: { alpha: 4, beta: null, gamma: null }, kind: 'linear',
  });
  assert.deepEqual(readMotion({ acceleration: { x: null }, accelerationIncludingGravity: { y: 9.8 } }), {
    acceleration: { x: null, y: 9.8, z: null },
    angularRate: { alpha: null, beta: null, gamma: null }, kind: 'with-gravity',
  });
  assert.equal(readMotion({}).kind, 'unavailable');
});

test('el plazo de permiso resuelve la activación aunque el navegador siga pendiente', async () => {
  let grant;
  const { manager, states, advance, dispatch, angles } = setup({
    orientation: new Promise(resolve => { grant = resolve; }),
  });
  const activation = manager.activate();
  advance(12101);
  manager.check();
  await activation;
  grant('granted');
  await Promise.resolve();
  dispatch('deviceorientation', 12055, { alpha: 0, beta: 0, gamma: 0 });
  assert.deepEqual(states, ['pending', 'off']);
  assert.deepEqual(angles, []);
});

test('las muestras nulas nunca extienden el plazo de arranque', async () => {
  const { manager, states, advance, dispatch, angles } = setup();
  await manager.activate();
  for (let at = 200; at <= 2200; at += 100) {
    advance(at);
    dispatch('deviceorientation', at, { alpha: null, beta: null, gamma: null });
    manager.check();
  }
  assert.equal(manager.state, 'waiting');
  advance(2300);
  manager.check();
  assert.deepEqual(states, ['pending', 'waiting', 'waiting', 'off']);
  assert.deepEqual(angles, []);
});

test('pausa horizontal conserva el permiso y exige muestras posteriores al regreso', async () => {
  const { manager, platform, advance, dispatch, angles, access } = setup();
  await manager.activate();
  advance(160);
  dispatch('deviceorientation', 150, { alpha: 4, beta: 87, gamma: 2 });
  assert.equal(manager.state, 'active');
  const listener = manager.listeners;
  platform.screen.orientation.type = 'landscape-primary';
  advance(200);
  dispatch('deviceorientation', 190, { alpha: 0, beta: 0, gamma: 0 });
  assert.equal(manager.state, 'paused');
  advance(4000);
  manager.check();
  assert.equal(manager.state, 'paused');
  assert.equal(manager.listeners, listener);
  platform.screen.orientation.type = 'portrait-primary';
  manager.syncScreen(4000, true);
  dispatch('deviceorientation', 3999, { alpha: 4, beta: 87, gamma: 2 });
  dispatch('deviceorientation', 4000, { alpha: null, beta: 87, gamma: 2 });
  assert.equal(manager.state, 'resuming');
  advance(4050);
  dispatch('deviceorientation', 4040, { alpha: 4, beta: 87, gamma: 2 });
  assert.equal(manager.state, 'active');
  assert.deepEqual(access, ['orientation', 'motion']);
  assert.deepEqual(angles.map(sample => sample.at), [150, 4040]);
});
