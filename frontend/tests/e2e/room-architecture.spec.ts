import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const EVIDENCE_DIR = path.resolve(process.cwd(), '..', 'evidence', 'v0.3.0');

async function waitForSceneReady(page: Page) {
  await page.waitForSelector('[data-testid="room-viewport"] canvas');
  await page.waitForFunction(
    () => {
      const loadingBanner =
        document.querySelector('[data-testid="scene-loading"]') ??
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
  await page.waitForTimeout(800);
}

test.describe('RoomWise AI v0.3.0 Dynamic Room Geometry & Architectural Editing', () => {
  test.beforeAll(() => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  });

  test('executes full parametric room & multi-wall opening workflow and captures 22 evidence screenshots', async ({
    page,
  }) => {
    test.setTimeout(420_000);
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

    // Seed localStorage once with a legacy schema 1.0.0 project so load exercises real 1.0.0 -> 1.1.0 migration
    await page.addInitScript(() => {
      if (window.sessionStorage.getItem('v030_seeded')) return;
      window.sessionStorage.setItem('v030_seeded', '1');
      const v10Doc = {
        schemaVersion: '1.0.0',
        id: 'modern-oak-bedroom-v01',
        name: 'Modern Oak Bedroom',
        roomType: 'bedroom',
        dimensions: {
          width: 4.8,
          length: 4.2,
          height: 2.8,
          wallThickness: 0.15,
          floorThickness: 0.12,
        },
        openings: [
          {
            id: 'window-north-main',
            kind: 'window',
            wall: 'north',
            normalizedPosition: 0.32,
            width: 1.6,
            height: 1.35,
            sillHeight: 0.85,
            label: 'North Daylight Window',
          },
          {
            id: 'door-south-entry',
            kind: 'door',
            wall: 'south',
            normalizedPosition: 0.17,
            width: 0.96,
            height: 2.1,
            sillHeight: 0,
            label: 'Bedroom Entry Door',
          },
        ],
        furniture: [
          { id: 'bed-queen-01', catalogId: 'queen_bed', label: 'Queen Bed', position: [1.11, 0, 1.92], rotationY: Math.PI / 2, scale: [1, 1, 1] },
          { id: 'rug-bedroom-01', catalogId: 'area_rug', label: 'Woven Area Rug', position: [1.55, 0.002, 1.92], rotationY: Math.PI / 2, scale: [1.22, 1, 1.05] },
          { id: 'nightstand-south-01', catalogId: 'bedside_table', label: 'Bedside Table (South)', position: [0.31, 0, 0.66], rotationY: Math.PI / 2, scale: [1, 1, 1] },
          { id: 'nightstand-north-02', catalogId: 'bedside_table', label: 'Bedside Table (North)', position: [0.31, 0, 3.18], rotationY: Math.PI / 2, scale: [1, 1, 1] },
          { id: 'lamp-bedside-01', catalogId: 'table_lamp', label: 'Bedside Lamp (South)', position: [0.31, 0.551, 0.66], rotationY: Math.PI / 2, scale: [1, 1, 1], supportId: 'nightstand-south-01' },
          { id: 'lamp-bedside-02', catalogId: 'table_lamp', label: 'Bedside Lamp (North)', position: [0.31, 0.551, 3.18], rotationY: Math.PI / 2, scale: [1, 1, 1], supportId: 'nightstand-north-02' },
          { id: 'wardrobe-north-01', catalogId: 'wardrobe', label: 'Double Wardrobe', position: [1.48, 0, 3.88], rotationY: Math.PI, scale: [1, 1, 1] },
          { id: 'desk-study-01', catalogId: 'study_desk', label: 'Study Desk', position: [3.26, 0, 3.86], rotationY: 0, scale: [1, 1, 1] },
          { id: 'chair-study-01', catalogId: 'study_chair', label: 'Study Chair', position: [3.26, 0, 3.24], rotationY: 0, scale: [1, 1, 1] },
          { id: 'books-desk-01', catalogId: 'books_set', label: 'Study Books', position: [3.58, 0.72, 3.88], rotationY: 0.18, scale: [0.85, 0.85, 0.85], supportId: 'desk-study-01' },
          { id: 'armchair-lounge-01', catalogId: 'accent_armchair', label: 'Reading Armchair', position: [4.1, 0, 0.92], rotationY: -2.32, scale: [1, 1, 1] },
          { id: 'plant-corner-01', catalogId: 'potted_plant', label: 'Indoor Potted Plant', position: [4.38, 0, 3.74], rotationY: -0.6, scale: [0.95, 0.95, 0.95] },
          { id: 'curtains-north-left', catalogId: 'curtains', label: 'Window Curtains (Left)', position: [2.46, 0.08, 4.11], rotationY: Math.PI, scale: [0.36, 2.28, 1.4], attachedWall: 'north' },
          { id: 'curtains-north-right', catalogId: 'curtains', label: 'Window Curtains (Right)', position: [4.06, 0.08, 4.11], rotationY: Math.PI, scale: [0.36, 2.28, 1.4], attachedWall: 'north' },
          { id: 'frame-headboard-01', catalogId: 'wall_frame', label: 'Framed Wall Art', position: [0.02, 1.32, 1.92], rotationY: Math.PI / 2, scale: [1.15, 1.15, 1], attachedWall: 'west' },
          { id: 'pendant-ceiling-01', catalogId: 'ceiling_lamp', label: 'Ceiling Pendant Light', position: [2.4, 2.18, 2.1], rotationY: 0, scale: [0.72, 0.65, 0.72], ceilingMounted: true },
        ],
      };
      window.localStorage.setItem('roomwise-ai:project:v1', JSON.stringify(v10Doc));
    });

    // 1. Default bedroom loaded via 1.0.0 -> 1.1.0 migration
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await waitForSceneReady(page);
    await expect(page.getByText('Modern Oak Bedroom')).toBeVisible();
    await expect(page.getByText('20.16 m²')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-default-bedroom-after-migration.png') });

    // 2. Room configuration draft (Cancel leaves state & history clean)
    const widthInput = page.getByLabel('Room Width (m)');
    const lengthInput = page.getByLabel('Room Length (m)');
    const heightInput = page.getByLabel('Room Height (m)');
    const thickInput = page.getByLabel('Wall Thickness (m)');

    await widthInput.fill('6.50');
    await lengthInput.fill('5.50');
    await heightInput.fill('3.10');
    await thickInput.fill('0.20');
    await expect(page.getByText('Draft')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-room-configuration-draft.png') });

    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(await widthInput.inputValue()).toBe('4.80');
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();

    // 3. Apply expanded room dimensions cleanly as one transaction
    await widthInput.fill('6.50');
    await lengthInput.fill('5.50');
    await heightInput.fill('3.10');
    await thickInput.fill('0.20');
    await page.getByRole('button', { name: 'Apply Changes', exact: true }).click();
    await page.waitForTimeout(700);
    await expect(page.getByText('35.75 m²')).toBeVisible();
    await page.getByRole('button', { name: 'Fit Room', exact: true }).click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '03-expanded-room-dimensions.png') });

    // 4. Furnish newly expanded room (Add Lounge Armchair + move Reading Armchair out into expanded floor)
    await page.getByRole('tab', { name: 'Catalog' }).click();
    await page.getByRole('button', { name: 'Seating', exact: true }).click();
    await page.getByRole('button', { name: /Add to Room/i }).last().click();
    await page.waitForTimeout(700);
    await page.getByLabel('Position X (m)').fill('5.60');
    await page.getByLabel('Position X (m)').press('Enter');
    await page.getByLabel('Position Z (m)').fill('4.40');
    await page.getByLabel('Position Z (m)').press('Enter');
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Clear selection' }).click();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '04-larger-furnished-room.png') });

    // 5. Room Dimension Overlay
    await page.getByRole('button', { name: 'Toggle dimensions overlay' }).click();
    await page.waitForTimeout(400);
    await expect(page.getByText('W: 6.50 m')).toBeVisible();
    await expect(page.getByText('L: 5.50 m')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '05-room-dimension-overlay.png') });

    // 6. Add West Wall Door & East Wall Window + focus & show East/West views
    await page.getByRole('tab', { name: 'Inventory' }).click();
    await page.getByLabel('Target wall for new opening').selectOption('west');
    await page.getByRole('button', { name: 'Door', exact: true }).click();
    await page.waitForTimeout(600);
    await expect(page.getByRole('heading', { name: 'West Door' })).toBeVisible();
    // Position West Door in open NW corner (Z = 4.80 m) clear of Double Wardrobe for crisp showcase
    await page.getByLabel('Opening Position (m)').fill('0.70');
    await page.getByRole('button', { name: 'Apply Opening', exact: true }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Focus', exact: true }).click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '07-new-west-wall-door.png') });

    await page.getByLabel('Target wall for new opening').selectOption('east');
    await page.getByRole('button', { name: 'Window', exact: true }).click();
    await page.waitForTimeout(600);
    await expect(page.getByRole('heading', { name: 'East Window' })).toBeVisible();
    // Orbit around so East wall (plus West/North cutout shift) is clearly visible in Dollhouse
    await page.getByRole('button', { name: 'Focus', exact: true }).click();
    await page.waitForTimeout(1100);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '06-new-east-wall-window.png') });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '09-selected-opening-inspector.png') });

    // 7. Add a second window onto North wall (multiple openings on one wall)
    await page.getByLabel('Target wall for new opening').selectOption('north');
    await page.getByRole('button', { name: 'Window', exact: true }).click();
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: 'Fit Room', exact: true }).click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '08-multiple-openings-single-wall.png') });

    // 8. Test invalid opening overlap rejection on North Wall
    await page.getByLabel('Opening Position (m)').fill('2.08');
    await page.getByRole('button', { name: 'Apply Opening', exact: true }).click();
    await page.waitForTimeout(300);
    await expect(page.getByText(/Overlaps or is closer than/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '16-invalid-opening-overlap-rejection.png') });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    // 9. Transfer North Daylight Window + its linked curtains onto South wall!
    // First remove North Window cleanly so space on South wall / uncluttered demo is crystal clear
    await page.getByRole('button', { name: 'Remove North Window' }).click();
    await page.waitForTimeout(400);
    await page
      .locator('ul[aria-label="Architectural openings list"]')
      .getByRole('button', { name: /North Daylight Window/i })
      .first()
      .click();
    await page.waitForTimeout(700);
    await page.getByLabel('Opening Wall').selectOption('south');
    await page.getByLabel('Opening Position (m)').fill('4.20');
    await page.getByRole('button', { name: 'Apply Opening', exact: true }).click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Focus', exact: true }).click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '10-window-transferred-wall.png') });

    // Verify Window Curtains (Left) moved to South wall and oriented cleanly
    await page.getByRole('button', { name: /Window Curtains \(Left\)/i }).click();
    await page.waitForTimeout(500);
    await expect(page.getByText(/Anchored to North Daylight Window/i)).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '11-attached-curtain-repositioning.png') });

    // 10. Increase ceiling height to 3.60 m & verify Ceiling Pendant adjusts cleanly + toggle Ceiling visible
    await page.getByRole('button', { name: 'Clear selection' }).click();
    await page.getByLabel('Room Height (m)').fill('3.60');
    await page.getByRole('button', { name: 'Apply Changes', exact: true }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /Ceiling Pendant Light/i }).click();
    await expect(page.getByText('2.98 m')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '12-updated-ceiling-height-pendant.png') });

    await page.getByRole('button', { name: 'Clear selection' }).click();
    await page.getByRole('button', { name: 'Toggle ceiling' }).click();
    await page.getByRole('button', { name: 'Fit Room', exact: true }).click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '13-ceiling-enabled.png') });

    // 11. Top-Down architectural editing view
    await page.getByRole('button', { name: /Top-Down/i }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '14-top-down-architectural-editing.png') });
    await page.getByRole('button', { name: /Dollhouse/i }).click();
    await page.waitForTimeout(900);

    // 12. Invalid shrink rejection naming conflicting floor items
    await page.getByLabel('Room Width (m)').fill('2.80');
    await page.getByRole('button', { name: 'Apply Changes', exact: true }).click();
    await page.waitForTimeout(300);
    await expect(page.getByText(/exceed the proposed room boundary/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '15-invalid-shrink-rejection.png') });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    // 13. Undo / Redo across architectural height & opening commands
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.waitForTimeout(400);
    expect(await page.getByLabel('Room Height (m)').inputValue()).toBe('3.10');
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await page.waitForTimeout(400);
    expect(await page.getByLabel('Room Height (m)').inputValue()).toBe('3.60');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '17-undo-redo-restored-geometry.png') });

    // 14. Immediate reload persistence verification (width 6.50, height 3.60, 4 openings)
    await page.reload();
    await waitForSceneReady(page);
    expect(await page.getByLabel('Room Width (m)').inputValue()).toBe('6.50');
    expect(await page.getByLabel('Room Height (m)').inputValue()).toBe('3.60');
    await expect(page.getByRole('heading', { name: 'Openings (4)' })).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '18-reloaded-customized-room.png') });

    // 15. Presentation mode hides overlays, gizmos, and toolbars
    await page.getByRole('button', { name: 'Toggle dimensions overlay' }).click();
    await page.waitForTimeout(250);
    await page.getByRole('button', { name: 'Present', exact: true }).click();
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="room-viewport"] canvas');
        return el instanceof HTMLCanvasElement && el.clientWidth >= 1900;
      },
      null,
      { timeout: 10_000 },
    );
    await page.waitForTimeout(800);
    await expect(page.getByText('W: 6.50 m')).not.toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '19-fullscreen-presentation.png') });
    await page.getByRole('button', { name: /Exit Presentation/i }).click();
    await page.waitForTimeout(500);

    // 16. Responsive viewports: 1280x720, 1920x1080, 2560x1440
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '21-desktop-1920x1080.png') });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByRole('button', { name: 'Fit Room', exact: true }).click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '20-responsive-1280x720.png') });

    await page.setViewportSize({ width: 2560, height: 1440 });
    await page.getByRole('button', { name: 'Fit Room', exact: true }).click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '22-qhd-2560x1440.png') });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(failedAssets).toEqual([]);
  });
});
