import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OrientationHorn, inverted } from '../../js/orientation-horn.js';

const pose = (at, wheel, swing = 0) => ({ at, wheel, swing });
const mode = (extra = {}) => ({ neutral: false, returning: true, ...extra });

test('la inversión confirma en ambos sentidos con 250 ms y sin estado de acelerómetro', () => {
  for (const sign of [-1, 1]) {
    const gate = new OrientationHorn();
    gate.update(pose(0, 180 * sign), mode());
    assert.equal(gate.state, 'idle');
    gate.update(pose(50, 0), mode({ neutral: true }));
    gate.update(pose(100, 90 * sign), mode());
    assert.equal(gate.state, 'eligible');
    gate.update(pose(150, 125 * sign), mode());
    assert.equal(gate.state, 'travel');
    for (const at of [250, 300, 350, 400, 450, 499]) gate.update(pose(at, 160 * sign), mode());
    assert.equal(gate.state, 'preparing');
    assert.equal(gate.update(pose(500, 150 * sign), mode()), true);
    assert.equal(gate.state, 'return');
    assert.notEqual(gate.update(pose(520, 180 * sign), mode()), true);
  }
});

test('un hueco reinicia la estabilidad y el retorno espera neutral estable sin pulso', () => {
  const gate = new OrientationHorn();
  gate.update(pose(0, 0), mode({ neutral: true }));
  gate.update(pose(50, 175), mode());
  gate.update(pose(600, 165), mode());
  assert.equal(gate.state, 'preparing');
  gate.update(pose(650, 140), mode());
  assert.equal(gate.state, 'return');
  for (const at of [700, 750, 800, 850, 900, 950]) gate.update(pose(at, 0), mode({ neutral: true, returning: false }));
  assert.equal(gate.state, 'return');
  for (const at of [1000, 1050, 1100, 1200, 1249]) gate.update(pose(at, 0), mode({ neutral: true }));
  assert.equal(gate.state, 'return');
  gate.update(pose(1250, 0), mode({ neutral: true }));
  assert.equal(gate.state, 'eligible');
});

test('el ángulo del volante admite inversión aunque exista inclinación y descarta el giro indeterminado', () => {
  assert.equal(inverted(pose(0, 149)), false);
  assert.equal(inverted(pose(0, 150)), true);
  assert.equal(inverted(pose(0, -150)), true);
  assert.equal(inverted(pose(0, 180, 180)), false);
  assert.equal(inverted(pose(0, 155, 45)), true);
  assert.equal(inverted({ wheel: null, swing: null }), false);
});

test('la pausa a 90 grados reinicia su espera con un recorrido continuo', () => {
  const gate = new OrientationHorn();
  assert.equal(gate.wheelPause(74), false);
  assert.equal(gate.wheelPause(76), true);
  assert.equal(gate.wheelPause(82), false);
  assert.equal(gate.wheelPause(90), false);
  assert.equal(gate.wheelPause(91), true);
  assert.equal(gate.wheelPause(92), true);
  assert.equal(gate.wheelPause(106), false);
});
