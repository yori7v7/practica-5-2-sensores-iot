import { CONFIG, SHAKE_COMMANDS } from './config.js';

// Preparado para alimentar el árbitro con un botón, independientemente del sensor.
export function simulatedShake(direction, at) {
  if (!Object.hasOwn(SHAKE_COMMANDS, direction) || !Number.isFinite(at)) return null;
  return { code: SHAKE_COMMANDS[direction], until: at + CONFIG.pulseMs };
}
