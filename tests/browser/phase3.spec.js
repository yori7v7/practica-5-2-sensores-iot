import { expect, test } from '@playwright/test';

const gesture = page => page.locator('#gesture');
const command = page => page.locator('#command');
const hint = page => page.locator('#sensor-hint');
const detector = page => page.locator('#motion-note');
const codes = page => page.locator('#console-log li[data-code]')
  .evaluateAll(entries => entries.map(entry => Number(entry.dataset.code)));

async function enableSimulation(page) {
  if (await page.locator('#simulator').getAttribute('open') === null) {
    await page.locator('#sim-title').click();
  }
  await page.getByRole('button', { name: 'Activar simulación' }).click();
  await page.getByRole('button', { name: 'Calibrar' }).click();
  await expect(gesture(page)).toHaveText('DETENER');
}

async function prepareDesktop(page, mode) {
  await page.addInitScript(mode => {
    Object.defineProperty(screen.orientation, 'type', { value: 'portrait-primary', configurable: true });
    for (const name of ['deviceorientation', 'devicemotion']) {
      addEventListener(name, event => { if (event.isTrusted) event.stopImmediatePropagation(); }, true);
    }
    if (mode === 'missing') Object.defineProperty(window, 'DeviceOrientationEvent', { value: undefined });
    else if (mode === 'denied') DeviceOrientationEvent.requestPermission = () => Promise.resolve('denied');
    else if (mode === 'error') DeviceOrientationEvent.requestPermission = () => { throw new Error('Permiso interrumpido'); };
    else if (mode === 'pending') {
      DeviceOrientationEvent.requestPermission = () => new Promise(resolve => { window.resolveOrientation = resolve; });
    } else if (mode === 'pending-motion') {
      DeviceMotionEvent.requestPermission = () => new Promise(() => {});
    } else if (mode === 'listener-error') {
      const register = window.addEventListener;
      window.addEventListener = function (type, ...args) {
        if (type === 'deviceorientation') throw new Error('No se pudo instalar el listener');
        return register.call(this, type, ...args);
      };
    }
  }, mode);
  await page.goto('./');
}

async function dragForward(page) {
  const slider = page.locator('#sim-beta');
  await slider.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await slider.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.82, y + height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(slider).toBeFocused();
  expect(Number(await slider.inputValue())).toBeGreaterThan(25);
}

test('H sostenida y repetida permite arrastrar el deslizador con el ratón y detener al soltar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('./');
  await enableSimulation(page);
  await page.evaluate(() => {
    window.events = [];
    for (const type of ['keydown', 'pointerdown', 'input', 'gotpointercapture', 'keyup']) {
      document.addEventListener(type, event => {
        window.events.push([type, event.target.id, event.code, event.repeat, event.defaultPrevented]);
      });
    }
  });
  const slider = page.locator('#sim-beta');
  await slider.scrollIntoViewIfNeeded();
  await page.keyboard.down('h');
  await expect(page.locator('#enable')).toHaveAttribute('aria-pressed', 'true');
  const { x, y, width, height } = await slider.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.keyboard.down('h');
  await page.mouse.move(x + width * 0.82, y + height / 2, { steps: 16 });
  await expect(slider).toBeFocused();
  expect(Number(await slider.inputValue())).toBeGreaterThan(25);
  await expect(command(page)).toHaveText('AVANZAR · Local');
  expect(await codes(page)).toEqual([1]);
  await page.keyboard.up('h');
  await expect(command(page)).toHaveText('DETENER · Local');
  await page.mouse.up();
  const observed = await page.evaluate(() => window.events);
  expect(observed).toContainEqual(['keydown', 'sim-beta', 'KeyH', true, true]);
  expect(observed.some(event => event[0] === 'input' && event[1] === 'sim-beta')).toBe(true);
  expect(await codes(page)).toEqual([1, 0]);
});

