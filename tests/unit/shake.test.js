import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../js/config.js';
import { ShakeEngine, simulatedAcceleration, worldUp } from '../../js/shake-engine.js';

const flat = { alpha: 0, beta: 0, gamma: 0 };
const upRight = { alpha: 190, beta: 90, gamma: 0 };
const rotated = { alpha: 12, beta: 0, gamma: 90 };

test('Asistido registra la habilitación aunque falten muestras y conserva el resultado por perfil', () => {
  const engine = new ShakeEngine();
  engine.beginAttempt(10, 'synthetic-test', 'Reposo.');
  engine.setProfile('assisted');
  assert.equal(engine.profileKey, 'assisted');
  assert.equal(engine.lastSummary.profile, 'Estándar');
  assert.equal(engine.activeSummary, null);
  engine.beginAssistedAttempt(50, 'synthetic-test');
  engine.describeAssistance({ blocked: ['heading'] });
  assert.equal(engine.activeSummary.profile, 'Asistido');
  assert.equal(engine.activeSummary.samples, 0);
  assert.equal(engine.activeSummary.result, null);
  engine.interrupt('Habilitación liberada.');
  assert.equal(engine.lastSummary.profile, 'Asistido');
  assert.deepEqual(engine.lastSummary.preparation.blocked, ['heading']);
});
const fixture = (options = {}) => {
  const engine = new ShakeEngine();
  if (options.profile) engine.setProfile(options.profile);
  const events = [];
  const kind = options.kind ?? 'linear';
  const write = (at, z, attitude = options.attitude ?? flat, x = 0, timing = {}) => {
    const up = worldUp(attitude);
    const magnitude = z + (kind === 'with-gravity' ? options.gravity ?? 9.81 : 0);
    const acceleration = timing.acceleration ?? { x: up.x * magnitude + x, y: up.y * magnitude, z: up.z * magnitude };
    const result = engine.update({ at, kind, acceleration }, { ...attitude, at: timing.orientationAt ?? at },
      timing.now ?? at, timing.context);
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
    shake(200, -1);
    assert.deepEqual(events, [{ direction: 'down', code: 128, at: 350 }]);
  }
});

test('rechaza gravedad fuera de tolerancia, invertida, lateral o no estacionaria', () => {
  for (const gravity of [6, -9.81, 14]) {
    const f = fixture({ kind: 'with-gravity', gravity });
    assert.equal(f.rest().state, 'gravity');
    f.shake(200, -1);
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
  const readings = shake(200, -1);
  assert.ok(readings.slice(0, -1).every(reading => reading.state === 'tracking' && !reading.event));
  assert.deepEqual(events, [{ direction: 'down', code: 128, at: 350 }]);
});

test('umbral de 5 y ventana de 100–300 ms incluyen los límites', () => {
  const { write, rest, events } = fixture();
  rest();
  assert.equal(write(200, 4.99).state, 'resting');
  rest(250);
  for (const [dt, z] of [[0, -5], [50, -5], [100, 0], [200, 0], [250, 3], [300, 3]]) write(450 + dt, z);
  assert.deepEqual(events, [{ direction: 'down', code: 128, at: 750 }]);
  const earliest = fixture();
  earliest.rest();
  for (const [dt, z] of [[0, -5], [50, -5], [100, 3], [140, 3]]) earliest.write(200 + dt, z);
  assert.equal(earliest.events.length, 1);
});

test('bloqueo durante 800 ms y reposo posterior eliminan frenados y rebotes duplicados', () => {
  const { write, rest, shake, events } = fixture();
  rest();
  shake(200, -1);
  for (let t = 400; t <= 1100; t += 50) assert.equal(write(t, t % 100 ? -8 : 8).state, 'cooldown');
  assert.equal(write(350 + CONFIG.shakeCooldownMs, 7).state, 'resting');
  rest(1200);
  shake(1400, -1);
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
    trace.forEach(([z, attitude, lateral], i) => write(200 + i * 50, -z, attitude, lateral));
    assert.deepEqual(events, []);
  }
});

