import { expect, test } from '@playwright/test';

const command = page => page.locator('#command');
const gesture = page => page.locator('#gesture');
const codes = page => page.locator('#console-log li[data-code]')
  .evaluateAll(rows => rows.map(row => Number(row.dataset.code)));

async function physicalFixture(page, initialBeta = 90) {
  await page.addInitScript(() => {
    Object.defineProperty(screen.orientation, 'type', { value: 'portrait-primary' });
    for (const type of ['deviceorientation', 'devicemotion']) {
      addEventListener(type, event => { if (event.isTrusted) event.stopImmediatePropagation(); }, true);
    }
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Activar sensores' }).click();
  await page.evaluate(beta => {
    window.pose = { alpha: 0, beta, gamma: 0 };
    window.poseTimer = setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation', window.pose)), 50);
  }, initialBeta);
  await page.getByRole('button', { name: 'Calibrar' }).click();
  await expect(gesture(page)).toHaveText('DETENER');
}

const setPose = (page, alpha, beta, gamma) => page.evaluate(pose => { window.pose = pose; }, { alpha, beta, gamma });

test('orientación física sintética cerca de vertical reconoce los sentidos frontal y lateral', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await physicalFixture(page);
  await page.keyboard.down('h');
  for (const [alpha, beta, gamma, name] of [
    [0, 74, 0, 'AVANZAR'], [0, 106, 0, 'RETROCEDER'],
    [270, 74, 90, 'DERECHA'], [90, 74, -90, 'IZQUIERDA'],
  ]) {
    await setPose(page, alpha, beta, gamma);
    await expect(command(page)).toHaveText(name + ' · Local');
    await expect(page.locator('#angle-beta')).toHaveText(beta.toFixed(1));
    await expect(page.locator('#angle-gamma')).toHaveText(gamma.toFixed(1));
    await expect(page.locator('#heading-value')).toHaveText('0°');
    await setPose(page, 0, 90, 0);
    await expect(gesture(page)).toHaveText('DETENER');
  }
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([1, 0, 2, 0, 8, 0, 4, 0]);
});

test('el rumbo sintético sobre la vertical es telemetría y permite inclinar el teléfono', async ({ page }) => {
  await physicalFixture(page);
  await page.keyboard.down('h');
  await setPose(page, 340, 90, 0);
  await setPose(page, 320, 90, 20); // Mismo rumbo mundial con otra representación de Euler.
  await expect(page.locator('#heading-value')).toHaveText('20°');
  await expect(gesture(page)).toHaveText('DETENER');
  expect(await codes(page)).toEqual([]);
  await setPose(page, 0, 90, 0);
  await expect(gesture(page)).toHaveText('DETENER');
  await setPose(page, 20, 73, 0);
  await expect(command(page)).toHaveText('AVANZAR · Local');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([1, 0]);
});

test('diagonal pequeña, teléfono gráfico recto en neutral y ayuda móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await page.locator('#sim-title').click();
  await page.locator('#sim-toggle').click();
  await page.getByRole('button', { name: 'Calibrar' }).click();
  await expect(gesture(page)).toHaveText('DETENER');
  const phone = page.locator('#phone');
  const straight = () => phone.evaluate(element => new DOMMatrix(getComputedStyle(element).transform).isIdentity);
  const values = (beta, gamma) => page.evaluate(([beta, gamma]) => {
    document.querySelector('#sim-beta').value = beta;
    document.querySelector('#sim-gamma').value = gamma;
  }, [beta, gamma]);
  expect(await straight()).toBe(true);
  const centered = await phone.evaluate(element => {
    const center = node => {
      const box = node.getBoundingClientRect();
      return box.left + box.width / 2;
    };
    return Math.abs(center(element) - center(element.closest('.stage'))) < 1;
  });
  expect(centered).toBe(true);
  await page.keyboard.down('h');
  await values(4, 4);
  await expect(gesture(page)).toHaveText('DETENER');
  expect(await straight()).toBe(true);
  await values(8, 8);
  await expect(command(page)).toHaveText('AVANZAR_DERECHA · Local');
  const pitch = await phone.evaluate(element => parseFloat(element.style.getPropertyValue('--pitch')));
  expect(pitch).toBeGreaterThan(0);
  expect(pitch).toBeLessThanOrEqual(4);
  await page.keyboard.press('Escape');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([9, 0]);
  await values(0, 0);
  await expect(gesture(page)).toHaveText('DETENER');
  await expect.poll(straight).toBe(true);
  await page.getByText('Cómo usar el control').click();
  await expect(page.getByText(/Antihorario activa luces/)).toBeVisible();
  await expect(page.getByText(/impúlsalo brevemente de arriba hacia abajo/)).toBeVisible();
});

