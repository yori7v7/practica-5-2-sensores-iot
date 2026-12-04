import { ApiError } from './api-client.js';
import { apiDetail } from './lab-session.js';
import { COMMANDS, DEMO, STOP } from './config.js';
import { Correlation } from './correlation.js';
import { TEST_VEHICLE, TRANSPORT } from './remote-config.js';

// Serialización e invalidación de la práctica 5.1; el reconocedor 5.2 emite transiciones.
export class RemoteControl {
  constructor({ lab, onChange, onDisarm, onNotice = () => {}, now = Date.now }) {
    Object.assign(this, { lab, onChange, onDisarm, onNotice, now });
    this.remote = this.risk = this.stopPending = false;
    this.generation = 0;
    this.request = 'Sin solicitud';
    this.http = 'Sin solicitud';
    this.event = 'Sin eventos';
    this.match = 'Sin correlación';
  }

  enable() {
    if (this.flight || !this.lab.gates().operate) return false;
    this.remote = true;
    this.feedback = '';
    this.onChange();
    return true;
  }

  exit(reason) {
    if (!this.remote) return;
    this.remote = false;
    this.feedback = reason;
    this.onDisarm(reason);
    this.stop(reason);
    this.onChange();
  }

  send(command) {
    if (!this.remote || command.code === DEMO) return;
    if (command.code === STOP) { this.stop(); return; }
    if (!this.lab.gates().operate || !this.lab.resolve(command.code) || this.flight) {
      this.exit('Transición descartada. Comprueba el servicio y vuelve a habilitar.');
      return;
    }
    this.start(command.code);
  }

  stop(reason = 'DETENER prioritario.', { manual = false } = {}) {
    const explicitStop = manual && this.remote;
    if ((!explicitStop && !this.risk && !this.flight) || this.stopPending || this.flight?.code === STOP) return;
    this.generation++;
    this.stopPending = explicitStop || this.risk;
    clearTimeout(this.correlationTimer);
    this.correlation = null;
    this.match = 'Sin correlación';
    this.request = this.stopPending ? 'DETENER pendiente · ' + reason : 'Transición anterior invalidada';
    this.http = this.stopPending ? 'DETENER sin confirmación HTTP' : 'Sin solicitud de movimiento';
    this.onChange();
    this.flushStop();
  }

  flushStop() {
    if (this.flight || !this.stopPending) return;
    this.stopPending = false;
    this.start(STOP);
  }

  start(code) {
    const flight = { code, generation: ++this.generation, session: this.lab.session };
    this.flight = flight;
    this.request = 'Verificando despacho · ' + COMMANDS[code].name;
    this.http = code === STOP ? 'DETENER sin confirmación HTTP' : 'Pendiente';
    this.match = 'Sin correlación';
    clearTimeout(this.correlationTimer);
    this.correlation = null;
    this.onChange();
    this.completing = this.complete(flight);
  }

  async complete(flight) {
    const { code, generation, session } = flight;
    const current = () => generation === this.generation && session === this.lab.session;
    try {
      const verified = await this.lab.refreshDispatch();
      if (!current()) {
        if (generation === this.generation) throw new ApiError('access', 'La sesión ya no está disponible.');
        return;
      }
      const gates = this.lab.gates();
      const command = this.lab.resolve(code);
      if (!verified || !command || (code === STOP ? !gates.stop : !gates.operate || !this.remote)) {
        throw new ApiError('access', 'Despacho, catálogo o canal sin autorización vigente.');
      }
      this.request = `POST · ${command.name} · ID ${command.id}`;
      this.correlation = new Correlation(command, TEST_VEHICLE, TRANSPORT.correlationMs);
      if (code !== STOP) this.risk = true;
      this.onChange();
      const response = await this.lab.apiClient.sendCommand(session.token, TEST_VEHICLE, command);
      if (!current()) return;
      if (code === STOP) this.risk = false;
      this.http = 'HTTP 200 · ' + command.name + ' aceptado';
      this.onNotice(this.http, code);
      this.correlation.accept(response, this.now());
      this.renderMatch();
      const correlation = this.correlation;
      this.correlationTimer = setTimeout(() => {
        if (this.correlation !== correlation) return;
        this.renderMatch(true);
        this.correlation = null;
        this.onChange();
      }, TRANSPORT.correlationMs);
    } catch (error) {
      if (generation !== this.generation) return;
      const detail = apiDetail(error);
      this.http = (code === STOP ? 'DETENER sin confirmación HTTP. ' : '') + detail;
      this.onNotice(this.http);
      this.correlation = null;
      if (code === STOP) {
        this.risk = false;
        this.lab.checkedAt = null;
        this.exit('DETENER quedó sin confirmación. Comprueba los servicios antes de volver a habilitar.');
      } else this.exit('Envío interrumpido. ' + detail);
    } finally {
      this.flight = null;
      this.flushStop();
      this.onChange();
    }
  }

  observe(event) {
    this.event = event.tipo_evento === 'movimiento'
      ? `Movimiento · ${event.comando} · ID ${event.id_evento}` : 'Instantánea · ' + (event.comando ?? 'sin comando');
    if (this.correlation) {
      this.correlation.observe(event, this.now());
      this.renderMatch();
    }
    this.onChange();
  }

  renderMatch(expired = false) {
    const result = this.correlation.result();
    this.match = result.status === 'compatible' ? 'Evento compatible · ' + result.event.id_evento
      : result.status === 'ambiguous' ? 'Coincidencia ambigua'
        : expired ? 'Evento sin verificar' : 'Esperando evidencia WSS';
  }

  async settled() {
    while (this.flight) await this.completing;
  }
}
