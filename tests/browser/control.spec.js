import { expect, test } from '@playwright/test';

const commands = page => page.locator('#console-log li[data-code]');
const codes = page => commands(page).evaluateAll(entries => entries.map(entry => Number(entry.dataset.code)));

async function setValues(page, values) {
  await page.evaluate(values => {
    for (const [axis, value] of Object.entries(values)) document.querySelector('#sim-' + axis).value = value;
  }, values);
}

async function simulator(page) {
  await page.goto('./');
  await page.getByText('Simulador de escritorio', { exact: true }).click();
  await page.getByRole('button', { name: 'Activar simulación' }).click();
  await page.getByRole('button', { name: 'Calibrar' }).click();
  await expect(page.locator('#gesture')).toHaveText('DETENER');
}

test('escritorio renderiza recursos locales y muestra estados iniciales', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', entry => { if (entry.type() === 'error') errors.push(entry.text()); });
  await page.setViewportSize({ width: 1440, height: 1020 });
  const response = await page.goto('./');
  expect(response.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'IoT Sensor Control' })).toBeVisible();
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await expect(page.locator('#rds-status')).toHaveText('Sin verificar');
  await expect(page.locator('#wss-status')).toHaveText('Sin conexión');
  await expect(page.locator('#http-status')).toHaveText('Sin solicitud');
  await expect(page.locator('#angle-beta')).toHaveText('—');
  expect(await page.evaluate(() => Array.from(document.styleSheets, sheet => sheet.cssRules.length).every(Boolean))).toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('escritorio.png'), fullPage: true });
});

test('móvil de 320 y 390 px, controles visibles y sin desbordamiento', async ({ browser, baseURL }, testInfo) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 320, height: 800 }, hasTouch: true, isMobile: true });
  try {
    await page.goto('./');
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const target = await page.getByRole('button', { name: 'DETENER', exact: true }).boundingBox();
      expect(target.width).toBeGreaterThanOrEqual(44);
      expect(target.height).toBeGreaterThanOrEqual(44);
      expect(target.y + target.height).toBeLessThanOrEqual(844);
    }
    await page.screenshot({ path: testInfo.outputPath('movil.png'), fullPage: true });
  } finally {
    await page.close();
  }
});

test('diagonal después de calibrar, sin ráfagas y con parada al soltar H', async ({ page }, testInfo) => {
  await simulator(page);
  await setValues(page, { beta: 30, gamma: 23 });
  await expect(page.locator('#gesture')).toHaveText('Avanzar a la derecha');
  await expect(commands(page)).toHaveCount(0);
  await setValues(page, { beta: 0, gamma: 0 });
  await expect(page.locator('#gesture')).toHaveText('DETENER');
  await page.keyboard.down('h');
  await expect(page.locator('#enable')).toHaveAttribute('aria-pressed', 'true');
  await setValues(page, { beta: 30, gamma: 23, z: 8.5 });
  await expect(page.locator('#command')).toHaveText('AVANZAR_DERECHA · Local');
  await expect(page.locator('#accel-z')).toHaveText('8.50');
  await expect(page.locator('[data-direction="9"]')).toHaveAttribute('data-active', 'true');
  await page.waitForTimeout(550);
  expect(await codes(page)).toEqual([9]);
  await page.screenshot({ path: testInfo.outputPath('diagonal.png'), fullPage: true });
  await page.keyboard.up('h');
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  expect(await codes(page)).toEqual([9, 0]);
});

test('foco visible, habilitación con Space y RETROCEDER desde teclado', async ({ page }) => {
  await simulator(page);
  await page.reload();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Ir al control' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Ir al control' })).toHaveCSS('outline-style', 'solid');
  await simulator(page);
  const hold = page.getByRole('button', { name: 'Mantener habilitación' });
  await hold.focus();
  await page.keyboard.down('Space');
  await expect(hold).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.up('Space');
  await expect(hold).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.down('h');
  await page.getByRole('button', { name: 'Retroceder', exact: true }).focus();
  await page.keyboard.down('Enter');
  await expect(page.locator('#command')).toHaveText('RETROCEDER · Local');
  await page.keyboard.press('Escape');
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await page.keyboard.up('Enter');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([2, 0]);
});

test('puntero sostenido y liberación fuera del botón provocan STOP', async ({ page }) => {
  await simulator(page);
  const box = await page.locator('#enable').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.locator('#state-badge')).toHaveText('Armado');
  await setValues(page, { gamma: -28 });
  await expect(page.locator('#command')).toHaveText('IZQUIERDA · Local');
  await page.mouse.move(3, 3);
  await page.mouse.up();
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  expect(await codes(page)).toEqual([4, 0]);
});

test('rotación y sacudida simulada disparan funciones discretas y parada prioritaria', async ({ page }) => {
  await simulator(page);
  await page.locator('details.help').first().evaluate(panel => { panel.open = true; });
  await page.getByLabel('Modalidad del claxon').selectOption('standard');
  await page.keyboard.down('h');
  await setValues(page, { gamma: -90 });
  await expect(page.locator('#command')).toHaveText('LUCES · Local');
  await page.waitForTimeout(500);
  expect(await codes(page)).toEqual([16]);
  await setValues(page, { gamma: 0 });
  await expect(page.locator('#gesture')).toHaveText('DETENER');
  await expect(page.locator('#motion-note')).toHaveAttribute('data-shake-state', 'ready');
  await page.getByRole('button', { name: 'Simular claxon ↓' }).click();
  await expect(page.locator('#command')).toHaveText('CLAXON · Local');
  await expect(page.locator('#motion-note')).toHaveAttribute('data-shake-state', 'ready');
  await page.getByRole('button', { name: 'Probar sacudida ↑ sin acción' }).click();
  await expect(page.locator('#motion-note')).toHaveAttribute('data-shake-state', 'cooldown');
  await expect(page.locator('#state-badge')).toHaveText('Armado');
  await page.keyboard.press('Escape');
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([16, 0, 128, 0]);
});

