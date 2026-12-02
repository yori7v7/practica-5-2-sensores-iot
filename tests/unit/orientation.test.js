import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../js/config.js';
import { OrientationEngine, circularDifference } from '../../js/orientation-engine.js';

const sample = (at, alpha = 0, beta = 0, gamma = 0) => ({ at, alpha, beta, gamma });

function calibrated(config = { ...CONFIG, filterWeight: 1 }) {
  const engine = new OrientationEngine(config);
  engine.beginCalibration();
  engine.update(sample(0));
  assert.equal(engine.update(sample(249)).kind, 'calibrating');
  assert.equal(engine.update(sample(250)).kind, 'neutral');
  return engine;
}

test('clasifica neutral y ocho direcciones mediante beta y gamma', () => {
  const variants = [[0, 0, 0], [26, 0, 1], [-26, 0, 2], [0, -26, 4], [26, -26, 5],
    [-26, -26, 6], [0, 26, 8], [26, 26, 9], [-26, 26, 10]];
  for (const [beta, gamma, expected] of variants) {
    assert.equal(calibrated().update(sample(275, 0, beta, gamma)).code, expected);
  }
});

test('límites e histéresis para inclinación y giro', () => {
  const engine = calibrated();
  assert.equal(engine.update(sample(275, 0, 9.99)).code, 0);
  assert.equal(engine.update(sample(300, 0, 10)).code, 1);
  assert.equal(engine.update(sample(325, 0, 7)).code, 1);
  assert.equal(engine.update(sample(350, 0, 6.99)).code, 0);
  assert.equal(engine.update(sample(375, 14.99)).code, 0);
  assert.equal(engine.update(sample(400, 15)).code, 32);
  assert.equal(engine.update(sample(425, 12)).code, 32);
  assert.equal(engine.update(sample(450, 11.99)).code, 0);
  assert.equal(engine.update(sample(475, 345)).code, 16);
});

test('alpha cruza 359/0 en ambos sentidos y normaliza 180', () => {
  assert.equal(circularDifference(0, 359), 1);
  assert.equal(circularDifference(359, 0), -1);
  assert.equal(circularDifference(180, 0), -180);
  const engine = new OrientationEngine(CONFIG);
  engine.beginCalibration();
  engine.update(sample(0, 359));
  engine.update(sample(250, 1));
  assert.equal(engine.neutral.alpha, 0);
  assert.equal(engine.update(sample(300, 359)).kind, 'neutral');
});

test('calibración reinicia la ventana por ruido o por falta de continuidad', () => {
  const engine = new OrientationEngine();
  engine.beginCalibration();
  engine.update(sample(0, 5, 30, 10));
  engine.update(sample(200, 5, 40, 10));
  assert.equal(engine.update(sample(400, 5, 40, 10)).kind, 'calibrating');
  assert.equal(engine.update(sample(950, 5, 40, 10)).kind, 'calibrating');
  assert.equal(engine.update(sample(1200, 5, 41, 10)).kind, 'neutral');
  assert.deepEqual(engine.neutral, { alpha: 5, beta: 40.5, gamma: 10 });
  assert.equal(engine.update(sample(1240, 5, 40, 10)).code, 0);
});

test('filtro limita una fluctuación breve y la histéresis retiene orientación estable', () => {
  const engine = calibrated(CONFIG);
  assert.equal(engine.update(sample(290, 0, 24)).code, 0);
  assert.equal(engine.update(sample(330, 0, -1)).code, 0);
  assert.equal(engine.update(sample(370, 0, 24)).code, 1);
  assert.equal(engine.update(sample(410, 0, 6)).code, 1);
});

test('rechaza nulos, no finitos, ángulos fuera de rango y muestras atrasadas', () => {
  const engine = calibrated();
  for (const bad of [null, sample(260, null), sample(260, 0, NaN), sample(260, 0, 0, Infinity),
    sample(260, 360), sample(260, 0, 181), sample(260, 0, 0, -91), sample(250)]) {
    assert.equal(engine.update(bad, 270).kind, 'invalid');
  }
  assert.equal(engine.update(sample(270), 800).kind, 'invalid');
  assert.equal(engine.update(sample(801), 800).kind, 'invalid');
  assert.equal(engine.update(sample(810), 810).kind, 'neutral');
});

test('inclinación y rotación simultáneas son un conflicto de familias', () => {
  assert.equal(calibrated().update(sample(275, 20, 24, -24)).kind, 'conflict');
});
