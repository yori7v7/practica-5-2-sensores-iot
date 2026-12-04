import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHAKE_SYNC } from '../../js/config.js';
import { ShakeSynchronizer } from '../../js/shake-sync.js';
import { ShakeEngine, worldUp } from '../../js/shake-engine.js';

const pose = (at, beta = 90, alpha = 0) => ({ at, alpha, beta, gamma: 0 });
const motion = { kind: 'linear', acceleration: { x: 0, y: 5, z: 0 } };

test('acepta orientación reciente en la entrega normal y conserva la marca real', () => {
  const sync = new ShakeSynchronizer();
  sync.remember(pose(90), 91);
  sync.enqueue(motion, 106, 107);
  const result = sync.take(107);
  assert.equal(result.orientation.at, 90);
  assert.equal(result.synchronization.state, 'previous');
  assert.equal(result.synchronization.ageMs, 16);
  assert.equal(result.synchronization.motionReceivedAt, 107);
  assert.equal(result.synchronization.beforeReceivedAt, 91);
});

test('espera la orientación previa entregada tarde e interpola por el arco corto en vertical', () => {
  const sync = new ShakeSynchronizer();
  sync.remember(pose(110, 100, 2), 111);
  sync.enqueue(motion, 100, 112);
  assert.equal(sync.take(112), null);
  assert.equal(sync.diagnostics.state, 'pending');
  assert.equal(sync.diagnostics.afterAt, 110);
  sync.remember(pose(90, 80, 358), 123);
  const result = sync.take(123);
  assert.equal(result.orientation.at, 100);
  assert.equal(result.synchronization.state, 'interpolated');
  assert.equal(result.synchronization.beforeAt, 90);
  assert.equal(result.synchronization.afterAt, 110);
  assert.ok(worldUp(result.orientation).y > 0.999);
  assert.equal(result.synchronization.delayed, 1);
});

test('procesa el búfer en tiempo de muestra con intervalos de 13–19 ms y rechaza lo ya adelantado', () => {
  const sync = new ShakeSynchronizer();
  sync.remember(pose(80), 90);
  sync.enqueue(motion, 124, 126);
  assert.equal(sync.take(126), null);
  sync.enqueue(motion, 141, 144);
  assert.equal(sync.canReorder(111), true);
  sync.enqueue(motion, 111, 145);
  sync.remember(pose(150), 151);
  assert.equal(sync.take(151), null); // El intervalo de 70 ms no permite interpolar.
  sync.remember(pose(100), 152);
  assert.deepEqual([sync.take(152), sync.take(152), sync.take(152)].map(match => match.at), [111, 124, 141]);
  assert.equal(sync.canReorder(123), false);
  assert.match(sync.enqueue(motion, 123, 153).reason, /ya procesada/);
});

test('vence a los 36 ms sin usar orientación solo posterior, obsoleta o llegada después del plazo', () => {
  for (const [before, after, pattern] of [[null, pose(205), /posterior/], [pose(60), null, /120 ms/], [null, null, /mismo marco/]]) {
    const sync = new ShakeSynchronizer();
    if (before) sync.remember(before, 80);
    if (after) sync.remember(after, 210);
    sync.enqueue(motion, 200, 210);
    assert.equal(sync.take(245), null);
    const failed = sync.take(246);
    assert.equal(failed.orientation, undefined);
    assert.equal(failed.synchronization.waitedMs, 36);
    assert.match(failed.synchronization.reason, pattern);
  }
  const late = new ShakeSynchronizer();
  late.enqueue(motion, 200, 210);
  late.remember(pose(190), 247);
  const failed = late.take(247);
  assert.match(failed.synchronization.reason, /llegó después/);
  assert.equal(failed.synchronization.lateAt, 190);
});

test('la pausa de pantalla descarta toda la cola y rechaza una entrega tardía del marco anterior', () => {
  const sync = new ShakeSynchronizer();
  sync.remember(pose(200), 204);
  sync.enqueue(motion, 229, 231);
  sync.enqueue(motion, 243, 245);
  const cancel = sync.cancel('Cambió la orientación de pantalla.', 246, true);
  assert.equal(cancel.dropped, 2);
  assert.equal(cancel.beforeAt, 200);
  assert.equal(sync.remember(pose(222), 247), false);
  sync.enqueue(motion, 241, 248);
  assert.equal(sync.take(280), null);
  assert.equal(sync.diagnostics.discarded, 3);
  assert.equal(sync.diagnostics.buffered, 0);
  sync.remember(pose(285), 286);
  sync.enqueue(motion, 286, 287);
  assert.equal(sync.take(287).orientation.at, 285);
});

test('limita el búfer de ambos sensores y el resumen conserva un fallo aun si la traza completa se llenó', () => {
  const sync = new ShakeSynchronizer();
  for (let at = 0; at < 70; at++) sync.remember(pose(at), at);
  assert.equal(sync.diagnostics.buffered, SHAKE_SYNC.historyLimit);
  for (let i = 0; i < SHAKE_SYNC.queueLimit; i++) sync.enqueue(motion, 110 + i, 135);
  assert.match(sync.enqueue(motion, 140, 141).reason, /lleno/);

  const engine = new ShakeEngine();
  engine.beginAttempt(0, 'synthetic-test', 'Observación.');
  for (let i = 0; i < 530; i++) {
    const at = i * 0.4;
    engine.update({ ...motion, at }, pose(at), at);
  }
  const context = { synchronization: { state: 'discarded', motionAt: 220, beforeAt: 53,
    reason: 'Sin orientación anterior vigente.' } };
  engine.update({ ...motion, at: 220 }, undefined, 236, context);
  assert.equal(engine.lastTrace.samples.length, 512);
  assert.equal(engine.lastSummary.recent.length, 6);
  assert.equal(engine.lastSummary.recent.at(-1).sync.motionMs, 220);
  assert.equal(engine.lastSummary.synchronization.beforeMs, 53);
  assert.match(engine.lastSummary.result, /Sin orientación/);
});
