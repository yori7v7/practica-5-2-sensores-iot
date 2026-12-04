import { expect, test } from '@playwright/test';

const command = page => page.locator('#command');
const gesture = page => page.locator('#gesture');
const codes = page => page.locator('#console-log li[data-code]')
  .evaluateAll(rows => rows.map(row => Number(row.dataset.code)));

async function physicalFixture(page) {
  await page.addInitScript(() => {
    Object.defineProperty(screen.orientation, 'type', { value: 'portrait-primary' });
    for (const type of ['deviceorientation', 'devicemotion']) {
      addEventListener(type, event => { if (event.isTrusted) event.stopImmediatePropagation(); }, true);
    }
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Activar sensores' }).click();
  await page.evaluate(() => {
    window.pose = { alpha: 0, beta: 90, gamma: 0 };
    setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation', window.pose)), 50);
  });
  await page.getByRole('button', { name: 'Calibrar' }).click();
  await expect(gesture(page)).toHaveText('Neutral');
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
    await expect(gesture(page)).toHaveText('Neutral');
  }
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([1, 0, 2, 0, 8, 0, 4, 0]);
});

test('giro sintético sobre la vertical es discreto y conserva DETENER ante inclinación simultánea', async ({ page }) => {
  await physicalFixture(page);
  await page.keyboard.down('h');
  await setPose(page, 340, 90, 0);
  await expect(command(page)).toHaveText('VELOCIDAD · Local');
  await setPose(page, 320, 90, 20); // Mismo rumbo mundial con otra representación de Euler.
  await expect(page.locator('#heading-value')).toHaveText('20°');
  await expect(page.locator('#console-log li[data-code]')).toHaveCount(1);
  await setPose(page, 0, 90, 0);
  await expect(gesture(page)).toHaveText('Neutral');
  await setPose(page, 20, 90, 0);
  await expect(command(page)).toHaveText('LUCES · Local');
  await setPose(page, 20, 73, 0);
  await expect(command(page)).toHaveText('DETENER · Local');
  await expect(page.locator('#state-badge')).toHaveText('Desarmado');
  await page.keyboard.up('h');
  expect(await codes(page)).toEqual([32, 0, 16, 0]);
});

test('diagonal pequeña, teléfono gráfico recto en neutral y ayuda móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await page.locator('#sim-title').click();
  await page.locator('#sim-toggle').click();
  await page.getByRole('button', { name: 'Calibrar' }).click();
  await expect(gesture(page)).toHaveText('Neutral');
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
  await expect(gesture(page)).toHaveText('Neutral');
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
  await expect(gesture(page)).toHaveText('Neutral');
  await expect.poll(straight).toBe(true);
  await page.getByText('Cómo usar el control').click();
  await expect(page.getByText(/Gira a la izquierda para luces/)).toBeVisible();
  await expect(page.getByText(/Sacude brevemente de arriba hacia abajo/)).toBeVisible();
});
