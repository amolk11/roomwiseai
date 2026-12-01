import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const EVIDENCE_DIR = path.resolve(process.cwd(), '..', 'evidence', 'v0.2.0');

async function waitForSceneReady(page: Page) {
  await page.waitForSelector('[data-testid="room-viewport"] canvas');
  await page.waitForFunction(
    () => {
      const loadingBanner = document.querySelector('[data-testid="scene-loading"]') ??
        Array.from(document.querySelectorAll('[role="status"]')).find((el) =>
          el.textContent?.includes('Loading 3D studio assets'),
        );
      const metrics = (window as unknown as Record<string, { triangles?: number }>)
        .__ROOMWISE_METRICS__;
      return !loadingBanner && metrics && (metrics.triangles ?? 0) > 5000;
    },
    null,
    { timeout: 35_000 },
  );
  await page.waitForTimeout(900);
}

test.describe('RoomWise AI v0.2.0 Interactive Interior Editor', () => {
  test.beforeAll(() => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  });

  test('exercises full interactive editor workflow and captures verification screenshots', async ({
    page,
  }) => {
    test.setTimeout(360_000);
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

    // 1. Desktop 1920x1080 Load Default Room
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await waitForSceneReady(page);

    const inventoryRows = page.locator(
      'aside[aria-label="Room Inventory and Catalog"] ul[aria-label="Furniture list"] > li',
    );
    await expect(page.getByText('Modern Oak Bedroom')).toBeVisible();
    await expect(inventoryRows).toHaveCount(16);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-default-loaded-room.png') });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '17-desktop-1920x1080.png') });

    // 2. Open Catalog Tab & verify rendered thumbnails load
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.waitForFunction(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      return imgs.length === 13 && imgs.every((img) => img.complete && img.naturalWidth > 0);
    }, null, { timeout: 10_000 });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-catalog-browsing-thumbnails.png') });

    // 3. Search & Filter Catalog
    await page.getByRole('button', { name: 'Seating', exact: true }).click();
    await page.getByLabel('Search furniture catalog').fill('Armchair');
    await expect(page.getByText('Lounge Reading Armchair')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '03-catalog-search-filter.png') });

    // Capture room state right before adding Lounge Reading Armchair
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '04-before-add-furniture.png') });

    // 4. Add Furniture from Catalog
    await page.getByRole('button', { name: /Add to Room/i }).first().click();
    await page.waitForTimeout(900);
    await expect(
      page
        .locator('aside[aria-label="Object and Room Inspector"]')
        .getByRole('heading', { name: /Lounge Reading Armchair/i }),
    ).toBeVisible();
    await expect(
      page
        .locator('aside[aria-label="Object and Room Inspector"]')
        .getByText('floor', { exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '05-after-add-furniture.png') });

    // 5. Focus newly added item & switch to Move Mode (W)
    await page.getByRole('button', { name: /Focus/i }).click();
    await page.waitForTimeout(1300);
    await page.getByRole('button', { name: 'Move', exact: true }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '06-selected-move-gizmo.png') });

    const xInput = page.getByLabel('Position X (m)');
    const zInput = page.getByLabel('Position Z (m)');
    const initialX = await xInput.inputValue();
    const initialZ = await zInput.inputValue();

    // 6. Drag Move Gizmo directly in 3D viewport
    const canvas = page.locator('[data-testid="room-viewport"] canvas');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      const cx = box.x + box.width * 0.5;
      const cy = box.y + box.height * 0.52;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx - 110, cy + 75, { steps: 6 });
      await page.waitForTimeout(250);
      await page.mouse.up();
    }
    await page.waitForTimeout(700);
    const movedX = await xInput.inputValue();
    const movedZ = await zInput.inputValue();
    expect(movedX !== initialX || movedZ !== initialZ).toBe(true);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '07-after-gizmo-drag-move.png') });

    // 7. Rotate Mode & Pointer Drag Rotation (ensure open floor clearance around 360-degree swing)
    await xInput.fill('3.20');
    await xInput.press('Enter');
    await zInput.fill('2.00');
    await zInput.press('Enter');
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Rotate', exact: true }).click();
    await page.waitForTimeout(400);
    const yawInput = page.getByLabel('Yaw Rotation (deg)');
    const initialYaw = await yawInput.inputValue();

    await page.getByRole('button', { name: /Focus/i }).click();
    await page.waitForTimeout(1500);
    if (box) {
      const startX = box.x + box.width * 0.505;
      const startY = box.y + box.height * 0.51;
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX - 180, startY + 110, { steps: 10 });
      await page.waitForTimeout(300);
      await page.mouse.up();
    }
    await page.waitForTimeout(700);
    const rotatedYaw = await page.getByLabel('Yaw Rotation (deg)').inputValue();
    expect(rotatedYaw).not.toBe(initialYaw);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '08-selected-rotate-gizmo.png') });

    // 8. Inspector Numeric Editing
    const targetYaw = rotatedYaw === '90' ? '135' : '90';
    const activeX = page.getByLabel('Position X (m)');
    await activeX.fill('3.20');
    await activeX.press('Enter');
    await page.waitForTimeout(250);
    await page.getByLabel('Position Z (m)').fill('2.30');
    await page.getByLabel('Position Z (m)').press('Enter');
    await page.waitForTimeout(250);
    await page.getByLabel('Yaw Rotation (deg)').fill(targetYaw);
    await page.getByLabel('Yaw Rotation (deg)').press('Enter');
    await page.waitForTimeout(600);
    expect(await page.getByLabel('Position X (m)').inputValue()).toBe('3.20');
    expect(await page.getByLabel('Position Z (m)').inputValue()).toBe('2.30');
    expect(await page.getByLabel('Yaw Rotation (deg)').inputValue()).toBe(targetYaw);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '09-inspector-numeric-edit.png') });

    // 9. Boundary Validation Feedback (reject invalid transform)
    await page.getByLabel('Position X (m)').fill('99');
    await page.getByLabel('Position X (m)').press('Enter');
    await page.waitForTimeout(300);
    await expect(page.getByText(/Outside room boundary/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '10-invalid-boundary-validation.png') });
    await page.getByLabel('Position X (m)').press('Escape');
    await page.waitForTimeout(200);

    // 10. Undo / Redo Verification (keyboard + toolbar)
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.waitForTimeout(400);
    expect(await page.getByLabel('Yaw Rotation (deg)').inputValue()).not.toBe(targetYaw);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await page.waitForTimeout(400);
    expect(await page.getByLabel('Yaw Rotation (deg)').inputValue()).toBe(targetYaw);

    // 11. Duplicate + Parent/Child Rigid Transform
    await page.getByRole('button', { name: /Duplicate/i }).click();
    await page.waitForTimeout(600);

    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await page.waitForTimeout(900);
    await page.getByRole('tab', { name: 'Inventory' }).click();
    await expect(inventoryRows).toHaveCount(18);
    await page.getByRole('button', { name: /Bedside Table \(South\)/i }).click();
    await page.waitForTimeout(500);
    await page.getByLabel('Position Z (m)').fill('0.50');
    await page.getByLabel('Position Z (m)').press('Enter');
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '11-duplicate-and-parent-child.png') });

    // 12. Non-floor Placement Restriction Notice
    await page.getByRole('button', { name: /Bedside Lamp \(South\)/i }).click();
    await page.waitForTimeout(400);
    await expect(page.getByText(/SURFACE-Mounted Restriction/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Duplicate/i })).toBeDisabled();
    await expect(page.getByRole('button', { name: /Delete/i })).toBeDisabled();
    // Bedside Lamp (South) Z moved rigidly along with Bedside Table (South)!
    expect(await page.getByLabel('Position Z (m)').inputValue()).toBe('0.50');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '12-nonfloor-restriction-notice.png') });

    // 13. Delete added duplicate and Undo Delete via Ctrl+Z
    await page.getByRole('button', { name: /\(Copy\)/i }).first().click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: /Delete/i }).click();
    await page.waitForTimeout(400);
    await expect(inventoryRows).toHaveCount(17);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(400);
    await expect(inventoryRows).toHaveCount(18);

    // 14. Immediate & Debounced Persistence Across Reload
    await expect(page.getByText('Saved locally')).toBeVisible({ timeout: 5_000 });
    await page.getByRole('button', { name: /Study Chair/i }).first().click();
    await page.getByLabel('Position X (m)').fill('2.90');
    await page.getByLabel('Position X (m)').press('Enter');
    // Immediately reload without waiting for debounce timer (verifies beforeunload/pagehide flush)
    await page.reload();
    await waitForSceneReady(page);
    await expect(inventoryRows).toHaveCount(18);
    await page.getByRole('button', { name: /Study Chair/i }).first().click();
    expect(await page.getByLabel('Position X (m)').inputValue()).toBe('2.90');
    await expect(page.getByText('Restored local project')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '13-persistence-after-reload.png') });

    // 15. Presentation Mode & Camera / Cutaway Check
    await page.getByRole('button', { name: 'Present', exact: true }).click();
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="room-viewport"] canvas');
        return el instanceof HTMLCanvasElement && el.clientWidth >= 1900;
      },
      null,
      { timeout: 10_000 },
    );
    await page.waitForTimeout(900);
    await expect(page.getByRole('button', { name: /Exit Presentation/i })).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '15-presentation-mode.png') });
    await page.getByRole('button', { name: /Exit Presentation/i }).click();
    await page.waitForTimeout(500);

    await page.getByRole('button', { name: /Top-Down/i }).click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '19-topdown-and-cutaway.png') });
    await page.getByRole('button', { name: /Dollhouse/i }).click();
    await page.waitForTimeout(800);

    // 16. Responsive Laptop 1280x720 & QHD 2560x1440 Layout Verification
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByRole('button', { name: /Armchair/i }).first().click();
    await page.getByRole('button', { name: 'Move', exact: true }).click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '16-responsive-1280x720.png') });

    await page.setViewportSize({ width: 2560, height: 1440 });
    await page.getByRole('button', { name: 'Clear selection' }).click();
    await page.getByRole('button', { name: /Fit Room/i }).click();
    await page.waitForTimeout(1600);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '18-qhd-2560x1440.png') });

    // 17. Restore Default Room + Undo Restoration Check
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /Restore Default Room/i }).first().click();
    await expect(page.getByRole('dialog', { name: /Restore Default Bedroom/i })).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '14a-restore-default-dialog.png') });
    await page.getByRole('button', { name: 'Restore Default', exact: true }).click();
    await page.waitForTimeout(700);
    await expect(inventoryRows).toHaveCount(16);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '14b-restored-default-room.png') });

    // Verify Restore Default is undoable cleanly
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.waitForTimeout(400);
    await expect(inventoryRows).toHaveCount(18);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await page.waitForTimeout(400);
    await expect(inventoryRows).toHaveCount(16);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(failedAssets).toEqual([]);
  });

  test('preserves unsupported future-schema localStorage data across in-session edits', async ({
    page,
  }) => {
    const futureRaw = '{"schemaVersion":"99.0.0","futureFeature":true}';
    await page.addInitScript((raw) => {
      if (!window.localStorage.getItem('roomwise-ai:project:v1')) {
        window.localStorage.setItem('roomwise-ai:project:v1', raw);
      }
    }, futureRaw);
    await page.goto('/');
    await waitForSceneReady(page);
    const inventoryRows = page.locator(
      'aside[aria-label="Room Inventory and Catalog"] ul[aria-label="Furniture list"] > li',
    );
    await expect(inventoryRows).toHaveCount(16);
    await expect(page.getByText('Modern Oak Bedroom')).toBeVisible();

    // Perform an in-session edit and immediately verify storage wasn't clobbered
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.getByRole('button', { name: /Add to Room/i }).first().click();
    await page.waitForTimeout(450);
    const storedAfterEdit = await page.evaluate(() =>
      window.localStorage.getItem('roomwise-ai:project:v1'),
    );
    expect(storedAfterEdit).toBe(futureRaw);
  });
});