test('trayectoria sintética de lateral a volante detiene primero y bloquea el regreso hasta neutral', async ({ page }) => {
  await physicalFixture(page);
  await page.keyboard.down('h');
  await setPose(page, 270, 70, 90);
  await expect(command(page)).toHaveText('DERECHA · Local');
  await setPose(page, 270, 35, 90);
  await expect(gesture(page)).toHaveText('Giro de volante en transición.');
  expect(await codes(page)).toEqual([8, 0]);
  await setPose(page, 270, 1, 90);
  await expect(command(page)).toHaveText('VELOCIDAD · Local');
  await page.waitForTimeout(350);
  expect(await codes(page)).toEqual([8, 0, 32]);
  await setPose(page, 270, 60, 90);
  await expect(gesture(page)).toHaveText('Giro de volante en transición.');
  await page.waitForTimeout(350);
  expect(await codes(page)).toEqual([8, 0, 32, 0]);
  await setPose(page, 0, 90, 0);
  await expect(gesture(page)).toHaveText('DETENER');

  // Paso rápido por inclinación lateral antes de llegar al volante antihorario.
  await setPose(page, 90, 70, -90);
  await setPose(page, 90, 0, -90);
  await expect(command(page)).toHaveText('LUCES · Local');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([8, 0, 32, 0, 16, 0]);
});

test('sacudida sintética con rumbo incidental y eventos cruzados deja admitir avance y retroceso', async ({ page }) => {
  await physicalFixture(page);
  await page.locator('details.help').first().evaluate(panel => { panel.open = true; });
  await page.getByLabel('Modalidad del claxon').selectOption('standard');
  await page.evaluate(() => {
    clearInterval(window.poseTimer);
    setInterval(() => {
      const now = performance.now();
      const elapsed = window.shakeAt === undefined ? -1 : now - window.shakeAt;
      const acceleration = elapsed < 0 ? 0 : elapsed < 100 ? -7 : elapsed < 155 ? 0 : elapsed < 280 ? 7 : 0;
      const alpha = window.pose.alpha;
      const beta = elapsed > 0 && elapsed < 280 ? 90 + 2 * Math.sin(elapsed / 35) : window.pose.beta;
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha, beta, gamma: 0 }));
      const motion = new DeviceMotionEvent('devicemotion', {
        accelerationIncludingGravity: { x: 0, y: 9.81 + acceleration, z: 0 },
      });
      // El evento de aceleración llega después de una orientación más nueva.
      Object.defineProperty(motion, 'timeStamp', { value: now - 12 });
      dispatchEvent(motion);
    }, 35);
  });
  await expect(page.locator('#motion-note')).toHaveAttribute('data-shake-state', 'ready');
  await page.keyboard.down('h');
  await page.evaluate(() => {
    window.pose.alpha = 332;
    window.shakeAt = performance.now();
  });
  await expect(command(page)).toHaveText('CLAXON · Local');
  expect(await codes(page)).toEqual([128]);
  await expect(gesture(page)).toHaveText('DETENER');
  await expect(page.locator('#heading-value')).toHaveText('28°');
  expect(await codes(page)).toEqual([128, 0]);
  await setPose(page, 0, 90, 0);
  await expect(page.locator('#heading-value')).toHaveText('0°');
  await setPose(page, 0, 71, 0);
  await expect(command(page)).toHaveText('AVANZAR · Local');
  await setPose(page, 0, 90, 0);
  await expect(gesture(page)).toHaveText('DETENER');
  await setPose(page, 0, 109, 0);
  await expect(command(page)).toHaveText('RETROCEDER · Local');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([128, 0, 1, 0, 2, 0]);
});

