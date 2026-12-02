import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const EVIDENCE_DIR = path.resolve(process.cwd(), '../evidence/v1.0.0');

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
  await page.waitForTimeout(700);
}

test.describe('RoomWise AI v1.0.0 Final MVP Integrated Smoke Verification', () => {
  test('verifies studio, spatial analysis, optimizer, offline assistant, appearance, walkthrough, project IO, WebXR status, and captures 8 MVP screenshots', async ({
    page,
  }) => {
    test.setTimeout(300000);
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await waitForSceneReady(page);

    // 1. Complete Studio
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-complete-studio.png') });

    // Check WebXR fallback modal cleanly
    await page.getByRole('button', { name: /WebXR/i }).click();
    await expect(page.getByText(/WebXR Capability Check/i)).toBeVisible();
    await page.getByRole('button', { name: /Close WebXR status/i }).click();

    // Load Scenario B (Spatial Problem Bedroom) via Demo Menu
    await page.getByRole('button', { name: /Open demo scenarios/i }).click();
    await page.getByRole('menuitem', { name: /Scenario B/i }).click();
    await page.waitForTimeout(400);

    // 2. Spatial Analysis on Scenario B
    await page.getByRole('button', { name: /Toggle spatial analysis/i }).click();
    await page.waitForTimeout(400);
    await expect(page.getByText('Physical Conflict Detected')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-spatial-analysis.png') });

    // 3. Offline AI Assistant + Optimization request + Ranked Alternatives
    await page.getByRole('button', { name: /Open AI design assistant/i }).click();
    await page.getByRole('button', { name: 'Improve circulation without moving my bed.' }).click();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '04-ai-assistant.png') });

    await page.getByRole('button', { name: /Authorize & Run Optimizer/i }).click();
    await expect(page.getByTestId('assistant-optimization-result')).toBeVisible({ timeout: 25000 });
    await page.getByRole('button', { name: 'Full Details' }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '03-optimization-alternatives.png') });

    // Apply top candidate cleanly
    await page.getByRole('button', { name: /Apply Layout/i }).first().click();
    await page.waitForTimeout(400);

    // 4. Customize Interior (Design tab: floor, wall color, warm evening lighting)
    await page.getByRole('tab', { name: 'Design' }).click();
    await page.getByRole('button', { name: 'Dark Wood' }).click();
    await page.getByRole('button', { name: 'Sage Green' }).click();
    await page.getByRole('button', { name: 'Warm Evening' }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '05-customized-room.png') });

    // 5. Desktop First-Person Walkthrough (WASD + Exit back to Studio)
    await page.getByRole('button', { name: 'Walkthrough' }).click();
    await expect(page.getByRole('region', { name: 'Walkthrough Controls' })).toBeVisible();
    await page.waitForTimeout(800);
    await page.keyboard.down('w');
    await page.waitForTimeout(600);
    await page.keyboard.up('w');
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '06-first-person-walkthrough.png') });
    await page.getByRole('button', { name: 'Exit Walkthrough' }).click();
    await expect(page.getByRole('region', { name: 'Walkthrough Controls' })).toBeHidden();
    await page.waitForTimeout(400);

    // 6. Project Management (Export JSON download + Demo Scenario C)
    await page.getByRole('tab', { name: 'Project' }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export JSON' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('v1.1.0.json');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '07-project-management.png') });

    // 7. Final Presentation Mode
    await page.getByRole('button', { name: /Present/i }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '08-final-presentation-mode.png') });

    expect(pageErrors).toEqual([]);
  });
});