test('interrumpe un candidato ante huecos, lecturas parciales y orientación atrasada', () => {
  for (const timing of [
    { now: 600 }, { orientationAt: 30 }, { orientationAt: 306 }, { acceleration: { x: 0, y: null, z: 7 } },
  ]) {
    const { rest, write, events } = fixture();
    rest();
    write(200, -7);
    write(250, -7);
    assert.equal(write(305, 0, flat, 0, timing).state, 'unavailable');
    write(350, 7);
    write(400, 7);
    assert.deepEqual(events, []);
  }
  const duplicate = fixture();
  duplicate.rest();
  duplicate.write(200, -7);
  assert.equal(duplicate.write(200, -7).state, 'unavailable');
  const gap = fixture();
  gap.rest();
  gap.write(200, -7);
  gap.write(250, -7);
  gap.write(380, 7);
  gap.write(420, 7);
  assert.deepEqual(gap.events, []);
});

test('perfil del simulador pasa por el mismo detector y termina al finalizar el estímulo', () => {
  for (const direction of ['up', 'down']) {
    const f = fixture({ attitude: upRight });
    f.rest();
    for (const elapsed of [0, 50, 100, 150, 200, 250]) {
      f.write(200 + elapsed, 0, upRight, 0, { acceleration: simulatedAcceleration(direction, elapsed, upRight) });
    }
    assert.deepEqual(f.events.map(event => event.direction), direction === 'down' ? ['down'] : []);
    assert.equal(simulatedAcceleration(direction, 500, upRight), null);
  }
  assert.equal(simulatedAcceleration('unknown', 10, flat), null);
});

test('impulso ascendente aislado o con frenado descendente no produce ninguna acción', () => {
  const isolated = fixture();
  isolated.rest();
  for (let at = 200; at <= 550; at += 50) isolated.write(at, at < 300 ? 8 : 0);
  assert.deepEqual(isolated.events, []);

  const complete = fixture();
  complete.rest();
  assert.equal(complete.shake(200, 1).at(-1).state, 'cooldown');
  for (let at = 400; at <= 800; at += 50) complete.write(at, at % 100 ? -8 : 8);
  assert.deepEqual(complete.events, []);
});

test('acepta un frenado natural temprano solo si hay dos muestras dentro de la ventana', () => {
  const confirmed = fixture({ attitude: upRight });
  confirmed.rest();
  for (const [at, z] of [[200, 5.5], [233, 6.2], [279, -3.5], [307, -4], [341, -3.2]]) {
    const result = confirmed.write(at, -z);
    if (at < 341) assert.equal(result.event, undefined);
  }
  assert.deepEqual(confirmed.events, [{ direction: 'down', code: 128, at: 341 }]);

  const earlyOnly = fixture({ attitude: upRight });
  earlyOnly.rest();
  for (const [at, z] of [[200, 6], [232, 6], [260, -4], [289, -4], [311, 0], [390, 0], [480, 0], [503, 0]]) {
    earlyOnly.write(at, -z);
  }
  assert.deepEqual(earlyOnly.events, []);
  assert.match(earlyOnly.engine.lastRejection, /ventana/);
});

test('sacudida descendente sintética funciona con cadencias de 16 a 75 ms sin repetir el pulso', () => {
  for (const cadence of [16, 33, 50, 75]) {
    for (const kind of ['linear', 'with-gravity']) {
      const f = fixture({ kind, attitude: { alpha: 21, beta: 79, gamma: 4 } });
      for (let at = 0; at <= 1000; at += cadence) {
        const elapsed = at - 300;
        const z = elapsed < 0 ? 0 : elapsed < 149 ? -6 : elapsed <= 299 ? 4 : 0;
        f.write(at, z);
      }
      assert.deepEqual(f.events.map(({ code }) => code), [128], `${kind}, ${cadence} ms`);
    }
  }
});