test('un ascenso sintético con inclinación interrumpe el movimiento, sin claxon ni reanudación fuera de neutral', async ({ page }) => {
  await page.goto('./');
  await page.locator('details.help').first().evaluate(panel => { panel.open = true; });
  await page.getByLabel('Modalidad del claxon').selectOption('standard');
  await page.locator('#sim-title').click();
  await page.locator('#sim-toggle').click();
  await page.locator('#calibrate').click();
  await expect(gesture(page)).toHaveText('DETENER');
  await page.locator('#gesture-debug > summary').click();
  const rotate = beta => page.locator('#sim-beta').evaluate((slider, value) => { slider.value = value; }, beta);
  const detector = page.locator('#motion-note');
  await page.keyboard.down('h');
  await rotate(27);
  await expect(command(page)).toHaveText('AVANZAR · Local');
  await expect(detector).toHaveAttribute('data-shake-state', 'ready');
  await page.getByRole('button', { name: 'Probar sacudida ↑ sin acción' }).click();
  await expect(detector).toHaveAttribute('data-shake-state', 'cooldown');
  await expect(gesture(page)).toHaveText('Vuelve a neutral');
  await expect(command(page)).toHaveText('DETENER · Local');
  expect(await codes(page)).toEqual([1, 0]);
  await expect(page.locator('#gesture-debug-values')).toContainText(/Intervalo de aceleración \d+(\.\d+)? ms/);
  await rotate(0);
  await expect(gesture(page)).toHaveText('DETENER');
  await rotate(-27);
  await expect(command(page)).toHaveText('RETROCEDER · Local');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([1, 0, 2, 0]);
});

test('una señal descendente débil queda en el diagnóstico y solo Muy alta admite el claxon seguido de neutral', async ({ page }) => {
  await physicalFixture(page);
  await page.locator('details.help').first().evaluate(panel => { panel.open = true; });
  await page.getByLabel('Modalidad del claxon').selectOption('standard');
  await page.locator('#gesture-debug > summary').click();
  const sensitivity = page.getByLabel('Modalidad del claxon');
  const detector = page.locator('#motion-note');
  const attempt = page.locator('#shake-last-attempt');
  await expect(sensitivity).toHaveValue('standard');
  await page.evaluate(() => {
    setInterval(() => {
      const elapsed = performance.now() - (window.weakShakeAt ?? -Infinity);
      const vertical = elapsed < 105 ? -1.72 : elapsed < 150 ? 0 : elapsed < 225 ? 0.92 : 0;
      dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x: 0, y: vertical, z: 0 } }));
    }, 25);
  });
  const startWeakShake = () => page.evaluate(() => { window.weakShakeAt = performance.now(); });
  await expect(detector).toHaveAttribute('data-shake-state', 'ready');
  await page.keyboard.down('h');
  await startWeakShake();
  await expect(attempt).toContainText('No alcanzó el umbral de impulso');
  await expect(attempt).toContainText('Vertical mín. -1.72 / máx. 0.92');
  expect(await codes(page)).toEqual([]);

  await sensitivity.selectOption('very-high');
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await expect(detector).toHaveAttribute('data-shake-state', 'ready');
  await page.keyboard.up('h');
  await page.keyboard.down('h');
  await startWeakShake();
  await expect(command(page)).toHaveText('CLAXON · Local');
  await expect(gesture(page)).toHaveText('DETENER');
  await expect(attempt).toContainText('Descenso confirmado. CLAXON.');
  await expect(attempt).toContainText('Vertical mín. -1.72 / máx. 0.92');
  expect(await codes(page)).toEqual([128, 0]);
  await setPose(page, 0, 72, 0);
  await expect(command(page)).toHaveText('AVANZAR · Local');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([128, 0, 1, 0]);
});

