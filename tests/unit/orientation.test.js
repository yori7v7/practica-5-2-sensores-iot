import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../js/config.js';
import { OrientationEngine, circularDifference } from '../../js/orientation-engine.js';
import { deviceRotation, rotationDot, simulatedAngles, simulatorControls } from '../../js/rotation.js';

const sample = (at, alpha = 0, beta = 0, gamma = 0) => ({ at, alpha, beta, gamma });
const simulated = (at, alpha = 0, beta = 0, gamma = 0) => ({ at, ...simulatedAngles({ alpha, beta, gamma }) });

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
    assert.equal(calibrated().update(simulated(275, 0, beta, gamma)).code, expected);
  }
});

test('límites de inclinación y rumbo mundial sin función auxiliar', () => {
  const engine = calibrated();
  assert.equal(engine.update(simulated(275, 0, 9.99)).code, 0);
  assert.equal(engine.update(simulated(300, 0, 10)).code, 1);
  assert.equal(engine.update(simulated(325, 0, 7)).code, 1);
  assert.equal(engine.update(simulated(350, 0, 6.99)).code, 0);
  assert.equal(engine.update(simulated(375, 14.99)).code, 0);
  assert.equal(engine.update(simulated(400, 15)).code, 0);
  assert.equal(engine.update(simulated(425, 12)).code, 0);
  assert.equal(engine.update(simulated(450, 11.99)).code, 0);
  assert.equal(engine.update(simulated(475, 345)).code, 0);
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
  assert.ok(Math.abs(rotationDot(deviceRotation(engine.neutral), deviceRotation(sample(0, 5, 40.5, 10)))) > 1 - 1e-9);
  assert.equal(engine.update(sample(1240, 5, 40, 10)).code, 0);
});