test('Chrome de escritorio sin muestras expira y conserva STOP, ayuda y simulador', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await prepareDesktop(page, 'no-events');
  await page.getByRole('button', { name: 'Activar sensores' }).click();
  await expect(page.getByRole('button', { name: 'Cancelar activación' })).toBeEnabled();
  await page.getByRole('button', { name: 'DETENER', exact: true }).click();
  await expect(command(page)).toHaveText('DETENER · Local');
  await page.getByText('Cómo usar el control').click();
  await expect(page.getByText('Sostén el teléfono en una postura cómoda', { exact: false })).toBeVisible();
  await expect(hint(page)).toContainText('No se recibieron muestras válidas');
  await expect(page.getByRole('button', { name: 'Activar sensores' })).toBeEnabled();
  await enableSimulation(page);
  await expect(page.locator('#sensor-status')).toHaveText('Simulados');
  expect(errors).toEqual([]);
});

test('puede cancelar y obvia un permiso tardío, manteniendo una sola fuente', async ({ page }) => {
  await prepareDesktop(page, 'pending');
  await page.getByRole('button', { name: 'Activar sensores' }).click();
  await expect(page.locator('#sensor-status')).toHaveText('Permiso');
  await page.getByRole('button', { name: 'Cancelar activación' }).click();
  await expect(hint(page)).toContainText('Activación cancelada');
  await enableSimulation(page);
  await page.evaluate(() => {
    window.resolveOrientation('granted');
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 70, beta: 30, gamma: -20 }));
  });
  await expect(page.locator('#sensor-status')).toHaveText('Simulados');
  await expect(page.locator('#angle-alpha')).toHaveText('0.0');
  await expect(gesture(page)).toHaveText('DETENER');
});

test('permiso de Motion pendiente permite orientación y cambiar directamente al simulador', async ({ page }) => {
  await prepareDesktop(page, 'pending-motion');
  await page.getByRole('button', { name: 'Activar sensores' }).click();
  await page.evaluate(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',
    { alpha: 24, beta: 10, gamma: 3 })));
  await expect(page.locator('#sensor-status')).toHaveText('Activos');
  await expect(page.locator('#angle-alpha')).toHaveText('24.0');
  await enableSimulation(page);
  await expect(page.locator('#sim-fields')).toBeEnabled();
  await page.evaluate(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',
    { alpha: 77, beta: 42, gamma: 39 })));
  await expect(page.locator('#angle-alpha')).toHaveText('0.0');
});

for (const [mode, detail] of [
  ['missing', 'no ofrece sensores de orientación'], ['denied', 'Permiso de orientación denegado'],
  ['error', 'Permiso de orientación denegado'], ['listener-error', 'No se pudieron iniciar los sensores'],
]) {
  test(`recupera el simulador tras fallo de activación ${mode}`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await prepareDesktop(page, mode);
    await page.getByRole('button', { name: 'Activar sensores' }).click();
    await expect(hint(page)).toContainText(detail);
    await page.getByRole('button', { name: 'DETENER', exact: true }).click();
    await expect(command(page)).toHaveText('DETENER · Local');
    await enableSimulation(page);
    expect(errors).toEqual([]);
  });
}

