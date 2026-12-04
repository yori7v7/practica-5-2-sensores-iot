import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AssistedHorn, inverted } from '../../js/assisted-horn.js';

const pose = (at, wheel, swing = 0) => ({ at, wheel, swing });
const mode = (extra = {}) => ({ neutral: false, ready: true, returning: true, ...extra });

test('asistencia parte de neutral y prepara con 250 ms de inversión en ambos sentidos', () => {
  for (const sign of [-1, 1]) {
    const gate = new AssistedHorn();
    gate.update(pose(0, 180 * sign), mode());
    assert.equal(gate.state, 'idle');
    gate.update(pose(50, 0), mode({ neutral: true }));
    gate.update(pose(100, 90 * sign), mode());
    assert.equal(gate.state, 'eligible');
    gate.update(pose(150, 125 * sign), mode());
    assert.equal(gate.state, 'travel');
    for (const at of [250, 300, 350, 400, 450, 499]) gate.update(pose(at, 160 * sign), mode());
    assert.equal(gate.state, 'preparing');
    gate.update(pose(500, 150 * sign), mode({ ready: false }));
    assert.equal(gate.state, 'preparing');
    gate.update(pose(520, 180 * sign), mode());
    assert.equal(gate.state, 'prepared');
    assert.equal(gate.expired(2520), false);
    assert.equal(gate.expired(2521), true);
  }
});

test('un hueco reinicia la estabilidad y el retorno espera neutral estable sin pulso', () => {
  const gate = new AssistedHorn();
  gate.update(pose(0, 0), mode({ neutral: true }));
  gate.update(pose(50, 175), mode());
  gate.update(pose(300, 165), mode());
  assert.equal(gate.state, 'preparing');
  gate.update(pose(350, 140), mode());
  assert.equal(gate.state, 'return');
  for (const at of [400, 450, 500, 550, 600, 650]) gate.update(pose(at, 0), mode({ neutral: true, returning: false }));
  assert.equal(gate.state, 'return');
  for (const at of [700, 750, 800, 900, 949]) gate.update(pose(at, 0), mode({ neutral: true }));
  assert.equal(gate.state, 'return');
  gate.update(pose(950, 0), mode({ neutral: true }));
  assert.equal(gate.state, 'eligible');
});

test('la tolerancia a 180 grados distingue una inversión de una rotación fuera del eje de pantalla', () => {
  assert.equal(inverted(pose(0, 149)), false);
  assert.equal(inverted(pose(0, 150)), true);
  assert.equal(inverted(pose(0, -150)), true);
  assert.equal(inverted(pose(0, 180, 31)), false);
  assert.equal(inverted(pose(0, 155, 25)), false);
  assert.equal(inverted({ wheel: null, swing: null }), false);
});

test('la pausa a 90 grados reinicia su espera con un recorrido continuo', () => {
  const gate = new AssistedHorn();
  assert.equal(gate.wheelPause(74), false);
  assert.equal(gate.wheelPause(76), true);
  assert.equal(gate.wheelPause(82), false);
  assert.equal(gate.wheelPause(90), false);
  assert.equal(gate.wheelPause(91), true);
  assert.equal(gate.wheelPause(92), true);
  assert.equal(gate.wheelPause(106), false);
});
