import { expect, test } from '@playwright/test';

const status = page => page.locator('#sensor-status');
const hint = page => page.locator('#sensor-hint');
const gesture = page => page.locator('#gesture');
const codes = page => page.locator('#console-log li[data-code]').evaluateAll(items => items.map(item => +item.dataset.code));

async function prepareFullscreen(page, mode) {
  await page.addInitScript(mode => {
    let fullscreen = null;
    window.fullscreenTrace = [];
    Object.defineProperty(document, 'fullscreenElement', { get: () => fullscreen });
    Object.defineProperty(document, 'fullscreenEnabled', { value: true });
    Object.defineProperty(Element.prototype, 'requestFullscreen', { value: async function () {
      window.fullscreenTrace.push(['request', navigator.userActivation.isActive]);
      if (mode === 'reject-fullscreen') throw new DOMException('Sin permiso', 'NotAllowedError');
      fullscreen = this;
      document.dispatchEvent(new Event('fullscreenchange'));
    } });
    Object.defineProperty(document, 'exitFullscreen', { value: async function () {
      fullscreen = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    } });
    Object.defineProperty(screen.orientation, 'lock', { value: mode === 'unsupported' ? undefined : async type => {
      window.fullscreenTrace.push(['lock', type, Boolean(fullscreen)]);
      if (mode === 'reject-lock') throw new DOMException('Sin permiso', 'NotAllowedError');
    } });
  }, mode);
  await page.goto('./');
}

test('pantalla completa se solicita con un clic y la salida desarma el control local', async ({ page }) => {
  await prepareFullscreen(page, 'supported');
  await page.getByRole('button', { name: 'Fijar vertical' }).click();
  await expect(hint(page)).toHaveText('Orientación bloqueada en vertical.');
  expect(await page.evaluate(() => window.fullscreenTrace)).toEqual([['request', true], ['lock', 'portrait-primary', true]]);
  await page.getByText('Simulador de escritorio', { exact: true }).click();
  await page.getByRole('button', { name: 'Activar simulación' }).click();
  await page.getByRole('button', { name: 'Calibrar' }).click();
  await expect(gesture(page)).toHaveText('Neutral');
  await page.keyboard.down('h');
  await page.locator('#sim-beta').evaluate(slider => { slider.value = 30; });
  await expect(page.locator('#command')).toHaveText('AVANZAR · Local');
  await page.getByRole('button', { name: 'Salir de pantalla completa' }).click();
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([1, 0]);
  await expect(page.locator('#sim-fields')).toBeEnabled();
});

for (const [mode, expected, trace] of [
  ['unsupported', 'no ofrece bloqueo vertical', []],
  ['reject-fullscreen', 'No se pudo abrir pantalla completa', [['request', true]]],
  ['reject-lock', 'no confirmó el bloqueo vertical', [['request', true], ['lock', 'portrait-primary', true]]],
]) {
  test(`el caso ${mode} ofrece rotación manual y mantiene DETENER disponible`, async ({ page }) => {
    await prepareFullscreen(page, mode);
    await page.getByRole('button', { name: 'Fijar vertical' }).click();
    await expect(hint(page)).toContainText(expected);
    await expect(hint(page)).toContainText('Desactiva la rotación automática');
    expect(await page.evaluate(() => window.fullscreenTrace)).toEqual(trace);
    await page.getByRole('button', { name: 'DETENER', exact: true }).click();
    expect(await codes(page)).toEqual([0]);
  });
}

async function calibratedSensors(page) {
  await page.addInitScript(() => {
    window.screenType = 'portrait-primary';
    window.absoluteReference = false;
    window.beta = 90;
    window.feed = true;
    window.permissionCalls = 0;
    Object.defineProperty(screen.orientation, 'type', { get: () => window.screenType });
    Object.defineProperty(DeviceOrientationEvent, 'requestPermission', { value: async () => {
      window.permissionCalls++;
      return 'granted';
    } });
    addEventListener('deviceorientation', event => {
      if (event.isTrusted) event.stopImmediatePropagation();
    }, true);
    setInterval(() => {
      if (window.feed) dispatchEvent(new DeviceOrientationEvent('deviceorientation',
        { alpha: 5, beta: window.beta, gamma: 0, absolute: window.absoluteReference }));
    }, 50);
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Activar sensores' }).click();
  await page.getByRole('button', { name: 'Calibrar' }).click();
  await expect(gesture(page)).toHaveText('Neutral');
}

async function rotate(page, type) {
  await page.evaluate(type => {
    window.screenType = type;
    screen.orientation.dispatchEvent(new Event('change'));
  }, type);
}

test('horizontal pausa y volver a la misma vertical conserva el neutral con rearme manual', async ({ page }) => {
  await calibratedSensors(page);
  const neutral = await page.locator('#neutral-value').textContent();
  await page.keyboard.down('h');
  await page.evaluate(() => { window.beta = 70; });
  await expect(page.locator('#command')).toHaveText('AVANZAR · Local');
  await rotate(page, 'landscape-primary');
  await expect(status(page)).toHaveText('En pausa');
  expect(await codes(page)).toEqual([1, 0]);
  await expect(page.locator('#enable')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#neutral-value')).toHaveText(neutral);
  await page.evaluate(() => { window.feed = false; });
  await rotate(page, 'portrait-primary');
  await expect(status(page)).toHaveText('En espera');
  await page.evaluate(() => {
    const old = new DeviceOrientationEvent('deviceorientation', { alpha: 5, beta: 90, gamma: 0 });
    Object.defineProperty(old, 'timeStamp', { value: performance.now() - 300 });
    dispatchEvent(old);
  });
  await expect(status(page)).toHaveText('En espera');
  await page.evaluate(() => { window.feed = true; });
  await expect(status(page)).toHaveText('Activos');
  await expect(gesture(page)).toHaveText('Vuelve a neutral');
  await page.keyboard.up('h');
  await page.keyboard.down('h');
  await expect(page.locator('#enable')).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => { window.beta = 90; });
  await expect(hint(page)).toContainText('Neutral recuperado');
  expect(await codes(page)).toEqual([1, 0]);
  expect(await page.evaluate(() => window.permissionCalls)).toBe(1);
  await expect(page.locator('#neutral-value')).toHaveText(neutral);
  await page.keyboard.up('h');
  await page.keyboard.down('h');
  await page.evaluate(() => { window.beta = 70; });
  await expect(page.locator('#command')).toHaveText('AVANZAR · Local');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([1, 0, 1, 0]);
});

test('un cambio de marco de los sensores hace necesaria otra calibración', async ({ page }) => {
  await calibratedSensors(page);
  await rotate(page, 'landscape-primary');
  await expect(status(page)).toHaveText('En pausa');
  await page.evaluate(() => { window.absoluteReference = true; });
  await rotate(page, 'portrait-primary');
  await expect(hint(page)).toContainText('Calibra de nuevo en vertical');
  await expect(page.locator('#neutral-value')).toHaveText('Sin calibrar');
  await expect(page.getByRole('button', { name: 'Calibrar' })).toBeEnabled();
  expect(await page.evaluate(() => window.permissionCalls)).toBe(1);
  expect(await codes(page)).toEqual([]);
});
