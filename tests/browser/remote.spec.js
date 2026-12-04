import { test, expect } from '@playwright/test';

async function connect(page) {
  await page.goto('./?laboratorio=1');
  await expect(page.locator('#transport-target')).toContainText('simulados');
  await page.getByRole('button', { name: 'Comprobar servicios' }).click();
  await expect(page.locator('#api-status')).toHaveText('Disponible · Simulado');
  await expect(page.locator('#rds-status')).toHaveText('Disponible · Simulado');
  await page.getByLabel('Correo del comprador').fill('comprador@example.test');
  await page.getByLabel('Contraseña').fill('dato-de-prueba');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByLabel('Contraseña')).toBeEmpty();
  await expect(page.locator('#authorized-vehicle')).toContainText('#1 · RC-IOT-001');
  await expect(page.locator('#remote-dispatch')).toContainText('inhibido · DEMO no · Pendiente no · Revisión cotejada');
  await expect(page.locator('#ws-event')).toContainText('Instantánea');
  await expect(page.getByRole('button', { name: 'Habilitar modo remoto' })).toBeDisabled();
  await page.getByLabel(/Confirmo que el dispositivo/).check();
}

async function remoteMode(page) {
  await expect(page.locator('#gesture')).toHaveText('DETENER');
  await page.getByRole('button', { name: 'Habilitar modo remoto' }).click();
  await expect(page.locator('#transport-mode')).toHaveText('Remoto simulado');
  await page.keyboard.down('h');
}

test('la confirmación admite cambios tras caducar el despacho y el panel explica cada bloqueo', async ({ page }) => {
  await connect(page);
  const hardware = page.getByLabel(/Confirmo que el dispositivo/);
  const remote = page.getByRole('button', { name: 'Habilitar modo remoto' });
  const local = page.getByRole('button', { name: 'Volver a modo local' });
  await expect(local).toBeDisabled();
  await expect(remote).toBeDisabled();
  await expect(page.locator('#remote-reason')).toContainText('Calibra');
  await hardware.uncheck();
  await expect(page.locator('#remote-reason')).toContainText('Confirma');
  await page.locator('#sim-title').click();
  await page.locator('#sim-toggle').click();
  await page.locator('#calibrate').click();
  await expect(page.locator('#gesture')).toHaveText('DETENER');
  await page.waitForTimeout(8100);
  await hardware.check();
  await expect(hardware).toBeChecked();
  await expect(remote).toBeEnabled();
  await page.getByRole('button', { name: 'Comprobar servicios' }).click();
  await expect(hardware).toBeChecked();
  await hardware.uncheck();
  await expect(hardware).not.toBeChecked();
  await expect(remote).toBeDisabled();
  await hardware.check();
  await remote.click();
  await expect(local).toBeEnabled();
  await hardware.uncheck();
  await expect(local).toBeDisabled();
  await expect(remote).toBeDisabled();
});

test('DETENER manual es el primer POST y un clic produce una sola aceptación', async ({ page }) => {
  await connect(page);
  await page.locator('#sim-title').click();
  await page.locator('#sim-toggle').click();
  await page.locator('#calibrate').click();
  await expect(page.locator('#gesture')).toHaveText('DETENER');
  await page.getByRole('button', { name: 'Habilitar modo remoto' }).click();
  await expect(page.locator('#http-status')).toHaveText('Sin solicitud');
  await page.locator('#stop').click();
  await expect(page.locator('#http-status')).toHaveText('HTTP 200 · DETENER aceptado');
  await expect(page.locator('#ws-correlation')).toContainText('Evento compatible');
  await expect(page.locator('#console-log li[data-code]')).toHaveCount(1);
});