test('el selector desarma con un solo STOP y Muy alta conserva las ocho direcciones tras habilitar de nuevo', async ({ page }) => {
  await page.goto('./');
  await page.locator('#sim-title').click();
  await page.locator('#sim-toggle').click();
  await page.locator('#calibrate').click();
  await expect(gesture(page)).toHaveText('DETENER');
  await page.getByText('Cómo usar el control').click();
  const tilt = (beta, gamma) => page.evaluate(([beta, gamma]) => {
    document.querySelector('#sim-beta').value = beta;
    document.querySelector('#sim-gamma').value = gamma;
  }, [beta, gamma]);
  await page.keyboard.down('h');
  await tilt(24, 0);
  await expect(command(page)).toHaveText('AVANZAR · Local');
  await page.getByLabel('Modalidad del claxon').selectOption('very-high');
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await tilt(0, 0);
  await expect(gesture(page)).toHaveText('DETENER');
  expect(await codes(page)).toEqual([1, 0]);
  await page.keyboard.up('h');
  await page.keyboard.down('h');
  for (const [beta, gamma, name] of [
    [24, 0, 'AVANZAR'], [20, 20, 'AVANZAR_DERECHA'], [0, 24, 'DERECHA'], [-20, 20, 'RETROCEDER_DERECHA'],
    [-24, 0, 'RETROCEDER'], [-20, -20, 'RETROCEDER_IZQUIERDA'], [0, -24, 'IZQUIERDA'], [20, -20, 'AVANZAR_IZQUIERDA'],
  ]) {
    await tilt(beta, gamma);
    await expect(command(page)).toHaveText(name + ' · Local');
    await tilt(0, 0);
    await expect(gesture(page)).toHaveText('DETENER');
  }
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([1, 0, 1, 0, 9, 0, 8, 0, 10, 0, 2, 0, 6, 0, 4, 0, 5, 0]);
});

test('Orientación directa detiene primero, reserva la inversión para claxon y exige volver a neutral', async ({ page }) => {
  await page.goto('./');
  await page.locator('#sim-title').click();
  await page.locator('#sim-toggle').click();
  await page.locator('#calibrate').click();
  await expect(gesture(page)).toHaveText('DETENER');
  await page.getByText('Cómo usar el control').click();
  await page.getByLabel('Modalidad del claxon').selectOption('orientation');
  await page.locator('#gesture-debug > summary').click();
  const pose = (gamma, beta) => page.evaluate(([gamma, beta]) => {
    document.querySelector('#sim-gamma').value = gamma;
    document.querySelector('#sim-beta').value = beta;
  }, [gamma, beta]);
  await page.keyboard.down('h');
  await pose(0, 27);
  await expect(command(page)).toHaveText('AVANZAR · Local');
  await pose(180, 0);
  await expect(gesture(page)).toHaveText('Confirmando inversión');
  expect(await codes(page)).toEqual([1, 0]);
  await page.getByRole('button', { name: 'Luces', exact: true }).click();
  expect(await codes(page)).toEqual([1, 0]);
  await expect(command(page)).toHaveText('CLAXON · Local');
  await expect(gesture(page)).toHaveText('CLAXON');
  await pose(180, -27);
  await expect(gesture(page)).toHaveText('Vuelve a neutral');
  await expect(command(page)).toHaveText('DETENER · Local');
  expect(await codes(page)).toEqual([1, 0, 128, 0]);
  await expect(page.locator('[data-shake="up"]')).toBeDisabled();
  await page.waitForTimeout(850);
  expect(await codes(page)).toEqual([1, 0, 128, 0]);
  await pose(0, 0);
  await expect(gesture(page)).toHaveText('DETENER');
  await pose(0, -27);
  await expect(command(page)).toHaveText('RETROCEDER · Local');
  await pose(0, 0);
  await expect(gesture(page)).toHaveText('DETENER');
  await page.getByRole('button', { name: 'Claxon', exact: true }).click();
  await expect(command(page)).toHaveText('CLAXON · Local');
  await expect(command(page)).toHaveText('DETENER · Local');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([1, 0, 128, 0, 2, 0, 128, 0]);
});

