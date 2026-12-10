import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { ApiClient, ApiError } from '../../js/api-client.js';
import { LabSession } from '../../js/lab-session.js';
import { Correlation } from '../../js/correlation.js';
import { RemoteControl } from '../../js/remote-control.js';
import { createLabFixture } from '../../js/lab-fixture.js';
import { COMMANDS } from '../../js/config.js';

const email = 'comprador@example.test';
const input = 'entrada-sintetica';
const silent = () => {};
const until = async predicate => {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await pause(5);
  }
  assert.fail('Condición del laboratorio sin confirmar.');
};
const json = data => Response.json(data);

async function setup(t, intercept = () => {}) {
  const fixture = createLabFixture();
  const calls = [];
  const sockets = [];
  class Socket extends fixture.WebSocketImpl {
    constructor(url, protocols) { super(url, protocols); sockets.push({ socket: this, url, protocols }); }
  }
  const lab = new LabSession({ enabled: true, WebSocketImpl: Socket, online: () => true, timeout: 100,
    socketOptions: { retryBase: 5, handshakeMs: 50 },
    fetchImpl: (url, options) => {
      calls.push({ path: url.pathname, method: options.method, body: options.body });
      return intercept(url, options, () => fixture.fetchImpl(url, options)) ?? fixture.fetchImpl(url, options);
    }, onChange: silent, onFault: reason => remote.exit(reason), onEvent: event => remote.observe(event) });
  let disarms = 0;
  const remote = new RemoteControl({ lab, onChange: silent, onDisarm: () => { disarms++; } });
  t.after(() => {
    remote.remote = false;
    clearTimeout(remote.correlationTimer);
    lab.clear('Fin del caso.');
  });
  await lab.health();
  await lab.login(email, input);
  await until(() => lab.ws === 'Disponible' && lab.observedDisconnected);
  lab.hardwareOff = true;
  const moves = () => calls.filter(call => call.path.endsWith('/movimientos')).map(call => JSON.parse(call.body));
  return { lab, remote, calls, sockets, moves, disarms: () => disarms };
}

test('salud, sesión, catálogo, despacho y ticket verifican el acceso antes del primer POST', async t => {
  const { lab, remote, calls, sockets, moves } = await setup(t);
  assert.equal(lab.api, 'Disponible');
  assert.equal(lab.database, 'Disponible');
  assert.equal(lab.unit.id_vehiculo, 1);
  assert.equal(remote.remote, false);
  lab.hardwareOff = false;
  assert.equal(remote.enable(), false);
  lab.hardwareOff = true;
  assert.equal(remote.enable(), true);
  assert.equal(sockets[0].protocols[0], 'iot43');
  assert.match(sockets[0].url, /^wss:\/\/[^/]+\/plataforma\/ws\/vehiculos\/1$/);
  assert.equal(calls.find(call => call.path.endsWith('/ticket')).body, undefined);
  remote.send(COMMANDS[64]);
  assert.deepEqual(moves(), []);
  remote.send(COMMANDS[5]);
  await remote.settled();
  assert.deepEqual(moves(), [{ id_comando: 1005, duracion_ms: 5000, modalidad: 'sensores' }]);
  assert.match(remote.http, /HTTP 200 · AVANZAR_IZQUIERDA/);
  assert.match(remote.match, /Evento compatible/);
  remote.stop();
  remote.stop();
  await remote.settled();
  assert.deepEqual(moves(), [{ id_comando: 1005, duracion_ms: 5000, modalidad: 'sensores' }, { id_comando: 1000 }]);
  await lab.logout(() => { remote.exit('Salir'); return remote.settled(); });
  assert.equal(lab.session, null);
  assert.match(lab.feedback, /204/);
});

test('catálogo con revisión distinta, DEMO pendiente o diagonal sin cardinal se rechaza', async t => {
  let unsafe = false;
  let mismatch = false;
  const { lab, remote, moves } = await setup(t, (url, opts, next) => {
    if (url.pathname.endsWith('/despacho') && (unsafe || mismatch)) {
      return next().then(async response => json({ ...await response.json(),
        ...(unsafe ? { demo_original_pendiente: true } : { revision_comandos: '1000' }) }));
    }
  });
  assert.equal(remote.enable(), true);
  const original = lab.catalog;
  lab.catalog = new Map(original);
  lab.catalog.delete(1);
  assert.equal(lab.resolve(5), null);
  lab.catalog = original;
  unsafe = true;
  await lab.refreshDispatch();
  assert.equal(remote.remote, false);
  assert.equal(lab.gates().stop, false);
  unsafe = false;
  mismatch = true;
  await lab.refreshDispatch();
  assert.equal(lab.gates().operate, false);
  assert.deepEqual(moves(), []);
});

test('STOP descarta la respuesta tardía, espera el POST en curso y se envía una sola vez', async t => {
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  const { remote, moves } = await setup(t, (url, opts, next) => {
    if (url.pathname.endsWith('/movimientos') && JSON.parse(opts.body).id_comando === 1001) return wait.then(next);
  });
  remote.enable();
  remote.send(COMMANDS[1]);
  await until(() => moves().length === 1);
  remote.stop();
  remote.stop();
  assert.match(remote.http, /sin confirmación/);
  assert.equal(moves().length, 1);
  release();
  await remote.settled();
  assert.deepEqual(moves(), [{ id_comando: 1001, duracion_ms: 5000, modalidad: 'sensores' }, { id_comando: 1000 }]);
  assert.match(remote.http, /HTTP 200 · DETENER/);
});