test('lecturas nulas no reinician el timeout y los ciclos retiran sus listeners', async ({ page }) => {
  await prepareDesktop(page, 'no-events');
  await page.evaluate(() => {
    const add = window.addEventListener;
    const remove = window.removeEventListener;
    window.registered = new Map();
    window.addEventListener = (type, callback, ...options) => {
      if (['deviceorientation', 'devicemotion'].includes(type)) {
        const listeners = window.registered.get(type) ?? new Set();
        listeners.add(callback);
        window.registered.set(type, listeners);
      }
      return add.call(window, type, callback, ...options);
    };
    window.removeEventListener = (type, callback, ...options) => {
      window.registered.get(type)?.delete(callback);
      return remove.call(window, type, callback, ...options);
    };
  });
  const counts = () => page.evaluate(() => Array.from(window.registered.values(), listeners => listeners.size));
  for (let cycle = 0; cycle < 2; cycle++) {
    await page.getByRole('button', { name: 'Activar sensores' }).click();
    await expect.poll(counts).toEqual([1, 1]);
    await page.evaluate(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation')));
    await expect(hint(page)).toContainText('aún no entrega orientación válida');
    await page.getByRole('button', { name: 'Cancelar activación' }).click();
    expect(await counts()).toEqual([0, 0]);
  }
  await page.getByRole('button', { name: 'Activar sensores' }).click();
  await page.evaluate(() => {
    window.nullTimer = setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation')), 50);
  });
  await expect(hint(page)).toContainText('No se recibieron muestras válidas');
  expect(await counts()).toEqual([0, 0]);
  await page.evaluate(() => clearInterval(window.nullTimer));
  await enableSimulation(page);
});

test('perfil sintético suspende el movimiento y exige neutral antes de admitir otro', async ({ page }) => {
  await page.goto('./');
  await page.locator('details.help').first().evaluate(panel => { panel.open = true; });
  await page.getByLabel('Modalidad del claxon').selectOption('standard');
  await enableSimulation(page);
  await page.keyboard.down('h');
  const tilt = value => page.locator('#sim-beta').evaluate((element, value) => { element.value = value; }, value);
  await tilt(30);
  await expect(command(page)).toHaveText('AVANZAR · Local');
  await expect(detector(page)).toHaveAttribute('data-shake-state', 'ready');
  await page.getByRole('button', { name: 'Simular claxon ↓' }).click();
  await expect(command(page)).toHaveText('CLAXON · Local');
  await expect(gesture(page)).toHaveText('Vuelve a neutral');
  await expect(detector(page)).toHaveAttribute('data-shake-state', 'ready');
  expect(await codes(page)).toEqual([1, 0, 128, 0]);
  await tilt(-30);
  await expect(gesture(page)).toHaveText('Vuelve a neutral');
  await page.getByRole('button', { name: 'Derecha', exact: true }).focus();
  await page.keyboard.down('Enter');
  await expect(hint(page)).toContainText('Vuelve a neutral antes de usar otro control.');
  await tilt(0);
  await expect(gesture(page)).toHaveText('DETENER');
  await page.keyboard.up('Enter');
  await tilt(-30);
  await expect(command(page)).toHaveText('RETROCEDER · Local');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([1, 0, 128, 0, 2, 0]);
});

test('eventos sintéticos con gravedad y teléfono vertical confirman un claxon descendente tras el frenado', async ({ page }) => {
  await prepareDesktop(page, 'no-events');
  await page.locator('details.help').first().evaluate(panel => { panel.open = true; });
  await page.getByLabel('Modalidad del claxon').selectOption('standard');
  await page.getByRole('button', { name: 'Activar sensores' }).click();
  await page.evaluate(() => {
    window.emitPose = () => {
      const elapsed = window.shakeAt === undefined ? -1 : performance.now() - window.shakeAt;
      const alongY = elapsed < 0 ? 0 : elapsed < 95 ? -7 : elapsed < 145 ? 0 : elapsed < 260 ? 7 : 0;
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 47, beta: 90, gamma: 0 }));
      dispatchEvent(new DeviceMotionEvent('devicemotion', {
        accelerationIncludingGravity: { x: 0, y: 9.81 + alongY, z: 0 },
      }));
    };
    setInterval(window.emitPose, 30);
  });
  await page.getByRole('button', { name: 'Calibrar' }).click();
  await expect(gesture(page)).toHaveText('DETENER');
  await expect(detector(page)).toContainText('Acel. con gravedad');
  await expect(detector(page)).toHaveAttribute('data-shake-state', 'ready');
  await page.keyboard.down('h');
  await page.evaluate(() => { window.shakeAt = performance.now(); });
  await expect(gesture(page)).toHaveText('Reconociendo sacudida');
  expect(await codes(page)).toEqual([]);
  await expect(command(page)).toHaveText('CLAXON · Local');
  expect(await codes(page)).toEqual([128]);
  await expect(command(page)).toHaveText('DETENER · Local');
  await expect(page.locator('#state-badge')).toHaveText('Armado');
  await expect(gesture(page)).toHaveText('DETENER');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([128, 0]);
});

