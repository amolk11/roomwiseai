import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const EVIDENCE_DIR = path.resolve(process.cwd(), '..', 'evidence', 'v0.1.0');

async function waitForSceneReady(page: import('@playwright/test').Page) {
  await page.waitForSelector('[data-testid="room-viewport"] canvas');
  // Wait for Loading overlay to disappear and WebGL metrics to populate
  await page.waitForFunction(() => {
    const status = document.querySelector('[role="status"]');
    const metrics = (window as unknown as Record<string, { triangles?: number }>).__ROOMWISE_METRICS__;
    return !status && metrics && (metrics.triangles ?? 0) > 5000;
  }, null, { timeout: 30_000 });
  await page.waitForTimeout(900);
}

test.describe('RoomWise AI v0.1.0 Visual Foundation', () => {
  test.beforeAll(() => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  });

  test('renders bedroom studio, exercises controls, and captures visual evidence', async ({ page }) => {
    test.setTimeout(240_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedAssets: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        failedAssets.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Standard 1920x1080 Desktop Load & Default Dollhouse View
    await page.setViewportSize({ width: 1920, height: 1080 });
    const startMs = Date.now();
    await page.goto('/');
    await waitForSceneReady(page);
    const loadTimeMs = Date.now() - startMs;

    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-default-dollhouse.png') });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '11-desktop-1920x1080.png') });

    const initialMetrics = await page.evaluate(() => (window as unknown as Record<string, unknown>).__ROOMWISE_METRICS__);

    // 2. Bedroom Close-up (focus Queen Bed + inspect)
    await page.getByRole('button', { name: /Queen Bed/i }).click();
    await page.waitForTimeout(1400);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-bedroom-closeup.png') });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '06-selected-furniture-inspector.png') });
    await expect(page.getByText('Modern Upholstered Queen Bed')).toBeVisible();

    // Clear selection & Reset View
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await page.waitForTimeout(1000);

    // 3. Top-Down Floor Plan (Orthographic)
    await page.getByRole('button', { name: /Top-Down/i }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '03-top-down-view.png') });

    // 4. Room View Preset (Walls & Ceiling restored)
    await page.getByRole('button', { name: /Room View/i }).click();
    await page.waitForTimeout(1100);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '05-room-view.png') });

    // 5. Alternative Dollhouse Angle + Auto Wall Cutaway Verification
    await page.getByRole('button', { name: /Dollhouse/i }).click();
    await page.waitForTimeout(1000);
    const canvas = page.locator('[data-testid="room-viewport"] canvas');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      // Orbit across viewport in paced strokes so OrbitControls rotates ~150 degrees onto North-West side
      for (let i = 0; i < 3; i++) {
        await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
        await page.mouse.down();
        for (const frac of [0.4, 0.6, 0.8]) {
          await page.mouse.move(box.x + box.width * frac, box.y + box.height * 0.5);
          await page.waitForTimeout(220);
        }
        await page.mouse.up();
        await page.waitForTimeout(400);
      }
      await page.waitForTimeout(800);
    }
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '04-alternative-angle-cutaway.png') });

    // Fit Room returns to framed view
    await page.getByRole('button', { name: /Fit Room/i }).click();
    await page.waitForTimeout(900);

    // 6. Presentation Mode
    await page.getByRole('button', { name: 'Present', exact: true }).click();
    await page.waitForTimeout(600);
    await expect(page.getByRole('button', { name: /Exit Presentation/i })).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '07-presentation-mode.png') });
    await page.getByRole('button', { name: /Exit Presentation/i }).click();
    await page.waitForTimeout(500);

    // 7. Quality Profiles: Performance & High Quality
    const qualitySelect = page.getByLabel('Graphics Quality Profile');
    await qualitySelect.selectOption('performance');
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '08-performance-profile.png') });

    await qualitySelect.selectOption('high');
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '09-high-quality-profile.png') });

    await qualitySelect.selectOption('balanced');
    await page.waitForTimeout(500);

    // 8. WebXR Capability Check Popover & Sidebar Collapse
    await page.getByTitle(/WebXR browser capability smoke check/i).click();
    await expect(page.getByRole('dialog', { name: /WebXR Capability Status/i })).toBeVisible();
    await page.getByLabel('Close WebXR status').click();

    await page.getByLabel('Collapse room inventory panel').click();
    await expect(page.getByLabel('Expand room inventory panel')).toBeVisible();
    await page.getByLabel('Expand room inventory panel').click();

    // 9. Responsive 1280x720
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '10-responsive-1280x720.png') });

    // 10. QHD 2560x1440
    await page.setViewportSize({ width: 2560, height: 1440 });
    await page.getByRole('button', { name: /Fit Room/i }).click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '12-qhd-2560x1440.png') });

    const finalMetrics = await page.evaluate(() => (window as unknown as Record<string, unknown>).__ROOMWISE_METRICS__);
    console.log('Load time (ms):', loadTimeMs);
    console.log('Initial metrics:', JSON.stringify(initialMetrics));
    console.log('Final metrics:', JSON.stringify(finalMetrics));

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(failedAssets).toEqual([]);
  });

  test('surfaces asset loading failure cleanly via error alert', async ({ page }) => {
    await page.route('**/assets/models/queen_bed.glb', (route) => route.abort('failed'));
    await page.goto('/');
    await expect(
      page.getByText(/Failed to load 3D asset|Unable to Render 3D/i).first(),
    ).toBeVisible({ timeout: 15_000 });
  });
});
