export function bindPortraitLock(button, report, onExit) {
  const automaticRotation = 'Desactiva la rotación automática del teléfono y úsalo en vertical.';
  let fullscreen = Boolean(document.fullscreenElement);
  let locked = false;
  let busy = false;
  let exits = 0;

  function syncFullscreen() {
    const current = Boolean(document.fullscreenElement);
    const exited = fullscreen && !current;
    fullscreen = current;
    if (exited) {
      exits++;
      locked = false;
      onExit();
      report('Saliste de pantalla completa. Vuelve a habilitar desde neutral.');
    }
    button.textContent = fullscreen ? 'Salir de pantalla completa' : locked ? 'Soltar vertical' : 'Fijar vertical';
  }

  document.addEventListener('fullscreenchange', syncFullscreen);
  button.addEventListener('click', async () => {
    if (busy) return;
    const orientation = window.screen?.orientation;
    busy = true;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        syncFullscreen();
        return;
      }
      if (locked) {
        orientation.unlock();
        locked = false;
        syncFullscreen();
        onExit();
        report('Orientación liberada. Vuelve a habilitar desde neutral.');
        return;
      }
      if (typeof orientation?.lock !== 'function') {
        report('Este navegador no ofrece bloqueo vertical. ' + automaticRotation);
        return;
      }
      const exit = exits;
      if (document.fullscreenEnabled !== false && typeof document.documentElement.requestFullscreen === 'function') {
        try {
          await document.documentElement.requestFullscreen();
          syncFullscreen();
        } catch {
          report('No se pudo abrir pantalla completa. ' + automaticRotation);
          return;
        }
      }
      await orientation.lock('portrait-primary');
      if (exit !== exits) return;
      locked = true;
      syncFullscreen();
      report('Orientación bloqueada en vertical.');
    } catch {
      report('El navegador no confirmó el bloqueo vertical. ' + automaticRotation);
    } finally {
      busy = false;
    }
  });
}