test('Chrome horizontal mantiene STOP y el simulador tras rechazar sensores físicos', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./');
  expect(await page.evaluate(() => screen.orientation.type)).toMatch(/^landscape/);

  const sensors = page.getByRole('button', { name: 'Activar sensores' });
  await sensors.click();
  await expect(hint(page)).toContainText('En horizontal puedes usar el simulador');
  await expect(page.getByRole('button', { name: 'Activar simulación' })).toBeVisible();
  await page.getByRole('button', { name: 'DETENER', exact: true }).click();
  expect(await codes(page)).toEqual([0]);

  await enableSimulation(page);
  await page.keyboard.down('h');
  await dragForward(page);
  await expect(command(page)).toHaveText('AVANZAR · Local');
  await sensors.click();
  await expect(page.locator('#sim-fields')).toBeEnabled();
  await expect(page.locator('#enable')).toHaveAttribute('aria-pressed', 'true');
  expect(await codes(page)).toEqual([0, 1]);
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([0, 1, 0]);

  await page.getByRole('button', { name: 'Centrar valores' }).click();
  await expect(gesture(page)).toHaveText('DETENER');
  await page.keyboard.down('h');
  await dragForward(page);
  await expect(command(page)).toHaveText('AVANZAR · Local');
  await page.keyboard.press('Escape');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([0, 1, 0, 1, 0]);
  expect(errors).toEqual([]);
});

for (const [mode, detail] of [
  ['denied', 'Permiso de orientación denegado'],
  ['no-events', 'No se recibieron muestras válidas'],
]) {
  test(`un intento físico fallido (${mode}) restaura el simulador sin rearmar`, async ({ page }) => {
    await prepareDesktop(page, mode);
    await enableSimulation(page);
    await page.keyboard.down('h');
    await dragForward(page);
    await expect(command(page)).toHaveText('AVANZAR · Local');
    await page.getByRole('button', { name: 'Activar sensores' }).click();
    await expect(hint(page)).toContainText(detail);
    await expect(page.locator('#sensor-status')).toHaveText('Simulados');
    await expect(page.locator('#sim-fields')).toBeEnabled();
    await expect(page.locator('#enable')).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.up('h');
    expect(await codes(page)).toEqual([1, 0]);

    await page.getByRole('button', { name: 'Centrar valores' }).click();
    await page.getByRole('button', { name: 'Calibrar' }).click();
    await expect(gesture(page)).toHaveText('DETENER');
    await page.keyboard.down('h');
    await dragForward(page);
    await expect(command(page)).toHaveText('AVANZAR · Local');
    await page.keyboard.up('h');
    expect(await codes(page)).toEqual([1, 0, 1, 0]);
  });
}

for (const cause of ['giro de pantalla', 'lectura inválida']) {
  test(`${cause} detiene el control físico y permite operar el simulador`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepareDesktop(page, 'no-events');
    await page.getByRole('button', { name: 'Activar sensores' }).click();
    await page.evaluate(() => {
      window.testBeta = 0;
      setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation',
        { alpha: 0, beta: window.testBeta, gamma: 0 })), 50);
    });
    await page.getByRole('button', { name: 'Calibrar' }).click();
    await expect(gesture(page)).toHaveText('DETENER');
    await page.keyboard.down('h');
    await page.evaluate(() => { window.testBeta = -30; });
    await expect(command(page)).toHaveText('AVANZAR · Local');

    if (cause === 'giro de pantalla') {
      await page.evaluate(() => {
        Object.defineProperty(screen.orientation, 'type', { value: 'landscape-primary' });
        screen.orientation.dispatchEvent(new Event('change'));
      });
      await expect(page.locator('#sensor-status')).toHaveText('En pausa');
    } else {
      await page.evaluate(() => { window.testBeta = null; });
      await expect(page.locator('#state-badge')).toHaveText('Error');
    }
    await expect(page.locator('#enable')).toHaveAttribute('aria-pressed', 'false');
    await expect(command(page)).toHaveText('DETENER · Local');
    await page.keyboard.up('h');

    await enableSimulation(page);
    await page.keyboard.down('h');
    await dragForward(page);
    await expect(command(page)).toHaveText('AVANZAR · Local');
    await page.keyboard.up('h');
    expect(await codes(page)).toEqual([1, 0, 1, 0]);
  });
}