test('la orientación directa predeterminada funciona con Motion denegado por ambos lados', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(DeviceMotionEvent, 'requestPermission', { value: async () => 'denied' });
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async () => { throw new Error('Permiso denegado en prueba'); },
    } });
  });
  await physicalFixture(page);
  await page.locator('details.help').first().evaluate(panel => { panel.open = true; });
  await expect(page.getByLabel('Modalidad del claxon')).toHaveValue('orientation');
  await page.keyboard.down('h');
  for (const [alpha, gamma, expected] of [[270,90,[128,0]], [90,-90,[128,0,128,0]]]) {
    await setPose(page, alpha, -76, gamma);
    await expect(gesture(page)).toHaveText('CLAXON');
    await expect(command(page)).toHaveText('DETENER · Local');
    expect(await codes(page)).toEqual(expected);
    await setPose(page, 0, 90, 0);
    await expect(gesture(page)).toHaveText('DETENER');
  }
  await page.keyboard.up('h');
  await page.locator('#gesture-debug > summary').click();
  await page.getByRole('button', { name: 'Copiar resumen del intento' }).click();
  const summary = JSON.parse(await page.getByLabel('Última traza para copiar').inputValue());
  expect(summary.current.profileId).toBe('orientation');
  expect(summary.lastAttempt.result).toContain('CLAXON');
  expect(summary.lastAttempt.orientation.preparationMs).toBe(250);
});

async function synchronizedFixture(page) {
  await physicalFixture(page);
  await page.getByText('Cómo usar el control').click();
  await page.getByLabel('Modalidad del claxon').selectOption('standard');
  await page.locator('#gesture-debug > summary').click();
  await page.evaluate(() => {
    clearInterval(window.poseTimer);
    window.feedOrientation = window.feedMotion = true;
    const emit = (event, at) => {
      Object.defineProperty(event, 'timeStamp', { value: at });
      dispatchEvent(event);
    };
    window.orientationAt = at => emit(new DeviceOrientationEvent('deviceorientation', window.pose), at);
    window.motionAt = (at, y) => emit(new DeviceMotionEvent('devicemotion', { acceleration: { x: 0, y, z: 0 } }), at);
    setInterval(() => {
      const at = performance.now();
      const elapsed = at - (window.synchronizedShakeAt ?? -Infinity);
      const y = elapsed < 70 ? -7 : elapsed < 135 ? 0 : elapsed < 225 ? 5 : 0;
      if (window.feedOrientation) window.orientationAt(at);
      if (window.feedMotion) window.motionAt(at, y);
    }, 17);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async text => { window.synchronizedExport = text; },
    } });
  });
  await expect(page.locator('#motion-note')).toHaveAttribute('data-shake-state', 'ready');
  await page.keyboard.down('h');
}

test('Estándar recupera una ráfaga desordenada y espera neutral sin emitir direcciones accidentales', async ({ page }) => {
  await synchronizedFixture(page);
  const during = await page.evaluate(async () => {
    window.feedOrientation = window.feedMotion = false;
    await new Promise(resolve => setTimeout(resolve, 69));
    const base = performance.now() - 49;
    window.orientationAt(base);
    window.motionAt(base, 0);
    const onset = base + 28;
    window.motionAt(onset + 14, -6);
    window.motionAt(onset, -7); // Llega segundo, pero debe consumir primero.
    const pendingCodes = document.querySelectorAll('#console-log li[data-code]').length;
    window.orientationAt(onset + 18);
    window.synchronizedShakeAt = onset;
    window.pose.beta = 98;
    window.feedOrientation = window.feedMotion = true;
    return pendingCodes;
  });
  expect(during).toBe(0);
  await expect(command(page)).toHaveText('CLAXON · Local');
  await expect(command(page)).toHaveText('DETENER · Local');
  expect(await codes(page)).toEqual([128, 0]);
  await page.getByRole('button', { name: 'Copiar última traza' }).click();
  const trace = await page.evaluate(() => JSON.parse(window.synchronizedExport));
  const interpolated = trace.samples.filter(row => row.synchronization?.state === 'interpolated');
  expect(interpolated.length).toBeGreaterThanOrEqual(2);
  expect(interpolated.slice(0, 2).map(row => row.acceleration.y)).toEqual([-7, -6]);
  await setPose(page, 0, 90, 0);
  await expect(gesture(page)).toHaveText('DETENER');
  await setPose(page, 0, 105, 0);
  await expect(command(page)).toHaveText('RETROCEDER · Local');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([128, 0, 2, 0]);
});