test('si STOP llega antes del POST se invalida la transición, incluso liberando tras una nueva consulta', async t => {
  let release;
  let pending = false;
  const { remote, moves } = await setup(t, (url, opts, next) => {
    if (pending && url.pathname.endsWith('/despacho')) return new Promise(resolve => { release = () => resolve(next()); });
  });
  pending = true;
  remote.enable();
  remote.send(COMMANDS[8]);
  await until(() => release);
  remote.stop();
  release();
  await remote.settled();
  assert.deepEqual(moves(), []);
});

test('la caída WSS envía STOP por REST y reconecta con un ticket nuevo sin rearmar', async t => {
  const { lab, remote, moves, sockets, disarms } = await setup(t);
  remote.enable();
  remote.send(COMMANDS[2]);
  await remote.settled();
  sockets[0].socket.close();
  await remote.settled();
  await until(() => sockets.length === 2 && lab.gates().operate);
  assert.deepEqual(moves(), [{ id_comando: 1002, duracion_ms: 5000, modalidad: 'sensores' }, { id_comando: 1000 }]);
  assert.notEqual(sockets[0].protocols[1], sockets[1].protocols[1]);
  assert.equal(remote.remote, false);
  assert.equal(disarms(), 1);
  remote.send(COMMANDS[4]);
  assert.equal(moves().length, 2);
  assert.equal(remote.enable(), true);
});

test('un STOP rechazado deja evidencia incierta y exige un diagnóstico nuevo', async t => {
  const { lab, remote, moves } = await setup(t, (url, opts) => {
    if (url.pathname.endsWith('/movimientos') && JSON.parse(opts.body).id_comando === 1000) {
      return Response.json({}, { status: 503 });
    }
  });
  remote.enable();
  remote.send(COMMANDS[128]);
  await remote.settled();
  remote.stop();
  await remote.settled();
  assert.deepEqual(moves(), [{ id_comando: 1128 }, { id_comando: 1000 }]);
  assert.match(remote.http, /DETENER sin confirmación HTTP.*503/);
  assert.equal(remote.remote, false);
  assert.equal(remote.enable(), false);
  await lab.health();
  assert.equal(remote.enable(), true);
});

test('401 autenticado y caducidad retiran el acceso sin aceptar respuestas anteriores', async t => {
  let revoked = false;
  const { lab, remote, moves } = await setup(t, url => {
    if (revoked && url.pathname.endsWith('/despacho')) return Response.json({}, { status: 401 });
  });
  remote.enable();
  revoked = true;
  remote.send(COMMANDS[1]);
  await remote.settled();
  assert.equal(lab.session, null);
  assert.deepEqual(moves(), []);
  revoked = false;
  await lab.login(email, input);
  lab.session.vence = new Date(Date.now() - 1).toISOString();
  lab.check(false);
  assert.equal(lab.session, null);
  assert.equal(remote.enable(), false);
});

test('HTTP distingue credenciales, timeout, JSON inválido y campos de respuesta incompatibles', async () => {
  const deny = new ApiClient({ fetchImpl: () => Response.json({}, { status: 401 }) });
  await assert.rejects(deny.login(email, input), error => error instanceof ApiError && error.status === 401);
  const slow = new ApiClient({ timeout: 5, fetchImpl: (_, { signal }) =>
    new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })) });
  await assert.rejects(slow.health(), { kind: 'timeout' });
  const invalid = new ApiClient({ fetchImpl: () => new Response('<html>') });
  await assert.rejects(invalid.health(), { kind: 'format' });
  const unrelated = new ApiClient({ fetchImpl: () => json({ resultado: 'ok', codigo: 0 }) });
  await assert.rejects(unrelated.sendCommand(input, 1, { id: 3, code: 1, name: 'AVANZAR' }), { kind: 'format' });
  assert.throws(() => unrelated.sendCommand(input, 1, { id: 3, code: 64, name: 'DEMO_ORIGINAL' }), { kind: 'input' });
});

test('correlación deduplica, exige todos los campos y declara dos coincidencias ambiguas', () => {
  const correlation = new Correlation({ id: 101, code: 1 }, 1, 50);
  const time = '2026-12-04T15:00:00.000Z';
  const event = { tipo_evento: 'movimiento', id_evento: 'a', id_vehiculo: 1, id_comando: 101,
    codigo: 1, comando: 'AVANZAR', conectado: false, origen: 'API', timestamp: time };
  correlation.observe({ ...event, id_evento: 'other', conectado: true }, 0);
  assert.equal(correlation.observe(event, 1).status, 'pending');
  assert.equal(correlation.accept({ ...event, fecha_actualizacion: time }, 10).status, 'compatible');
  assert.equal(correlation.observe(event, 30).status, 'compatible');
  assert.equal(correlation.observe({ ...event, id_evento: 'b' }, 61).status, 'compatible');
  assert.equal(correlation.observe({ ...event, id_evento: 'b' }, 40).status, 'ambiguous');
});
