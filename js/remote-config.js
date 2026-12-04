export const API_BASE = 'https://100-30-4-62.nip.io';
export const TEST_VEHICLE = 1;
// Activar únicamente en una revisión futura, tras el preflight y la autorización.
export const AWS_ENABLED = false;
export const TRANSPORT = Object.freeze({
  requestMs: 5000, healthRequestMs: 12000, authRequestMs: 12000,
  dispatchFreshMs: 8000, socketAttempts: 5, correlationMs: 5000,
});