test('filtro limita una fluctuación breve y la histéresis retiene orientación estable', () => {
  const engine = calibrated(CONFIG);
  assert.equal(engine.update(simulated(290, 0, 24)).code, 0);
  assert.equal(engine.update(simulated(330, 0, -1)).code, 0);
  assert.equal(engine.update(simulated(370, 0, 24)).code, 1);
  assert.equal(engine.update(simulated(410, 0, 6)).code, 1);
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

test('el rumbo mundial se mantiene como telemetría y conserva una inclinación simultánea', () => {
  const result = calibrated().update(simulated(275, 20, 24, -24));
  assert.equal(result.code, 5);
  assert.ok(Math.abs(result.relative.heading - 20) < 1e-8);
});

function physical(beta, alpha = 0) {
  const engine = new OrientationEngine({ ...CONFIG, filterWeight: 1 });
  engine.beginCalibration();
  engine.update(sample(0, alpha, beta));
  engine.update(sample(250, alpha, beta));
  return engine;
}

test('muestras sintéticas reproducen el sentido frontal reportado en el POCO F3 y conservan el lateral', () => {
  const engine = physical(90);
  assert.equal(engine.update(sample(280, 0, 76)).code, 1);
  assert.equal(engine.update(sample(310, 0, 104)).code, 2);
  // Inclinación lateral pura de 16° alrededor de Y mundial, expresada en Euler Z-X'-Y''.
  assert.equal(engine.update(sample(340, 270, 74, 90)).code, 8);
  assert.equal(engine.update(sample(370, 90, 74, -90)).code, 4);
});

test('las cuatro diagonales se admiten con componentes por debajo de 10°', () => {
  for (const [forward, right, code] of [[8, 8, 9], [-8, 8, 10], [-8, -8, 6], [8, -8, 5]]) {
    assert.equal(calibrated().update(simulated(280, 0, forward, right)).code, code);
  }
});

test('sectores de 45° retienen dirección 6° más allá del límite y se reinician al soltar', () => {
  const engine = calibrated();
  const aim = (at, angle, radius = 15) => engine.update(simulated(at, 0,
    radius * Math.cos(angle * Math.PI / 180), radius * Math.sin(angle * Math.PI / 180))).code;
  assert.equal(aim(280, 20), 1);
  assert.equal(aim(310, 27), 1);
  assert.equal(aim(340, 29), 9);
  assert.equal(aim(370, 18), 9);
  assert.equal(aim(400, 16), 1);
  assert.equal(aim(430, 23, 6.99), 0);
  assert.equal(aim(460, 23), 9);
  // El mismo sector frontal rodea ±0°, sin depender de los signos de cada componente.
  assert.equal(aim(490, -1), 1);
  assert.equal(aim(520, 1), 1);
});

test('ruido radial pequeño y cambios de representación de Euler mantienen el neutral', () => {
  const engine = calibrated(CONFIG);
  for (let i = 0; i < 20; i++) {
    const sign = i % 2 ? 1 : -1;
    assert.equal(engine.update(simulated(280 + i * 50, 4 * sign, 6 * sign, 6)).kind, 'neutral');
  }
  for (const sign of [1, -1]) {
    const near = new OrientationEngine();
    near.beginCalibration();
    const look = sign === 1 ? 270 : 90;
    near.update(sample(0, look, sign * 89.9, 90));
    near.update(sample(100, (look + 180) % 360, sign * 90.1, -90));
    assert.equal(near.update(sample(250, 60, sign * 90, -sign * 60)).kind, 'neutral');
    assert.equal(near.update(sample(280, 0, sign * 90.2)).kind, 'neutral');
  }
});

test('cruzar ±90° con representaciones laterales equivalentes no introduce giro', () => {
  for (const sign of [1, -1]) {
    const engine = physical(sign * 90);
    const look = sign === 1 ? 270 : 90;
    const first = engine.update(sample(280, look, sign * 77, 90));
    const second = engine.update(sample(310, (look + 180) % 360, sign * 103, -90));
    assert.equal(first.code, 8);
    assert.equal(second.code, 8);
    assert.ok(Math.abs(first.pose.heading) < 1e-8);
    assert.ok(Math.abs(second.pose.heading) < 1e-8);
  }
});

test('representaciones equivalentes de un giro mundial no disparan auxiliares', () => {
  const engine = physical(90, 359);
  assert.equal(engine.update(sample(280, 0, 90)).code, 0);
  // Con el teléfono vertical, alpha y gamma pueden repartir el mismo rumbo mundial.
  const left = engine.update(sample(310, 10, 90, 10));
  assert.equal(left.code, 0);
  const right = engine.update(sample(340, 340, 90, -4));
  assert.equal(right.code, 0);
  assert.equal(engine.update(sample(370, 20, 75)).code, 1);
  assert.equal(engine.update(sample(400, 359, 75)).code, 1);
});

test('el neutral del simulador recupera los controles de una postura combinada', () => {
  const controls = { alpha: 350, beta: 38, gamma: -42 };
  assert.deepEqual(simulatorControls(simulatedAngles(controls)), controls);
  assert.deepEqual(simulatorControls(simulatedAngles(controls, true), true), controls);
});

test('giros tipo volante a ambos lados se distinguen de las inclinaciones laterales normales', () => {
  for (const [side, tilt, turn] of [[1, 8, 128], [-1, 4, 16]]) {
    const engine = physical(90);
    const alpha = side > 0 ? 270 : 90;
    assert.equal(engine.update(sample(280, alpha, 60, 90 * side)).code, tilt);
    const full = engine.update(sample(310, alpha, 1, 90 * side));
    assert.equal(full.code, turn);
    assert.ok(Math.abs(full.wheel.angle - 89 * side) < 1e-8);
  }
});

test('zona de transición, histéresis y retorno bloquean desplazamientos o giros repetidos', () => {
  const engine = physical(90);
  const position = (at, right) => engine.update({
    at, ...simulatedAngles({ alpha: 0, beta: 0, gamma: right }, true),
  });
  assert.equal(position(280, 49).code, 8);
  assert.equal(position(310, 51).kind, 'wheel-transition');
  assert.equal(position(340, 69).kind, 'wheel-transition');
  assert.equal(position(370, 70).code, 128);
  assert.equal(position(400, 56).code, 128);
  assert.equal(position(430, 54).kind, 'wheel-transition');
  assert.equal(position(460, -90).kind, 'wheel-transition');
  assert.equal(position(490, -28).kind, 'wheel-transition');
  assert.equal(position(520, 0).code, 0);
  assert.equal(position(550, -78).code, 16);
});

test('girar sobre la vertical mundial no activa el volante aun desde una postura inclinada', () => {
  for (const beta of [0, 45, 60, 89, 90, 110]) {
    for (const alpha of [65, 90, 135, 180, 260, 359]) {
      assert.equal(physical(beta).update(sample(280, alpha, beta)).code, 0);
    }
  }
});