test('conserva el último rechazo por un pico aislado o por pérdida de cadencia', () => {
  const isolated = fixture();
  isolated.rest();
  isolated.write(200, -7);
  isolated.write(230, 4);
  isolated.write(260, 0);
  assert.match(isolated.engine.lastRejection, /segunda muestra/);
  assert.equal(isolated.engine.lastGapMs, 30);
  assert.deepEqual(isolated.events, []);

  const gap = fixture();
  gap.rest();
  gap.write(200, -7);
  gap.write(245, -6);
  gap.write(351, 4);
  assert.match(gap.engine.lastRejection, /cadencia/);
  assert.equal(gap.engine.lastGapMs, 106);
  assert.deepEqual(gap.events, []);
});

test('los perfiles adaptativos aceptan impulsos débiles con evidencia temporal y un pico por fase', () => {
  for (const [profile, expectedHigh, expectedVeryHigh] of [
    ['standard', 0, 0], ['high', 1, 0], ['very-high', 1, 1],
  ]) {
    for (const [impulse, support, brake, tail, expected] of [[-2.65, -1.95, 1.6, 1.2, expectedHigh],
      [-1.58, -1.2, 0.86, 0.64, expectedVeryHigh]]) {
      for (const kind of ['linear', 'with-gravity']) {
        const f = fixture({ profile, kind, attitude: upRight });
        for (let at = 0; at <= 280; at += 40) f.write(at, 0);
        for (const [at, z] of [[320, impulse], [355, support], [395, 0], [440, brake], [480, tail], [520, 0]]) f.write(at, z);
        assert.deepEqual(f.events.map(event => event.code), expected ? [128] : [], `${profile}, ${kind}, ${impulse}`);
      }
    }
  }
});

test('muy alta filtra ruido, pasos sintéticos, aceleración lateral y picos demasiado breves', () => {
  const traces = [
    Array.from({ length: 15 }, (_, i) => [i * 30, Math.sin(i * 2) * 0.52, 0.2]),
    Array.from({ length: 15 }, (_, i) => [i * 40, -2.2 * Math.cos(i * 0.5), 2.8]),
    Array.from({ length: 15 }, (_, i) => [i * 40, -2.2 * Math.cos(i * 0.5), 0.3]),
    [[0, -1.8], [5, -1.7], [14, -1.4], [30, 0], [120, 1.2], [150, 0.9]],
    [[0, -1.8], [30, -1.4], [80, 0], [120, 0.74], [155, 0.68], [180, 0]],
    [[0, -1.8], [30, -1.4], [80, 0], [120, 0.92], [126, 0.7], [140, 0]],
  ];
  for (const trace of traces) {
    const f = fixture({ profile: 'very-high' });
    for (let at = 0; at <= 280; at += 40) f.write(at, 0);
    trace.forEach(([dt, z, lateral]) => f.write(320 + dt, z, flat, lateral));
    assert.deepEqual(f.events, []);
  }
  const uncalibrated = fixture({ profile: 'very-high', kind: 'with-gravity', gravity: -9.81 });
  for (let at = 0; at <= 280; at += 40) assert.equal(uncalibrated.write(at, 0).state, 'gravity');
  uncalibrated.shake(320, -1);
  assert.deepEqual(uncalibrated.events, []);
});

test('con todos los perfiles el reposo, la inclinación normal y la marcha sintética no activan claxon', () => {
  for (const profile of ['standard', 'high', 'very-high']) {
    const f = fixture({ profile, kind: 'with-gravity' });
    for (let at = 0; at <= 280; at += 40) f.write(at, 0, flat, 0.12);
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 4;
      f.write(320 + i * 40, 0, { ...flat, beta: 20 * Math.sin(angle), gamma: 20 * Math.cos(angle) });
    }
    for (let at = 960; at <= 1240; at += 40) f.write(at, 0);
    for (let i = 0; i < 17; i++) f.write(1280 + i * 40, -2.8 * Math.cos(i * 0.5), flat, 0.3);
    assert.deepEqual(f.events, [], profile);
  }
});

