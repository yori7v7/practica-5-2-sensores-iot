import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AssistedHorn, assistedUprightLimit, preparationPosture } from '../../js/assisted-horn.js';

const pose = (at, heading, extra = {}) => ({ at, heading, tilt: 0, wheel: 0, upright: true, ...extra });
const mode = (extra = {}) => ({ neutral: false, ready: true, returning: true, ...extra });

test('la preparación necesita partir de neutral, rumbo derecho y 250 ms con postura y muestras válidas', () => {
  const gate = new AssistedHorn();
  gate.update(pose(0, 27), mode());
  assert.equal(gate.state, 'idle');
  gate.update(pose(50, 0), mode({ neutral: true }));
  gate.update(pose(100, 27, { wheel: 25 }), mode());
  gate.update(pose(150, -27), mode());
  gate.update(pose(200, 27, { upright: false }), mode());
  assert.equal(gate.state, 'eligible');
  for (const at of [250, 300, 350, 400, 450, 499]) gate.update(pose(at, 27), mode());
  assert.equal(gate.state, 'preparing');
  gate.update(pose(500, 27), mode({ ready: false }));
  assert.equal(gate.state, 'preparing');
  gate.update(pose(520, 27), mode());
  assert.equal(gate.state, 'prepared');
  assert.equal(gate.expired(2520), false);
  assert.equal(gate.expired(2521), true);
});

test('un hueco reinicia la estabilidad y neutral debe mantenerse después del pulso o la cancelación', () => {
  const gate = new AssistedHorn();
  gate.update(pose(0, 0), mode({ neutral: true }));
  gate.update(pose(50, 25), mode());
  gate.update(pose(300, 25), mode());
  assert.equal(gate.state, 'preparing');
  gate.update(pose(350, 36), mode());
  assert.equal(gate.state, 'return');
  for (const at of [400, 450, 500, 550, 600, 650]) gate.update(pose(at, 0), mode({ neutral: true, returning: false }));
  assert.equal(gate.state, 'return');
  for (const at of [700, 750, 800, 900, 949]) gate.update(pose(at, 0), mode({ neutral: true }));
  assert.equal(gate.state, 'return');
  gate.update(pose(950, 0), mode({ neutral: true }));
  assert.equal(gate.state, 'eligible');
});

test('el límite vertical conserva 25° o concede margen a neutrales erguidos sin superar 35°', () => {
  assert.equal(assistedUprightLimit(null), null);
  assert.equal(assistedUprightLimit(23), 25);
  assert.equal(assistedUprightLimit(30), 32);
  assert.equal(assistedUprightLimit(34), 35);
  assert.equal(assistedUprightLimit(36), null);
  assert.deepEqual(preparationPosture({ heading: null, tilt: null, wheel: null, upright: false }),
    { heading: false, tilt: false, wheel: false, upright: false });
});
