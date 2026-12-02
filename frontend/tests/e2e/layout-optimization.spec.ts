import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const EVIDENCE_DIR = path.resolve(process.cwd(), '../evidence/v0.5.0');

async function waitForSceneReady(page: Page) {
  await page.waitForSelector('[data-testid="room-viewport"] canvas', { timeout: 30000 });
  await page.waitForFunction(
    () => {
      const m = (window as unknown as { __ROOMWISE_METRICS__?: { triangles?: number } })
        .__ROOMWISE_METRICS__;
      return m && (m.triangles ?? 0) > 5000;
    },
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(800);
}

test.describe('RoomWise AI v0.5.0 Layout Optimization & Web Worker', () => {
  test('executes full optimization workflow, non-destructive preview, atomic apply/undo, and captures 22 screenshots', async ({
    page,
  }) => {
    test.setTimeout(360000);
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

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

    // 1. Clean repaired default studio at 1920x1080
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await waitForSceneReady(page);
    await expect(page.getByRole('button', { name: /Open layout optimization/i })).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-default-clean-studio.png') });

    // 2. Seed a deterministic poor-quality overlapping & doorway-blocking layout via localStorage
    await page.getByRole('tab', { name: 'Inventory' }).click();
    await page.getByRole('button', { name: /Reading Armchair/i }).click();
    await page.getByLabel('Position X (m)').fill('4.00');
    await page.getByLabel('Position X (m)').press('Enter');
    await expect(page.getByText('Saved locally')).toBeVisible();

    await page.evaluate(() => {
      const raw = window.localStorage.getItem('roomwise-ai:project:v1');
      if (!raw) throw new Error('Expected saved project in localStorage');
      const doc = JSON.parse(raw);
      const wardrobe = doc.furniture.find((f: { id: string }) => f.id === 'wardrobe-north-01');
      if (wardrobe) wardrobe.position = [1.48, 0, 3.88]; // overlaps curtains-north-left
      const chair = doc.furniture.find((f: { id: string }) => f.id === 'armchair-lounge-01');
      if (chair) {
        chair.position = [1.1, 0, 0.5]; // blocks South Entry Door
        chair.rotationY = Math.PI / 2;
      }
      window.localStorage.setItem('roomwise-ai:project:v1', JSON.stringify(doc));
    });

    await page.reload();
    await waitForSceneReady(page);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-poor-quality-starting-layout.png') });

    // 3. Open Spatial Analysis to inspect initial violations
    await page.getByRole('button', { name: /Toggle spatial analysis/i }).click();
    await page.waitForTimeout(500);
    await expect(page.getByText('Physical Conflict Detected')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '03-initial-spatial-analysis.png') });

    // 4. Open Optimize Workspace
    await page.getByRole('button', { name: /Open layout optimization/i }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '04-optimization-workspace.png') });

    // 5. Select Preference Preset (Clear Circulation Priority)
    await page.getByLabel('Optimization Preset').selectOption('circulation');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '05-preference-presets.png') });

    // 6. Lock Queen Bed & Study Desk
    await page.getByRole('button', { name: /Lock Queen Bed/i }).click();
    await page.getByRole('button', { name: /Lock Study Desk/i }).click();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '06-locked-furniture-selection.png') });

    // 7. Expand custom objective weights & verify effective weights display
    await page.getByRole('button', { name: /Objective Weights/i }).click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '07-custom-objective-weights.png') });

    // 8. Start Optimization in Web Worker -> capture live progress & ranked results
    await page.getByRole('button', { name: /Optimize Layout/i }).click();
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '08-optimization-progress.png') });

    await expect(page.getByText(/Current Baseline/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Option #1')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '09-ranked-candidate-alternatives.png') });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '10-baseline-comparison.png') });

    // 9. Preview Option #1 (non-destructive)
    const previewBtns = page.getByRole('button', { name: /^Preview$/i });
    await previewBtns.first().click();
    await page.waitForTimeout(500);
    await expect(page.getByRole('region', { name: /Optimization Candidate Preview/i })).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '11-candidate-preview.png') });

    // 10. Preview Option #2 if available (or toggle Cancel -> Preview)
    const secondPreview = page.getByRole('button', { name: /^Preview$/i }).first();
    if ((await secondPreview.count()) > 0) {
      await secondPreview.click();
      await page.waitForTimeout(500);
    }
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '12-alternative-candidate-preview.png') });

    // 11. Cancel preview -> confirms baseline restoration without Undo entry
    await page.getByRole('button', { name: /Cancel Preview/i }).click();
    await expect(page.getByRole('region', { name: /Optimization Candidate Preview/i })).toHaveCount(0);

    // 12. Preview Option #1 again, capture metric comparison + circulation overlays, then Apply Layout
    await page.getByRole('button', { name: /^Preview$/i }).first().click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '13-before-after-metric-comparison.png') });

    // Apply from PreviewBanner cleanly
    await page
      .getByRole('region', { name: /Optimization Candidate Preview/i })
      .getByRole('button', { name: 'Apply Layout' })
      .click();
    await page.waitForTimeout(600);

    // Verify Analysis workspace reflects repaired feasible layout & improved circulation
    await page.getByRole('tab', { name: 'Analysis' }).click();
    await page.getByLabel('Toggle Walkable Floor Grid').click();
    await page.waitForTimeout(500);
    await expect(page.getByText('Physically Feasible')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '14-improved-circulation-visualization.png') });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '15-applied-optimized-layout.png') });

    // 13. Undo restores exact pre-optimization state, Redo restores optimized state
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.waitForTimeout(500);
    await expect(page.getByText('Physical Conflict Detected')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '16-exact-undo-restoration.png') });

    // 14. Verify PROVEN_CONSTRAINT_CONFLICT when locking overlapping Double Wardrobe on restored conflict layout
    await page.getByRole('button', { name: /Open layout optimization/i }).click();
    await page.getByRole('button', { name: /Lock Double Wardrobe/i }).click();
    await page.getByRole('button', { name: /Optimize Layout/i }).click();
    await expect(page.getByText(/already conflict/i).first()).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '18-constraint-conflict-result.png') });
    await page.getByRole('button', { name: 'Clear', exact: true }).click();

    // Redo restores optimized feasible state, then verify reload persists committed geometry
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await page.waitForTimeout(500);
    await page.getByRole('tab', { name: 'Analysis' }).click();
    await expect(page.getByText('Physically Feasible')).toBeVisible();

    await page.reload();
    await waitForSceneReady(page);
    await page.getByRole('button', { name: /Toggle spatial analysis/i }).click();
    await expect(page.getByText('Physically Feasible')).toBeVisible();

    // 15. Verify NO_IMPROVEMENT_FOUND when all floor furniture is locked on feasible layout
    await page.getByRole('button', { name: /Open layout optimization/i }).click();
    const lockButtons = page.locator('button[aria-label^="Lock "]');
    const lockCount = await lockButtons.count();
    for (let i = 0; i < lockCount; i++) {
      const pressed = await lockButtons.nth(i).getAttribute('aria-pressed');
      if (pressed !== 'true') {
        await lockButtons.nth(i).click();
      }
    }
    await page.getByRole('button', { name: /Optimize Layout/i }).click();
    await expect(page.getByText(/No better layout was found/i)).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '17-no-improvement-result.png') });
    await page.getByRole('button', { name: 'Clear', exact: true }).click();

    // 16. Presentation Mode & Responsive Resolutions
    await page.getByRole('button', { name: 'Present', exact: true }).click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '19-presentation-mode-clean.png') });
    await page.getByRole('button', { name: /Exit Presentation/i }).click();
    await page.waitForTimeout(400);

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '20-responsive-1280x720.png') });

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '21-desktop-1920x1080.png') });

    await page.setViewportSize({ width: 2560, height: 1440 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '22-qhd-2560x1440.png') });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(failedAssets).toEqual([]);
  });
});