test('alta tolera una desviación moderada y muy alta conserva límites más estrictos', () => {
  for (const [profile, expected] of [['standard', []], ['high', [128]], ['very-high', []]]) {
    const f = fixture({ profile });
    for (let at = 0; at <= 280; at += 40) f.write(at, 0);
    f.write(320, -6);
    f.write(360, -5, { ...flat, beta: 17 }, 4);
    f.write(400, 0);
    f.write(440, 3.5);
    f.write(480, 3.5);
    f.write(520, 0);
    assert.deepEqual(f.events.map(({ code }) => code), expected);
  }
});

test('al cambiar perfil se descarta el candidato y se conserva la protección de un pulso previo', () => {
  const f = fixture();
  f.rest();
  f.write(200, -6);
  f.write(240, -6);
  assert.equal(f.engine.setProfile('high').state, 'unavailable');
  assert.equal(f.engine.candidate, null);
  assert.match(f.engine.diagnostics.attempt.reason, /sensibilidad/);
  f.write(320, 3);
  f.write(360, 3);
  assert.deepEqual(f.events, []);
  f.rest(400);
  f.shake(600, -1);
  f.write(790, 0);
  assert.deepEqual(f.events.map(event => event.code), [128]);
  f.engine.setProfile('very-high');
  assert.equal(f.write(800, -7).state, 'cooldown');
  assert.equal(f.engine.setProfile('constructor'), null);
});

test('el diagnóstico conserva extremos y cadencia del intento bajo el umbral tras volver al reposo', () => {
  const f = fixture();
  f.rest();
  for (const [at, z, x] of [[200, -2.1, 0.4], [230, -2.8, 1.1], [275, 0, 0], [350, 1.6, 0.3],
    [390, 1.3, 0.4], [435, 0, 0], [480, 0, 0], [530, 0, 0], [585, 0, 0], [630, 0, 0]]) f.write(at, z, flat, x);
  const { attempt } = f.engine.diagnostics;
  assert.equal(attempt.verticalMin, -2.8);
  assert.equal(attempt.verticalMax, 1.6);
  assert.ok(Math.abs(attempt.lateralMax - 1.1) < 1e-8);
  assert.equal(attempt.gapMin, 30);
  assert.equal(attempt.gapMax, 75);
  assert.match(attempt.reason, /umbral/);
  assert.deepEqual(f.events, []);
});

test('Asistido reconoce ambos signos con cadencia de 13–23 ms, picos dispares y aceleración diagonal', () => {
  for (const sign of [1, -1]) {
    for (const kind of ['linear', 'with-gravity']) {
      const f = fixture({ profile: 'assisted', kind, attitude: upRight });
      f.rest();
      const context = { gate: 'prepared', enabled: true, source: 'synthetic-test' };
      const tilt = { ...upRight, beta: 73 };
      for (const [at, z, x] of [[200, 20, 3.8], [213, 7, 6.39], [230, 0, 0], [253, 0, 0],
        [269, 0, 0], [292, -0.4, 0], [306, -4.27, -5.5], [321, -1.8, -3], [338, -4, 0], [354, 0, 0]]) {
        f.write(at, sign * z, at === 200 ? upRight : tilt, sign * x, { context });
      }
      assert.deepEqual(f.events, [{ direction: '3d', code: 128, at: 321, assisted: true }]);
      assert.match(f.engine.lastTrace.result, /asistida confirmada/);
      assert.equal(f.engine.lastTrace.source, 'synthetic-test');
      assert.equal(f.engine.lastTrace.samples[1].gapMs, 13);
      assert.equal(f.engine.lastTrace.samples.at(-1).tMs, 121);
      assert.equal(f.engine.lastTrace.samples.at(-1).candidate, '3d');
    }
  }
});

