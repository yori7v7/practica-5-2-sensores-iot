export const CONFIG = Object.freeze({
  tiltEnter: 10, tiltExit: 7, turnEnter: 15, turnExit: 12,
  stabilityMs: 250, neutralJitter: 3, filterWeight: 0.4,
  sampleMaxAgeMs: 500, sampleMaxGapMs: 500, updateMs: 50,
  sensorInitialTimeoutMs: 2200, sensorPermissionTimeoutMs: 12000,
  shakeThreshold: 5, shakeMinMs: 100, shakeMaxMs: 300, shakeCooldownMs: 800,
  shakeBrake: 3, shakeQuiet: 1.5, shakeRestMs: 150, shakeMaxLateral: 3.5,
  shakeMaxAcceleration: 45, shakeMaxSkewMs: 120, shakeMaxGapMs: 100, shakeMaxTilt: 12,
  shakeGravity: 9.80665, shakeGravityTolerance: 1.5,
  pulseMs: 500, logLimit: 40,
  // Validar estos signos en el teléfono durante el ensayo en vertical.
  signs: Object.freeze({ alphaRight: 1, betaForward: 1, gammaRight: 1 }),
});

export const STOP = 0;
export const DEMO = 64;
export const SHAKE_COMMANDS = Object.freeze({ up: 128, down: STOP });
export const TURN_COMMANDS = Object.freeze({ left: 16, right: 32 });
// Filas de beta (atrás, neutral, delante) y columnas de gamma (izquierda, neutral, derecha).
export const TILT_COMMANDS = Object.freeze([
  Object.freeze([6, 2, 10]), Object.freeze([4, STOP, 8]), Object.freeze([5, 1, 9]),
]);

export const COMMANDS = Object.freeze(Object.fromEntries([
  [0, 'DETENER', 'Detener', 'stop'], [1, 'AVANZAR', 'Avanzar', 'direction', '↑'],
  [2, 'RETROCEDER', 'Retroceder', 'direction', '↓'],
  [4, 'IZQUIERDA', 'Izquierda', 'direction', '←'],
  [5, 'AVANZAR_IZQUIERDA', 'Avanzar a la izquierda', 'direction', '↖', [1, 4]],
  [6, 'RETROCEDER_IZQUIERDA', 'Retroceder a la izquierda', 'direction', '↙', [2, 4]],
  [8, 'DERECHA', 'Derecha', 'direction', '→'],
  [9, 'AVANZAR_DERECHA', 'Avanzar a la derecha', 'direction', '↗', [1, 8]],
  [10, 'RETROCEDER_DERECHA', 'Retroceder a la derecha', 'direction', '↘', [2, 8]],
  [16, 'LUCES', 'Luces', 'discrete'], [32, 'VELOCIDAD', 'Velocidad', 'discrete'],
  [DEMO, 'DEMO_ORIGINAL', 'Demo original', 'discrete'], [128, 'CLAXON', 'Claxon', 'discrete'],
].map(([code, name, label, kind, arrow, requires = []]) =>
  [code, Object.freeze({ code, name, label, kind, arrow, requires: Object.freeze(requires) })])));

export const LOCAL_CODES = Object.freeze(Object.values(COMMANDS).map(command => command.code));
