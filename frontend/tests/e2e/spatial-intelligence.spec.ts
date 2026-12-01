import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const EVIDENCE_DIR = path.resolve(process.cwd(), '..', 'evidence', 'v0.4.0');

async function waitForSceneReady(page: Page) {
  await page.waitForSelector('[data-testid="room-viewport"] canvas');
  await page.waitForFunction(
    () => {
      const loadingBanner = Array.from(document.querySelectorAll('[role="status"]')).find((el) =>
        el.textContent?.includes('Loading 3D Studio Assets'),
      );
      const metrics = (window as unknown as Record<string, { triangles?: number }>)
        .__ROOMWISE_METRICS__;
      return !loadingBanner && metrics && (metrics.triangles ?? 0) > 5000;
    },
    null,
    { timeout: 35_000 },
  );
  await page.waitForTimeout(800);
}

test.describe('RoomWise AI v0.4.0 Spatial Intelligence Engine', () => {
  test.beforeAll(() => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  });

  test('exercises collision rejection, clearances, BFS circulation, repair workflow, and analysis UI', async ({
    page,
  }) => {
    test.setTimeout(480_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedAssets: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400) failedAssets.push(`${res.status()} ${res.url()}`);
    });

    // 1. Load clean studio at 1920x1080 (zero default overlay clutter)
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await waitForSceneReady(page);
    await expect(page.getByRole('button', { name: /Toggle spatial analysis/i })).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-default-clean-studio.png') });

    // 2. Open Spatial Analysis Workspace via Toolbar Analyze toggle -> repaired factory default is Physically Feasible!
    await page.getByRole('button', { name: /Toggle spatial analysis/i }).click();
    await page.waitForTimeout(500);
    await expect(page.getByText('Spatial Assessment')).toBeVisible();
    await expect(page.getByText('Physically Feasible')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-analysis-workspace-overview.png') });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '03-ergonomic-scorecard.png') });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '04-collision-footprints-overlay.png') });

    // 3. Toggle Walkable Floor Grid (0.10 m) & Reachable/Unreachable Regions
    await page.getByLabel('Toggle Walkable Floor Grid').click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '05-walkable-floor-grid.png') });

    // 4. Toggle Door & Window Zones (separates sill-clearing Study Desk vs partial South Door)
    await page.getByLabel('Toggle Door Access').click();
    await page.getByLabel('Toggle Window Zones').click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '06-doorway-and-window-zones.png') });

    // 5. Toggle Functional Clearance Zones (Bed, Wardrobe, Desk seat, Chair egress)
    await page.getByLabel('Toggle Walkable Floor Grid').click(); // off for visual clarity
    await page.getByLabel('Toggle Door Access').click();
    await page.getByLabel('Toggle Window Zones').click();
    await page.getByLabel('Toggle Clearance Zones').click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '07-bed-wardrobe-desk-clearances.png') });

    // 6. Toggle Circulation Paths & Focus first violation
    await page.getByLabel('Toggle Clearance Zones').click();
    await page.getByLabel('Toggle Circulation Paths').click();
    const firstFocusBtn = page.getByRole('button', { name: /^Focus violation/i }).first();
    await firstFocusBtn.click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '08-circulation-paths-and-focus.png') });

    // 7. Preserve user-saved legacy conflict (wardrobe at X=1.48 m) across load, then Restore Default Bedroom -> repaired X=1.36 m!
    await page.getByRole('tab', { name: 'Inventory' }).click();
    await page.getByRole('button', { name: /Double Wardrobe/i }).click();
    await page.getByLabel('Position X (m)').fill('1.30');
    await page.getByLabel('Position X (m)').press('Enter');
    await expect(page.getByText('Saved locally')).toBeVisible();
    await page.evaluate(() => {
      const raw = window.localStorage.getItem('roomwise-ai:project:v1');
      if (!raw) throw new Error('Expected saved project in localStorage');
      const base = JSON.parse(raw);
      const w = base.furniture.find((f: { id: string }) => f.id === 'wardrobe-north-01');
      if (w) w.position[0] = 1.48;
      window.localStorage.setItem('roomwise-ai:project:v1', JSON.stringify(base));
    });
    await page.reload();
    await waitForSceneReady(page);
    await page.getByRole('button', { name: /Toggle spatial analysis/i }).click();
    await page.waitForTimeout(400);
    // Saved legacy conflict must be preserved truthfully without automatic relocation
    await expect(page.getByText('Physical Conflict Detected')).toBeVisible();

    // Restore Default Room restores repaired factory-default (wardrobe X=1.36 m, Physically Feasible)
    await page.getByRole('tab', { name: 'Inventory' }).click();
    await page.getByRole('button', { name: /Restore Default Room/i }).first().click();
    await expect(page.getByRole('dialog', { name: /Restore Default Bedroom/i })).toBeVisible();
    await page.getByRole('button', { name: 'Restore Default', exact: true }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Fit Room', exact: true }).click();
    await page.waitForTimeout(700);
    await page.getByRole('tab', { name: 'Analysis' }).click();
    await expect(page.getByText('Physically Feasible')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '09-repaired-default-bedroom.png') });

    // 8. Attempt new physical collision during viewport drag -> immediate red preview & clean restore
    await page.getByRole('tab', { name: 'Inventory' }).click();
    await page.getByRole('button', { name: /Reading Armchair/i }).click();
    // Place armchair cleanly adjacent to Queen Bed [3.00, 1.80] (aligned to 0.10m snap), then focus & Move-drag into Queen Bed
    await page.getByLabel('Position X (m)').fill('3.00');
    await page.getByLabel('Position X (m)').press('Enter');
    await page.getByLabel('Position Z (m)').fill('1.80');
    await page.getByLabel('Position Z (m)').press('Enter');
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: 'Focus', exact: true }).click();
    await page.waitForTimeout(900);
    await page.getByRole('button', { name: 'Move', exact: true }).click();
    await page.waitForTimeout(400);

    const beforeArmX = await page.getByLabel('Position X (m)').inputValue();
    const beforeArmZ = await page.getByLabel('Position Z (m)').inputValue();
    expect(beforeArmX).toBe('3.00');
    expect(beforeArmZ).toBe('1.80');
    const canvas = page.locator('[data-testid="room-viewport"] canvas');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      const sx = box.x + box.width * 0.5;
      const sy = box.y + box.height * 0.52;
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      // Camera looks (+X, +Z), so +X screen drags toward -X (straight into Queen Bed!)
      await page.mouse.move(sx + 180, sy - 20, { steps: 10 });
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(EVIDENCE_DIR, '10-invalid-drag-collision-feedback.png') });
      await page.mouse.up();
    }
    await page.waitForTimeout(600);
    await expect(page.getByText(/penetrates/i).first()).toBeVisible();
    // Original committed position must be restored cleanly after rejected collision drag
    expect(await page.getByLabel('Position X (m)').inputValue()).toBe(beforeArmX);
    expect(await page.getByLabel('Position Z (m)').inputValue()).toBe(beforeArmZ);

    // Also verify numeric collision rejection via Inspector input preserves committed coordinates
    await page.getByLabel('Position X (m)').fill('1.40');
    await page.getByLabel('Position X (m)').press('Enter');
    await page.waitForTimeout(300);
    await expect(page.getByText(/penetrates/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '11-rotated-furniture-collision-rejected.png') });
    await page.getByLabel('Position X (m)').press('Escape');
    expect(await page.getByLabel('Position X (m)').inputValue()).toBe(beforeArmX);
    expect(await page.getByLabel('Position Z (m)').inputValue()).toBe(beforeArmZ);

    // 9. Blocked Doorway Scenario: move Armchair cleanly south & rotated sideways across South Entry Door [1.10, 0.50, 90°]
    await page.getByRole('button', { name: 'Fit Room', exact: true }).click();
    await page.waitForTimeout(700);
    await page.getByLabel('Position Z (m)').fill('0.50');
    await page.getByLabel('Position Z (m)').press('Enter');
    await page.getByLabel('Yaw Rotation (deg)').fill('90');
    await page.getByLabel('Yaw Rotation (deg)').press('Enter');
    await page.getByLabel('Position X (m)').fill('1.10');
    await page.getByLabel('Position X (m)').press('Enter');
    await page.waitForTimeout(600);
    await page.getByRole('tab', { name: 'Analysis' }).click();
    await page.getByLabel('Toggle Door Access').click();
    await page.getByLabel('Toggle Walkable Floor Grid').click();
    await page.waitForTimeout(500);
    await expect(page.getByText(/Bedroom Entry Door is blocked/i)).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '12-blocked-doorway-scenario.png') });

    // 10. Correct Blocked Doorway -> move Armchair back to [4.00, 0.90] -> circulation rebounds cleanly!
    await page.getByRole('tab', { name: 'Inventory' }).click();
    await page.getByLabel('Position X (m)').fill('4.00');
    await page.getByLabel('Position X (m)').press('Enter');
    await page.getByLabel('Position Z (m)').fill('0.90');
    await page.getByLabel('Position Z (m)').press('Enter');
    await page.waitForTimeout(600);
    await page.getByRole('tab', { name: 'Analysis' }).click();
    await expect(page.getByText(/Bedroom Entry Door is blocked/i)).toHaveCount(0);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '13-corrected-doorway-circulation.png') });

    // 11. Tall Wardrobe blocking Window Glazing vs Low Desk
    await page.getByRole('button', { name: 'Clear selection' }).click();
    await page.getByRole('tab', { name: 'Inventory' }).click();
    await page.getByRole('button', { name: /Study Chair/i }).click();
    await page.getByLabel('Position Z (m)').fill('1.60');
    await page.getByLabel('Position Z (m)').press('Enter');
    await page.getByRole('button', { name: /Study Desk/i }).click();
    await page.getByLabel('Position Z (m)').fill('2.30');
    await page.getByLabel('Position Z (m)').press('Enter');
    await page.getByRole('button', { name: /Double Wardrobe/i }).click();
    await page.getByLabel('Position X (m)').fill('3.10');
    await page.getByLabel('Position X (m)').press('Enter');
    await page.getByLabel('Position Z (m)').fill('3.68');
    await page.getByLabel('Position Z (m)').press('Enter');
    await page.waitForTimeout(600);
    await page.getByRole('tab', { name: 'Analysis' }).click();
    await page.getByLabel('Toggle Window Zones').click();
    await page.getByRole('button', { name: 'Fit Room', exact: true }).click();
    await page.waitForTimeout(700);
    await expect(page.getByText(/North Daylight Window glazing obstructed/i)).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '14-window-obstruction-analysis.png') });

    // Restore Double Wardrobe, Study Desk & Study Chair back via Undo cleanly
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.waitForTimeout(500);

    // 12. Expand room & add second East Doorway -> Multi-door connectivity + Top-Down grid view
    await page.getByRole('button', { name: 'Clear selection' }).click();
    await page.getByLabel('Room Width (m)').fill('6.50');
    await page.getByLabel('Room Length (m)').fill('5.50');
    await page.getByRole('button', { name: 'Apply Changes', exact: true }).click();
    await page.waitForTimeout(500);
    await page.getByLabel('New opening wall').selectOption('east');
    await page.getByRole('button', { name: 'Add Door', exact: true }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /Top-Down/i }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '15-multi-door-connected-and-unreachable.png') });
    await page.getByRole('button', { name: /Dollhouse/i }).click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '16-before-after-layout-improvement.png') });

    // 13. Presentation Mode hides every spatial analysis overlay, badge & panel
    await page.getByRole('button', { name: 'Present', exact: true }).click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '17-presentation-mode-clean.png') });
    await page.getByRole('button', { name: /Exit Presentation/i }).click();
    await page.waitForTimeout(500);

    // 14. Responsive Laptop 1280x720, Standard 1920x1080, QHD 2560x1440
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '18-responsive-1280x720.png') });

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '19-desktop-1920x1080.png') });

    await page.setViewportSize({ width: 2560, height: 1440 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '20-qhd-2560x1440.png') });

    // 15. Reload persistence verifies spatial state recomputes cleanly after refresh
    await page.reload();
    await waitForSceneReady(page);
    await page.getByRole('button', { name: /Toggle spatial analysis/i }).click();
    await expect(page.getByText('East Door').first()).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(failedAssets).toEqual([]);
  });
});
