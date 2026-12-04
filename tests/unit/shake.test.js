import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../js/config.js';
import { ShakeEngine, simulatedAcceleration, worldUp } from '../../js/shake-engine.js';

const flat = { alpha: 0, beta: 0, gamma: 0 };
const upRight = { alpha: 190, beta: 90, gamma: 0 };
const rotated = { alpha: 12, beta: 0, gamma: 90 };
const fixture = (options = {}) => {
  const engine = new ShakeEngine();
  const events = [];
  const kind = options.kind ?? 'linear';
  const write = (at, z, attitude = options.attitude ?? flat, x = 0, timing = {}) => {
    const up = worldUp(attitude);
    const magnitude = z + (kind === 'with-gravity' ? options.gravity ?? 9.81 : 0);
    const acceleration = timing.acceleration ?? { x: up.x * magnitude + x, y: up.y * magnitude, z: up.z * magnitude };
    const result = engine.update({ at, kind, acceleration }, { ...attitude, at: timing.orientationAt ?? at }, timing.now ?? at);
    if (result.event) events.push(result.event);
    return result;
  };
  const rest = (start = 0) => [0, 50, 100, 150].map(dt => write(start + dt, 0)).at(-1);
  const shake = (start, sign) => [
    write(start, 7 * sign), write(start + 40, 7 * sign), write(start + 80, 0),
    write(start + 120, -6 * sign), write(start + 150, -6 * sign),
  ];
  return { engine, events, write, rest, shake };
};

test('proyecta en z, y y x, con el signo correcto e independencia de alpha', () => {
  const poses = [[flat, { x: 0, y: 0, z: 6 }],
    [upRight, { x: 0, y: 6, z: 0 }], [rotated, { x: -6, y: 0, z: 0 }],
    [{ alpha: 0, beta: -90, gamma: 0 }, { x: 0, y: -6, z: 0 }],
    [{ alpha: 295, beta: 30, gamma: 60 }, { x: -4.5, y: 3, z: Math.sqrt(3) * 1.5 }]];
  for (const [attitude, acceleration] of poses) {
    const { write, rest } = fixture({ attitude });
    rest();
    assert.ok(Math.abs(write(200, 0, attitude, 0, { acceleration }).vertical - 6) < 1e-8);
  }
  assert.equal(worldUp({ ...flat, beta: null }), null);
});

test('valida gravedad en reposo, estima el sesgo y conserva el signo en varias posturas', () => {
  for (const attitude of [flat, rotated, upRight]) {
    const { rest, shake, events } = fixture({ attitude, kind: 'with-gravity', gravity: 10.2 });
    const available = rest();
    assert.equal(available.state, 'ready');
    assert.ok(Math.abs(available.vertical) < 1e-8);
    shake(200, 1);
    assert.deepEqual(events, [{ direction: 'up', code: 128, at: 350 }]);
  }
});

test('rechaza gravedad fuera de tolerancia, invertida, lateral o no estacionaria', () => {
  for (const gravity of [6, -9.81, 14]) {
    const f = fixture({ kind: 'with-gravity', gravity });
    assert.equal(f.rest().state, 'gravity');
    f.shake(200, 1);
    assert.deepEqual(f.events, []);
  }
  const f = fixture({ kind: 'with-gravity' });
  for (let t = 0; t <= 400; t += 50) {
    assert.equal(f.write(t, 0, flat, 4).state, 'gravity');
  }
  assert.equal(f.rest(450).state, 'ready');
});

test('solo confirma al corroborar el frenado, y la dirección describe el impulso inicial', () => {
  const { rest, shake, events } = fixture({ attitude: upRight });
  rest();
  const readings = shake(200, 1);
  assert.ok(readings.slice(0, -1).every(reading => reading.state === 'tracking' && !reading.event));
  assert.deepEqual(events, [{ direction: 'up', code: 128, at: 350 }]);
});

test('umbral de 5 y ventana de 100–300 ms incluyen los límites', () => {
  const { write, rest, events } = fixture();
  rest();
  assert.equal(write(200, 4.99).state, 'resting');
  rest(250);
  for (const [dt, z] of [[0, 5], [50, 5], [100, 0], [200, 0], [250, -3], [300, -3]]) write(450 + dt, z);
  assert.deepEqual(events, [{ direction: 'up', code: 128, at: 750 }]);
  const earliest = fixture();
  earliest.rest();
  for (const [dt, z] of [[0, 5], [50, 5], [100, -3], [140, -3]]) earliest.write(200 + dt, z);
  assert.equal(earliest.events.length, 1);
});

test('bloqueo durante 800 ms y reposo posterior eliminan frenados y rebotes duplicados', () => {
  const { write, rest, shake, events } = fixture();
  rest();
  shake(200, 1);
  for (let t = 400; t <= 1100; t += 50) assert.equal(write(t, t % 100 ? -8 : 8).state, 'cooldown');
  assert.equal(write(350 + CONFIG.shakeCooldownMs, 7).state, 'resting');
  rest(1200);
  shake(1400, 1);
  assert.deepEqual(events.map(event => event.code), [128, 128]);
});