test('el laboratorio admite ocho direcciones y auxiliares por transiciones, sin red externa', async ({ page, baseURL }) => {
  const external = [];
  await page.route('**/*', route => {
    if (!route.request().url().startsWith(baseURL)) { external.push(route.request().url()); return route.abort(); }
    return route.continue();
  });
  await connect(page);
  await page.locator('#sim-title').click();
  await page.locator('#sim-toggle').click();
  await page.locator('#calibrate').click();
  await remoteMode(page);

  const pose = (beta, gamma) => page.evaluate(([beta, gamma]) => {
    document.querySelector('#sim-beta').value = beta;
    document.querySelector('#sim-gamma').value = gamma;
  }, [beta, gamma]);
  const accepted = name => expect(page.locator('#console-log li[data-code]').last())
    .toContainText('HTTP 200 · ' + name + ' aceptado');
  for (const [beta, gamma, name] of [
    [30, 0, 'AVANZAR'], [30, 30, 'AVANZAR_DERECHA'], [0, 30, 'DERECHA'],
    [-30, 30, 'RETROCEDER_DERECHA'], [-30, 0, 'RETROCEDER'], [-30, -30, 'RETROCEDER_IZQUIERDA'],
    [0, -30, 'IZQUIERDA'], [30, -30, 'AVANZAR_IZQUIERDA'], [0, -90, 'LUCES'],
  ]) {
    await pose(beta, gamma);
    await accepted(name);
    await expect(page.locator('#ws-event')).toContainText('Movimiento · ' + name);
    await expect(page.locator('#ws-correlation')).toContainText('Evento compatible');
    await pose(0, 0);
    await accepted('DETENER');
    await expect(page.locator('#gesture')).toHaveText('DETENER');
  }
  await pose(0, 90);
  await expect(page.locator('#console-log')).toContainText('HTTP 200 · CLAXON aceptado');
  await accepted('DETENER');
  await pose(0, 0);
  await expect(page.locator('#gesture')).toHaveText('DETENER');
  await page.locator('[data-action="32"]').click();
  await expect(page.locator('#console-log')).toContainText('HTTP 200 · VELOCIDAD aceptado');
  await accepted('DETENER');
  await page.locator('[data-action="128"]').click();
  await expect(page.locator('#console-log li[data-code="128"]')).toHaveCount(2);
  await accepted('DETENER');
  await page.locator('[data-action="64"]').click();
  await expect(page.locator('#command')).toHaveText('DEMO_ORIGINAL · Local');
  await page.keyboard.up('h');
  expect(await page.locator('#console-log li[data-code]').evaluateAll(rows => rows.slice(0, 24)
    .map(row => Number(row.dataset.code)))).toEqual([
    1, 0, 9, 0, 8, 0, 10, 0, 2, 0, 6, 0, 4, 0, 5, 0, 16, 0, 128, 0, 32, 0, 128, 0,
  ]);
  await page.getByRole('button', { name: 'Volver a modo local' }).click();
  await expect(page.locator('#transport-mode')).toHaveText('Modo local');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.locator('#connection-feedback')).toContainText('HTTP 204');
  expect(external).toEqual([]);
});

test('pérdida de orientación en remoto simulado desarma, solicita STOP y exige nueva habilitación', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(screen.orientation, 'type', { value: 'portrait-primary' });
    addEventListener('deviceorientation', event => { if (event.isTrusted) event.stopImmediatePropagation(); }, true);
  });
  await connect(page);
  await page.getByRole('button', { name: 'Activar sensores' }).click();
  await page.evaluate(() => {
    window.demoPose = { alpha: 0, beta: 90, gamma: 0 };
    window.demoTimer = setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation', window.demoPose)), 40);
  });
  await page.getByRole('button', { name: 'Calibrar' }).click();
  await remoteMode(page);
  await page.evaluate(() => { window.demoPose.beta = 64; });
  await expect(page.locator('#http-status')).toContainText('HTTP 200 · AVANZAR');
  await page.evaluate(() => clearInterval(window.demoTimer));
  await expect(page.locator('#state-badge')).toHaveText('Error');
  await expect(page.locator('#http-status')).toHaveText('HTTP 200 · DETENER aceptado');
  await page.keyboard.up('h');
  await expect(page.locator('#transport-arm')).toHaveText('Desarmado');
});