test('conflicto, giro de pantalla y página oculta desarman sin rearme automático', async ({ page }) => {
  await simulator(page);
  await page.keyboard.down('h');
  await setValues(page, { beta: 28 });
  await expect(page.locator('#command')).toHaveText('AVANZAR · Local');
  await page.getByRole('button', { name: 'Derecha', exact: true }).focus();
  await page.keyboard.down('Enter');
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await expect(page.locator('#console-log li[data-code="0"]')).toContainText('Conflicto entre entradas.');
  await page.keyboard.up('Enter');
  await setValues(page, { beta: 0 });
  await expect(page.locator('#gesture')).toHaveText('DETENER');
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await page.keyboard.up('h');
  await page.keyboard.down('h');
  await page.evaluate(() => screen.orientation.dispatchEvent(new Event('change')));
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await page.keyboard.up('h');
  await page.keyboard.down('h');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([1, 0]);
});

test('eventos de dispositivo sintéticos, lectura cruda y caducidad detienen un movimiento', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(screen.orientation, 'type', { value: 'portrait-primary' });
    window.sample = { alpha: 0, beta: 0, gamma: 0 };
    for (const name of ['deviceorientation', 'devicemotion']) {
      window.addEventListener(name, event => {
        if (event.isTrusted) event.stopImmediatePropagation();
      }, true);
    }
  });
  await page.goto('./');
  await page.locator('details.help').first().evaluate(panel => { panel.open = true; });
  await page.getByLabel('Modalidad del claxon').selectOption('standard');
  await page.getByRole('button', { name: 'Activar sensores' }).click();
  await page.evaluate(() => {
    window.orientationTimer = setInterval(() => {
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', window.sample));
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', {
        accelerationIncludingGravity: { x: 1, y: 2, z: 9.81 },
      }));
    }, 55);
  });
  await expect(page.locator('#accel-z')).toHaveText('9.81');
  await expect(page.locator('#motion-note')).toContainText('con gravedad');
  await page.getByRole('button', { name: 'Calibrar' }).click();
  await expect(page.locator('#gesture')).toHaveText('DETENER');
  await page.keyboard.down('h');
  await page.evaluate(() => { window.sample.beta = 30; });
  await expect(page.locator('#command')).toHaveText('RETROCEDER · Local');
  await page.evaluate(() => clearInterval(window.orientationTimer));
  await expect(page.locator('#state-badge')).toHaveText('Error');
  expect(await codes(page)).toEqual([2, 0]);
  await page.keyboard.up('h');
});

test('dos toques sostienen habilitación y una diagonal táctil', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await simulator(page);
    await page.locator('#direction-pad').scrollIntoViewIfNeeded();
    const touch = async (selector, id) => {
      const box = await page.locator(selector).boundingBox();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2, id };
    };
    const hold = await touch('#enable', 1);
    const diagonal = await touch('[data-direction="9"]', 2);
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [hold] });
    await expect(page.locator('#state-badge')).toHaveText('Armado');
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [hold, diagonal] });
    await expect(page.locator('#command')).toHaveText('AVANZAR_DERECHA · Local');
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('#state-badge')).toHaveText('Desarmado');
    expect(await codes(page)).toEqual([9, 0]);
  } finally {
    await page.close();
  }
});

test('simulación completa con DEMO 64 no usa red y CSP impide Fetch y WebSocket', async ({ page, baseURL }) => {
  const external = [];
  const sockets = [];
  const localOrigin = new URL(baseURL).origin;
  await page.route('**/*', route => {
    const url = route.request().url();
    if (!url.startsWith(localOrigin + '/') || route.request().method() !== 'GET') {
      external.push(url);
      return route.abort();
    }
    return route.continue();
  });
  page.on('websocket', socket => sockets.push(socket.url()));
  await simulator(page);
  await page.keyboard.down('h');
  await page.getByRole('button', { name: 'Demo original Local' }).click();
  await expect(page.locator('#command')).toHaveText('DEMO_ORIGINAL · Local');
  await page.keyboard.up('h');
  await expect(page.locator('#http-status')).toHaveText('Sin solicitud');
  const blocked = await page.evaluate(async () => {
    const observed = [];
    document.addEventListener('securitypolicyviolation', event => observed.push(event.effectiveDirective));
    const fetchResult = await fetch('./csp-probe', { method: 'POST' }).then(() => false, () => true);
    const wsResult = await new Promise(resolve => {
      const connection = new WebSocket('ws://' + location.host + '/csp-probe');
      connection.onerror = () => resolve(true);
      connection.onopen = () => { connection.close(); resolve(false); };
    });
    await new Promise(resolve => setTimeout(resolve, 50));
    return { fetchResult, wsResult, observed };
  });
  expect(blocked).toEqual({ fetchResult: true, wsResult: true, observed: ['connect-src', 'connect-src'] });
  expect(external).toEqual([]);
  expect(sockets).toEqual([]);
});