test('Asistido rechaza la inversión sin impulso, picos aislados, ruido y frenado sin apoyo en ventana', () => {
  const traces = [
    [[200, 25], [215, 0], [234, 0], [252, 0], [270, 0], [289, 0], [309, -4], [327, -4]],
    [[200, 7], [213, 3], [221, -4], [240, -5], [249, -4], [263, 0], [309, 0]],
    Array.from({ length: 15 }, (_, i) => [200 + i * 18, 0.6 * Math.sin(i), 0.8]),
  ];
  for (const trace of traces) {
    const f = fixture({ profile: 'assisted', attitude: upRight });
    f.rest();
    const context = { gate: 'prepared', enabled: true };
    trace.forEach(([at, z, x]) => f.write(at, z, { ...upRight, alpha: 334 }, x, { context }));
    assert.deepEqual(f.events, []);
  }
  const unprepared = fixture({ profile: 'assisted', attitude: upRight });
  unprepared.rest();
  unprepared.shake(200, -1);
  assert.deepEqual(unprepared.events, []);
  assert.equal(unprepared.engine.candidate, null);
});

test('Asistido reconoce sacudidas laterales puras y rechaza una aceleración perpendicular como frenado', () => {
  for (const perpendicular of [false, true]) {
    const f = fixture({ profile: 'assisted' });
    f.rest();
    for (const [at, x, brake] of [[200, 4, 0], [219, 3.3, 0], [238, 0, 0], [257, 0, -2.8], [274, 0, -2.1]]) {
      const acceleration = { x: perpendicular ? x : x + brake, y: perpendicular ? brake : 0, z: 0 };
      f.write(at, 0, flat, 0, { acceleration, context: { gate: 'prepared', enabled: true } });
    }
    assert.deepEqual(f.events.map(({ code }) => code), perpendicular ? [] : [128]);
  }
});

test('el perfil sintético asistido tolera variaciones del temporizador de escritorio', () => {
  for (const ticks of [[0, 49, 99, 149, 199, 249], [0, 57, 110, 168, 238, 280]]) {
    const f = fixture({ profile: 'assisted', attitude: upRight });
    f.rest();
    const context = { gate: 'prepared', enabled: true };
    for (const offset of ticks) {
      f.write(200 + offset, 0, upRight, 0, { context, acceleration: simulatedAcceleration('up', offset, upRight, true) });
    }
    assert.deepEqual(f.events.map(({ code }) => code), [128]);
  }
});

test('la traza conserva proyección, sincronización y motivo y limita muestras en intentos asistidos', () => {
  const f = fixture({ profile: 'assisted', attitude: upRight });
  const context = { gate: 'preparing', enabled: false, source: 'synthetic-test' };
  for (let i = 0; i < 600; i++) f.write(i * 4, 0, upRight, 0, { context });
  f.engine.interrupt('Prueba de límite.');
  assert.equal(f.engine.lastTrace.samples.length, 512);
  assert.equal(f.engine.lastTrace.omitted, 88);
  assert.equal(f.engine.lastTrace.samples[0].tMs, 0);
  assert.equal(f.engine.lastTrace.result, 'Prueba de límite.');
  assert.equal(f.engine.lastTrace.samples[100].vertical, 0);
  f.engine.reset();
  assert.equal(f.engine.lastTrace.samples.length, 512);

  const paired = fixture({ profile: 'assisted', attitude: upRight });
  paired.rest();
  const ready = { gate: 'prepared', enabled: true };
  paired.write(200, -6, upRight, 0, { context: ready, now: 210, orientationAt: 196 });
  paired.write(215, -5, upRight, 0, { context: ready, now: 225, orientationAt: 220 });
  const [good, rejected] = paired.engine.lastTrace.samples;
  assert.equal(good.orientationAgeMs, 4);
  assert.equal(good.deliveryMs, 10);
  assert.deepEqual(good.acceleration, { x: 0, y: -6, z: -6 * Math.cos(Math.PI / 2) });
  assert.equal(rejected.orientationAgeMs, -5);
  assert.match(rejected.reason, /preceda/);
  assert.deepEqual(paired.events, []);
});