test('la pérdida persistente cancela la sacudida y el resumen copia las últimas muestras y el descarte', async ({ page }) => {
  await synchronizedFixture(page);
  await page.evaluate(() => { window.synchronizedShakeAt = performance.now(); });
  await expect(page.locator('#motion-note')).toHaveAttribute('data-shake-state', 'tracking');
  await page.evaluate(() => { window.feedOrientation = false; });
  await expect(page.locator('#shake-last-attempt')).toContainText('superó 120 ms');
  await page.getByRole('button', { name: 'Copiar resumen del intento' }).click();
  await expect(page.locator('#shake-copy-status')).toHaveText('Resumen copiado.');
  const { lastAttempt: summary } = await page.evaluate(() => JSON.parse(window.synchronizedExport));
  expect(summary.result).toMatch(/superó 120 ms/);
  expect(summary.synchronization.state).toBe('discarded');
  expect(summary.synchronization.ageMs).toBeGreaterThan(120);
  expect(summary.recent.length).toBeLessThanOrEqual(6);
  expect(summary.recent.at(-1).sync.state).toBe('discarded');
  expect(await codes(page)).toEqual([]);
  await page.keyboard.up('h');
});

test('liberar o pulsar DETENER vacía las aceleraciones pendientes antes de aceptar orientación tardía', async ({ page }) => {
  await synchronizedFixture(page);
  const during = await page.evaluate(async () => {
    window.feedOrientation = window.feedMotion = false;
    await new Promise(resolve => setTimeout(resolve, 65));
    const base = performance.now() - 42;
    window.orientationAt(base);
    window.motionAt(base, 0);
    window.motionAt(base + 28, -7);
    const pendingCodes = document.querySelectorAll('#console-log li[data-code]').length;
    dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyH' }));
    document.querySelector('#stop').click();
    window.orientationAt(base + 35);
    window.motionAt(base + 38, 5);
    window.feedOrientation = window.feedMotion = true;
    return pendingCodes;
  });
  expect(during).toBe(0);
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([0]);
});

test('el resumen separa el perfil activo, el intento sin preparar y el historial de otro perfil', async ({ page }) => {
  await page.goto('./');
  await page.locator('#sim-title').click();
  await page.locator('#sim-toggle').click();
  await page.locator('#calibrate').click();
  await expect(gesture(page)).toHaveText('DETENER');
  await page.getByText('Cómo usar el control').click();
  await page.locator('#gesture-debug > summary').click();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async text => { window.summaryExport = text; },
    } });
  });
  const copy = async () => {
    await page.getByRole('button', { name: 'Copiar resumen del intento' }).click();
    return page.evaluate(() => JSON.parse(window.summaryExport));
  };
  const selector = page.getByLabel('Modalidad del claxon');
  const panel = page.locator('#orientation-horn-readiness');
  await selector.selectOption('standard');
  await expect(panel).toBeHidden();
  await expect(page.locator('#motion-note')).toHaveAttribute('data-shake-state', 'ready');
  const y = value => page.locator('#sim-y').evaluate((input, value) => { input.value = value; }, value);
  await y(-2);
  await expect(page.locator('#motion-note')).toHaveAttribute('data-shake-state', 'resting');
  await selector.selectOption('orientation');
  await y(0);
  await expect(panel).toContainText('Orientación directa · Desarmado');
  const before = await copy();
  expect(before.current).toMatchObject({ profile: 'Orientación directa', profileId: 'orientation', selectedProfile: 'orientation', held: false });
  expect(before.activeAttempt).toBeNull();
  expect(before.lastAttempt.profile).toBe('Estándar');
  await page.keyboard.down('h');
  await expect(panel).toContainText('Orientación directa · Habilitado');
  const enabled = await copy();
  expect(enabled.current.blocked).toContain('inversion');
  expect(enabled.current.state).toBe('eligible');
  expect(enabled.activeAttempt).toMatchObject({ profile: 'Orientación directa' });
  await page.keyboard.up('h');
  const ended = await copy();
  expect(ended.current.held).toBe(false);
  expect(ended.lastAttempt).toMatchObject({ profile: 'Orientación directa', result: 'Habilitación liberada.' });
  await selector.selectOption('standard');
  await expect(panel).toBeHidden();
});