test('ignora caminar, inclinación corriente, giro, golpe breve e impulso sin frenado', () => {
  const traces = [
    Array.from({ length: 21 }, (_, i) => [Math.sin(i / 2) * 4.8, flat, 0]),
    Array.from({ length: 21 }, (_, i) => [0, { ...flat, beta: i * 4, gamma: i * 2 }, 0]),
    Array.from({ length: 21 }, (_, i) => [0, { ...flat, alpha: i * 12 }, 0]),
    [[8], [-7], [0], [0]],
    [[8], [8], [6], [4], [3], [2], [0], [0]],
    [[0, flat, 8], [0, flat, 8], [0, flat, -8], [0, flat, -8]],
    [[8], [8], [0], [-8, { ...flat, beta: 25 }], [-8, { ...flat, beta: 25 }]],
    [[8], [8], [0], [0], [0], [0], [-8], [-8]],
  ];
  for (const trace of traces) {
    const { write, rest, events } = fixture();
    rest();
    trace.forEach(([z, attitude, lateral], i) => write(200 + i * 50, z, attitude, lateral));
    assert.deepEqual(events, []);
  }
});

test('interrumpe un candidato ante huecos, lecturas parciales y orientación atrasada', () => {
  for (const timing of [
    { now: 600 }, { orientationAt: 30 }, { orientationAt: 306 }, { acceleration: { x: 0, y: null, z: 7 } },
  ]) {
    const { rest, write, events } = fixture();
    rest();
    write(200, 7);
    write(250, 7);
    assert.equal(write(305, 0, flat, 0, timing).state, 'unavailable');
    write(350, -7);
    write(400, -7);
    assert.deepEqual(events, []);
  }
  const duplicate = fixture();
  duplicate.rest();
  duplicate.write(200, 7);
  assert.equal(duplicate.write(200, 7).state, 'unavailable');
  const gap = fixture();
  gap.rest();
  gap.write(200, 7);
  gap.write(250, 7);
  gap.write(380, -7);
  gap.write(420, -7);
  assert.deepEqual(gap.events, []);
});

test('perfil del simulador pasa por el mismo detector y termina al finalizar el estímulo', () => {
  for (const direction of ['up', 'down']) {
    const f = fixture({ attitude: upRight });
    f.rest();
    for (const elapsed of [0, 50, 100, 150, 200, 250]) {
      f.write(200 + elapsed, 0, upRight, 0, { acceleration: simulatedAcceleration(direction, elapsed, upRight) });
    }
    assert.deepEqual(f.events.map(event => event.direction), direction === 'up' ? ['up'] : []);
    assert.equal(simulatedAcceleration(direction, 500, upRight), null);
  }
  assert.equal(simulatedAcceleration('unknown', 10, flat), null);
});

test('impulso descendente aislado o con frenado ascendente no produce ninguna acción', () => {
  const isolated = fixture();
  isolated.rest();
  for (let at = 200; at <= 550; at += 50) isolated.write(at, at < 300 ? -8 : 0);
  assert.deepEqual(isolated.events, []);

  const complete = fixture();
  complete.rest();
  assert.equal(complete.shake(200, -1).at(-1).state, 'cooldown');
  for (let at = 400; at <= 800; at += 50) complete.write(at, at % 100 ? -8 : 8);
  assert.deepEqual(complete.events, []);
});

test('acepta un frenado natural temprano solo si hay dos muestras dentro de la ventana', () => {
  const confirmed = fixture({ attitude: upRight });
  confirmed.rest();
  for (const [at, z] of [[200, 5.5], [233, 6.2], [279, -3.5], [307, -4], [341, -3.2]]) {
    const result = confirmed.write(at, z);
    if (at < 341) assert.equal(result.event, undefined);
  }
  assert.deepEqual(confirmed.events, [{ direction: 'up', code: 128, at: 341 }]);

  const earlyOnly = fixture({ attitude: upRight });
  earlyOnly.rest();
  for (const [at, z] of [[200, 6], [232, 6], [260, -4], [289, -4], [311, 0], [390, 0], [480, 0], [503, 0]]) {
    earlyOnly.write(at, z);
  }
  assert.deepEqual(earlyOnly.events, []);
  assert.match(earlyOnly.engine.lastRejection, /ventana/);
});

test('sacudida ascendente sintética funciona con cadencias de 16 a 75 ms sin repetir el pulso', () => {
  for (const cadence of [16, 33, 50, 75]) {
    for (const kind of ['linear', 'with-gravity']) {
      const f = fixture({ kind, attitude: { alpha: 21, beta: 79, gamma: 4 } });
      for (let at = 0; at <= 1000; at += cadence) {
        const elapsed = at - 300;
        const z = elapsed < 0 ? 0 : elapsed < 149 ? 6 : elapsed <= 299 ? -4 : 0;
        f.write(at, z);
      }
      assert.deepEqual(f.events.map(({ code }) => code), [128], `${kind}, ${cadence} ms`);
    }
  }
});

test('conserva el último rechazo por un pico aislado o por pérdida de cadencia', () => {
  const isolated = fixture();
  isolated.rest();
  isolated.write(200, 7);
  isolated.write(230, -4);
  isolated.write(260, 0);
  assert.match(isolated.engine.lastRejection, /segunda muestra/);
  assert.equal(isolated.engine.lastGapMs, 30);
  assert.deepEqual(isolated.events, []);

  const gap = fixture();
  gap.rest();
  gap.write(200, 7);
  gap.write(245, 6);
  gap.write(351, -4);
  assert.match(gap.engine.lastRejection, /cadencia/);
  assert.equal(gap.engine.lastGapMs, 106);
  assert.deepEqual(gap.events, []);
});
