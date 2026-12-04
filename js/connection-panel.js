import { byId } from './ui.js';
import { COMMANDS } from './config.js';

export function bindConnectionPanel({ lab, transport, simulated, controls, selectRemote, inputBlocker }) {
  const set = (id, value) => {
    const node = byId(id);
    if (node.textContent !== value) node.textContent = value;
  };
  const hardware = byId('hardware-off');
  const remoteButton = byId('select-remote');
  const localButton = byId('select-local');
  let lastCatalog;
  let hardwareSession;
  function availability() {
    const blocker = transport.remote ? '' : transport.flight ? 'Espera a que termine la solicitud REST.'
      : lab.remoteBlocker() || inputBlocker();
    remoteButton.disabled = transport.remote || Boolean(blocker);
    localButton.disabled = !transport.remote;
    set('remote-reason', transport.remote ? 'Modo remoto activo. Mantén la habilitación desde neutral.'
      : blocker || 'Condiciones verificadas. Puedes habilitar el modo remoto.');
  }
  function render() {
    const signedIn = Boolean(lab.session);
    set('transport-mode', transport.remote ? simulated ? 'Remoto simulado' : 'Modo remoto' : 'Modo local');
    set('transport-target', simulated ? 'Laboratorio local. REST, WSS y RDS simulados.'
      : lab.enabled ? 'AWS · HTTPS y WSS' : 'Integración AWS desactivada en esta revisión.');
    const status = value => simulated ? value + ' · Simulado' : value;
    set('api-status', status(lab.api));
    set('rds-status', status(lab.database));
    set('wss-status', status(lab.ws));
    set('http-status', transport.http);
    set('http-request', transport.request);
    set('ws-event', transport.event);
    set('ws-correlation', transport.match);
    set('connection-feedback', [lab.feedback, transport.feedback].filter(Boolean).join(' '));
    set('authorized-vehicle', lab.unit ? `#1 · ${lab.unit.nombre} · ${lab.unit.modelo ?? 'Modelo sin datos'}` : 'Sin sesión');
    const dispatch = lab.dispatch;
    set('remote-dispatch', dispatch ? `${dispatch.estado} · DEMO ${dispatch.demo_original ? 'sí' : 'no'} · ` +
      `Pendiente ${dispatch.demo_original_pendiente ? 'sí' : 'no'} · ${lab.catalogReady ? 'Revisión cotejada' : 'Revisión sin verificar'}` : 'Sin verificar');
    set('transport-arm', transport.flight ? 'REST en curso' : controls.held ? 'Armado · habilitación mantenida' : 'Desarmado');
    if (hardwareSession !== lab.session) {
      hardwareSession = lab.session;
      hardware.checked = Boolean(lab.hardwareOff);
    }
    byId('service-check').disabled = !lab.enabled || lab.checkingHealth;
    for (const id of ['buyer-login', 'buyer-email', 'buyer-password']) byId(id).disabled = !lab.enabled || signedIn || lab.busy;
    byId('buyer-logout').disabled = !signedIn || lab.closing;
    hardware.disabled = !signedIn || lab.closing;
    availability();
    const catalogKey = [lab.catalog, lab.catalogReady];
    if (!lastCatalog || catalogKey.some((part, index) => part !== lastCatalog[index])) {
      lastCatalog = catalogKey;
      byId('effective-catalog').replaceChildren(...Object.values(COMMANDS).map(command => {
        const row = document.createElement('li');
        const effective = lab.catalogReady && lab.resolve(command.code);
        row.textContent = `${command.code} · ${command.name} · ${command.code === 64 ? 'Solo local'
          : effective ? 'ID ' + effective.id : 'Sin habilitación remota'}`;
        return row;
      }));
    }
  }

  byId('service-check').addEventListener('click', () => { void lab.health(); render(); });
  byId('buyer-form').addEventListener('submit', event => {
    event.preventDefault();
    const password = byId('buyer-password');
    const email = byId('buyer-email');
    const login = lab.login(email.value, password.value);
    password.value = email.value = '';
    void login;
  });
  byId('buyer-logout').addEventListener('click', () => void lab.logout(() => {
    transport.exit('Cierre de sesión.');
    return transport.settled();
  }));
  hardware.addEventListener('input', event => {
    lab.hardwareOff = event.target.checked;
    if (!lab.hardwareOff) transport.exit('Se retiró la confirmación de hardware desconectado.');
    else if (lab.api === 'Disponible') void lab.refreshDispatch();
    render();
  });
  byId('select-remote').addEventListener('click', selectRemote);
  byId('select-local').addEventListener('click', () => transport.exit('Cambio a modo local.'));
  return { render, availability };
}