test('La orientación directa conserva la calibración inclinada y distingue el rumbo de la inversión', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await physicalFixture(page, 60);
  await page.getByText('Cómo usar el control').click();
  await page.getByLabel('Modalidad del claxon').selectOption('orientation');
  await page.evaluate(() => {
    clearInterval(window.poseTimer);
    window.poseTimer = setInterval(() => {
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', window.pose));
      dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } }));
    }, 25);
  });
  const panel = page.locator('#orientation-horn-readiness');
  await page.keyboard.down('h');
  await setPose(page, 334, 60, 0);
  await expect(panel).toContainText('Pendiente Inversión');
  await expect(panel).toHaveAttribute('data-state', 'eligible');
  expect(await codes(page)).toEqual([]);
  await setPose(page, 180, -60, 0);
  await expect(gesture(page)).toHaveText('Confirmando inversión');
  await expect(panel).toContainText('Confirmando inversión');
  await expect(gesture(page)).toHaveText('CLAXON');
  await expect(panel).toHaveAttribute('data-state', 'return');
  await expect(panel).toContainText('CLAXON');
  await expect(panel).toContainText(/Volante -?180.0°/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(command(page)).toHaveText('DETENER · Local');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([128, 0]);
});

test('La orientación directa distingue el giro continuo en ambos sentidos de una pausa deliberada a 90°', async ({ page }) => {
  await page.goto('./');
  await page.locator('#sim-title').click();
  await page.locator('#sim-toggle').click();
  await page.locator('#calibrate').click();
  await expect(gesture(page)).toHaveText('DETENER');
  await page.getByText('Cómo usar el control').click();
  await page.getByLabel('Modalidad del claxon').selectOption('orientation');
  const angle = value => page.locator('#sim-gamma').evaluate((slider, turn) => { slider.value = turn; }, value);
  await page.keyboard.down('h');
  const expected = [];
  for (const sign of [1, -1]) {
    for (const turn of [65, 77, 83, 89, 95, 101, 117, 140, 170]) {
      await angle(turn * sign);
      await page.waitForTimeout(75);
    }
    await expect(gesture(page)).toHaveText('CLAXON');
    await expect(command(page)).toHaveText('DETENER · Local');
    expected.push(128, 0);
    expect(await codes(page)).toEqual(expected);
    await angle(90 * sign);
    await expect(gesture(page)).toHaveText('Vuelve a neutral');
    await page.waitForTimeout(275);
    expect(await codes(page)).toEqual(expected);
    await angle(0);
    await expect(gesture(page)).toHaveText('DETENER');
  }
  await angle(-90);
  await expect(command(page)).toHaveText('LUCES · Local');
  await angle(0);
  await expect(gesture(page)).toHaveText('DETENER');
  await angle(90);
  await expect(command(page)).toHaveText('VELOCIDAD · Local');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([128, 0, 128, 0, 16, 0, 32, 0]);
});

test('soltar antes de confirmar cancela la inversión y Escape interrumpe un pulso directo', async ({ page }) => {
  await physicalFixture(page);
  await page.keyboard.down('h');
  await setPose(page, 270, -55, 90);
  await expect(gesture(page)).toHaveText('Gira hasta invertir el teléfono');
  expect(await codes(page)).toEqual([]);
  await setPose(page, 270, -75, 90);
  await expect(gesture(page)).toHaveText('Confirmando inversión');
  await page.keyboard.up('h');
  await page.keyboard.down('h');
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  expect(await codes(page)).toEqual([]);
  await page.keyboard.up('h');
  await setPose(page, 0, 90, 0);
  await expect(gesture(page)).toHaveText('DETENER');
  await page.keyboard.down('h');
  await setPose(page, 180, -90, 0);
  await page.waitForFunction(() => document.querySelector('#gesture').textContent === 'CLAXON');
  await page.keyboard.press('Escape');
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([128, 0]);
});

test('una lectura invertida reciente permite confirmar una postura quieta y su caducidad desarma', async ({ page }) => {
  await physicalFixture(page);
  await page.keyboard.down('h');
  await page.evaluate(() => {
    clearInterval(window.poseTimer);
    dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 180, beta: -90, gamma: 0 }));
  });
  await expect(gesture(page)).toHaveText('Confirmando inversión');
  expect(await codes(page)).toEqual([]);
  await expect(gesture(page)).toHaveText('CLAXON');
  await expect(page.locator('#state-badge')).toHaveText('Error');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([128, 0]);
});
