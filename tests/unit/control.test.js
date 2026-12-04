import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arbitrate, CommandController, localAdapter } from '../../js/command-controller.js';
import { LOCAL_CODES } from '../../js/config.js';

const neutral = { kind: 'neutral', code: 0 };
const candidate = code => ({ kind: 'candidate', code });
const make = available => {
  const events = [];
  const controller = new CommandController({ available, adapter: localAdapter(command => events.push(command.code)) });
  return { controller, events };
};

test('opera solo con habilitación, y exige 250 ms por transición', () => {
  const { controller, events } = make();
  controller.update(candidate(1), 0);
  assert.equal(controller.start(candidate(1), 0), false);
  assert.equal(controller.start(neutral, 0), true);
  controller.update(candidate(1), 10);
  controller.update(candidate(1), 259);
  assert.deepEqual(events, []);
  controller.update(candidate(1), 260);
  for (let t = 261; t < 500; t++) controller.update(candidate(1), t);
  assert.deepEqual(events, [1]);
});

test('suelta la habilitación, detiene y requiere una nueva admisión', () => {
  const { controller, events } = make();
  controller.start(neutral, 0);
  controller.update(candidate(5), 10);
  controller.update(candidate(5), 260);
  controller.stop(261, 'Liberado.');
  controller.update(candidate(5), 600);
  assert.deepEqual(events, [5, 0]);
  assert.equal(controller.state, 'DESARMADO');
  assert.equal(controller.start(neutral, 601), true);
  assert.equal(controller.active, null);
});

test('neutral emite STOP una vez y no rearma una parada explícita', () => {
  const { controller, events } = make();
  controller.start(neutral, 0);
  controller.update(candidate(2), 10);
  controller.update(candidate(2), 260);
  controller.update(neutral, 270);
  controller.update(neutral, 280);
  controller.stop(290, 'Manual.', { force: true });
  assert.deepEqual(events, [2, 0]);
  assert.equal(controller.held, false);
});

test('acciones discretas esperan neutral para repetirse', () => {
  for (const code of [16, 32, 64, 128]) {
    const { controller, events } = make();
    controller.start(neutral, 0);
    controller.update(candidate(code), 10);
    controller.update(candidate(code), 260);
    controller.update(candidate(1), 300);
    controller.update(candidate(code), 550);
    assert.deepEqual(events, [code]);
    controller.update(neutral, 570);
    controller.update(candidate(code), 580);
    controller.update(candidate(code), 830);
    assert.deepEqual(events, [code, 0, code]);
  }
});

test('diagonal exige permiso de ambas cardinales, sin enviar sus componentes', () => {
  const denied = make(LOCAL_CODES.filter(code => code !== 4));
  denied.controller.start(neutral, 0);
  denied.controller.update(candidate(5), 10);
  assert.equal(denied.controller.state, 'ERROR');
  assert.deepEqual(denied.events, []);
  const { controller, events } = make();
  controller.start(neutral, 0);
  controller.update(candidate(5), 10);
  controller.update(candidate(5), 260);
  assert.deepEqual(events, [5]);
});

test('arbitrio detecta conflictos y DETENER tiene prioridad', () => {
  assert.equal(arbitrate({ orientation: { kind: 'tilt', code: 5 }, manual: 5 }).kind, 'conflict');
  assert.equal(arbitrate({ orientation: neutral, manual: 16, shake: 128 }).kind, 'conflict');
  assert.equal(arbitrate({ orientation: { kind: 'conflict', code: 0 }, shake: 0 }).kind, 'stop');
  const { controller, events } = make();
  controller.start(neutral, 0);
  controller.update(candidate(8), 10);
  controller.update({ kind: 'conflict', code: 0 }, 200);
  controller.update(candidate(8), 270);
  assert.deepEqual(events, [0]);
  assert.equal(controller.held, false);
});

test('una interrupción o lectura inválida detiene sin recuperar el armado', () => {
  const { controller, events } = make();
  controller.start(neutral, 0);
  controller.update(candidate(10), 10);
  controller.update(candidate(10), 260);
  controller.update(candidate(10), 761);
  controller.update(neutral, 800);
  assert.deepEqual(events, [10, 0]);
  assert.equal(controller.state, 'ERROR');
});

test('una sacudida cancela la orientación y emite claxon una vez después del frenado', () => {
  const { controller, events } = make();
  controller.start(neutral, 0);
  controller.update(candidate(1), 10);
  controller.update(candidate(1), 260);
  controller.update({ kind: 'suspended' }, 270);
  controller.update({ kind: 'shake', code: 128 }, 400);
  controller.update({ kind: 'shake', code: 128 }, 450);
  assert.deepEqual(events, [1, 0, 128]);
});

test('un giro pide STOP antes de la función y el retorno suspendido conserva el bloqueo discreto', () => {
  const { controller, events } = make();
  const wheelRight = { kind: 'turn', code: 128 };
  controller.start(neutral, 0);
  controller.update(candidate(8), 10);
  controller.update(candidate(8), 260);
  controller.update(wheelRight, 270);
  assert.deepEqual(events, [8, 0]);
  controller.update(wheelRight, 520);
  controller.update({ kind: 'suspended' }, 550);
  controller.update(wheelRight, 600);
  controller.update(wheelRight, 900);
  assert.deepEqual(events, [8, 0, 128]);
  controller.update(wheelRight, 1019);
  assert.deepEqual(events, [8, 0, 128]);
  controller.update(wheelRight, 1020);
  assert.deepEqual(events, [8, 0, 128, 0]);
  controller.update(wheelRight, 1050);
  assert.deepEqual(events, [8, 0, 128, 0]);
  controller.update(neutral, 1100);
  controller.update(wheelRight, 1150);
  controller.update(wheelRight, 1400);
  assert.deepEqual(events, [8, 0, 128, 0, 128]);
});
