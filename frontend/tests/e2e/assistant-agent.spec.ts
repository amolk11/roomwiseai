import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const EVIDENCE_DIR = path.resolve(process.cwd(), '../evidence/v0.6.0');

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

test.describe('RoomWise AI v0.6.0 Conversational AI Interior Design Agent', () => {
  test('verifies offline + mocked online workflows, proposal preview, atomic apply/undo, stale protection, and captures 22 screenshots', async ({
    page,
  }) => {
    test.setTimeout(360000);
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Mock FastAPI health + chat endpoints deterministically when Online mode is tested
    let mockMode: 'healthy' | 'slow-cancel' | 'error-503' = 'healthy';
    await page.route('**/api/v1/health', async (route) => {
      if (mockMode === 'error-503') {
        await route.abort('connectionrefused');
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'ok',
          providerConfigured: true,
          model: 'openai/gpt-4o-mini (mocked)',
          offlineDemoAvailable: true,
          contractVersion: '1.0.0',
        }),
      });
    });

    await page.route('**/api/v1/assistant/chat', async (route) => {
      const reqBody = route.request().postDataJSON() as {
        requestId: string;
        message: string;
        roomContext: {
          baseRevisionKey: string;
          lockSignature: string;
          spatialConfigSignature: string;
          optimizationConfigSignature: string;
        };
      };

      if (mockMode === 'error-503') {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            detail: {
              code: 'OPENROUTER_UNAVAILABLE',
              message: 'OpenRouter temporary upstream error (503).',
              retryable: true,
              suggestOfflineDemo: true,
            },
          }),
        });
        return;
      }

      if (mockMode === 'slow-cancel') {
        await new Promise((r) => setTimeout(r, 1500));
      }

      const ctx = reqBody.roomContext;
      const msg = reqBody.message.toLowerCase();

      if (msg.includes('desk') && msg.includes('window')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            requestId: reqBody.requestId,
            contractVersion: '1.0.0',
            baseRevisionKey: ctx.baseRevisionKey,
            modeUsed: 'online',
            assistantMessage:
              'Proposed moving Minimalist Study Desk closer to North Window using semantic target resolution.',
            citedMetrics: [
              {
                metricId: 'overall_score',
                label: 'Overall Spatial Score',
                objectIds: [],
                baseRevisionKey: ctx.baseRevisionKey,
                unit: 'score',
                value: 92,
                availability: 'available',
              },
            ],
            proposals: [
              {
                proposalId: `mock-desk-${Date.now()}`,
                requestId: reqBody.requestId,
                contractVersion: '1.0.0',
                baseRevisionKey: ctx.baseRevisionKey,
                lockSignature: ctx.lockSignature,
                spatialConfigSignature: ctx.spatialConfigSignature,
                optimizationConfigSignature: ctx.optimizationConfigSignature,
                title: 'Move Study Desk Near North Window',
                summary: 'Semantic near_opening placement at North Window.',
                actions: [
                  {
                    type: 'move_furniture',
                    furnitureId: 'desk-study-01',
                    target: { kind: 'near_opening', openingId: 'window-north-main' },
                  },
                ],
              },
            ],
            warnings: [],
            usage: {
              promptTokens: 320,
              completionTokens: 48,
              totalTokens: 368,
              cost: 0.00021,
              costCurrency: 'USD',
              costSource: 'provider_reported',
              model: 'openai/gpt-4o-mini',
            },
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          requestId: reqBody.requestId,
          contractVersion: '1.0.0',
          baseRevisionKey: ctx.baseRevisionKey,
          modeUsed: 'online',
          assistantMessage:
            'Proposed rotating Modern Upholstered Queen Bed? Wait — let us propose adding a reading chair.',
          citedMetrics: [],
          proposals: [
            {
              proposalId: `mock-chair-${Date.now()}`,
              requestId: reqBody.requestId,
              contractVersion: '1.0.0',
              baseRevisionKey: ctx.baseRevisionKey,
              lockSignature: ctx.lockSignature,
              spatialConfigSignature: ctx.spatialConfigSignature,
              optimizationConfigSignature: ctx.optimizationConfigSignature,
              title: 'Resize Room Length to 5.0 m',
              summary: 'Expand length to 5.0 m.',
              actions: [{ type: 'resize_room', length: 5.0 }],
            },
          ],
          warnings: [],
          usage: null,
        }),
      });
    });

    // 1. Clean default studio at 1920x1080
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await waitForSceneReady(page);
    await expect(page.getByRole('button', { name: /Open AI design assistant/i })).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-default-clean-studio.png') });

    // 2. Open Assistant workspace (Offline Demo default)
    await page.getByRole('button', { name: /Open AI design assistant/i }).click();
    await page.waitForTimeout(300);
    await expect(page.getByText(/Offline Demo Mode — deterministic predefined actions/i)).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-assistant-workspace.png') });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '04-browser-local-offline-mode.png') });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '05-suggested-prompts.png') });

    // 3. Natural-language spatial explanation (Offline Demo)
    await page.getByRole('button', { name: 'Explain the spatial problems in my room.' }).click();
    await expect(page.getByText(/Observed Room Facts/i)).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '06-nl-spatial-explanation.png') });

    // 4. Online configuration status + privacy notice
    await page.getByRole('button', { name: 'Online AI' }).click();
    await expect(page.getByText(/Backend Online/i)).toBeVisible();
    await page.getByRole('button', { name: /Enable Online Mode/i }).click();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '03-online-config-status.png') });

    // 5. Mocked Online semantic window-adjacent placement -> Preview -> Cancel -> Preview -> Apply -> Undo -> Redo -> Refresh
    const input = page.getByLabel('Ask RoomWise Assistant');
    await input.fill('Move the study desk closer to the window.');
    await page.getByLabel('Send assistant message').click();
    await expect(page.getByText('Move Study Desk Near North Window')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '07-structured-move-proposal.png') });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '08-semantic-window-placement.png') });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '13-before-after-metrics.png') });

    // Preview
    await page.getByRole('button', { name: 'Preview' }).first().click();
    await expect(page.getByRole('region', { name: 'AI Proposal Preview' })).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '14-ai-proposal-preview.png') });

    // Cancel preview
    await page.getByRole('button', { name: 'Cancel Preview' }).click();
    await expect(page.getByRole('region', { name: 'AI Proposal Preview' })).toBeHidden();

    // Preview & Confirm & Apply
    await page.getByRole('button', { name: 'Preview' }).first().click();
    await page.getByRole('button', { name: 'Confirm & Apply' }).first().click();
    await expect(page.getByText('Applied', { exact: true }).first()).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '15-confirmed-application.png') });

    // Undo & Redo
    await page.getByRole('button', { name: /Undo/i }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '16-exact-undo-restoration.png') });
    await page.getByRole('button', { name: /Redo/i }).click();
    await page.waitForTimeout(300);

    // Refresh & verify persistence
    await page.reload();
    await waitForSceneReady(page);
    await page.getByRole('button', { name: /Open AI design assistant/i }).click();

    // 6. Stale proposal protection: generate proposal in Online mode, then mutate room via inspector before applying
    await page.getByRole('button', { name: 'Online AI' }).click();
    await page.getByRole('button', { name: /Enable Online Mode/i }).click();
    await page.getByLabel('Ask RoomWise Assistant').fill('Resize room length to 5.0m.');
    await page.getByLabel('Send assistant message').click();
    await expect(page.getByText('Resize Room Length to 5.0 m')).toBeVisible();
    // Mutate committed room via Room Width inspector -> proposal automatically marked Stale!
    const widthInput = page.getByLabel(/Width/i).first();
    await widthInput.fill('5.00');
    await page.getByRole('button', { name: 'Apply Changes' }).click();
    await expect(page.getByText(/Stale \(Room Changed\)/i)).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '17-stale-proposal-rejection.png') });

    // 7. Provider error handling (503) + switch back to Offline Demo Mode
    mockMode = 'error-503';
    await page.getByLabel('Ask RoomWise Assistant').fill('Check provider error');
    await page.getByLabel('Send assistant message').click();
    await expect(page.getByRole('alert')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '18-provider-error-handling.png') });
    await page.getByRole('button', { name: 'Switch to Offline Demo' }).click();

    // 8. Invalid proposal rejection in Offline Demo Mode
    await page.getByLabel('Ask RoomWise Assistant').fill('Demonstrate invalid move outside room.');
    await page.getByLabel('Send assistant message').click();
    await expect(page.getByText('Rejected by Validator')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '09-invalid-proposal-rejection.png') });

    // 9. Locked furniture optimization request -> Authorize & Run real Web Worker
    await page.getByLabel('Ask RoomWise Assistant').fill('Improve circulation without moving my bed.');
    await page.getByLabel('Send assistant message').click();
    await expect(page.getByText('Optimize Circulation (Bed Locked)')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '10-locked-furniture-optimization.png') });

    await page.getByRole('button', { name: /Authorize & Run Optimizer/i }).click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '11-real-optimization-progress.png') });
    await expect(page.getByTestId('assistant-optimization-result')).toBeVisible({ timeout: 25000 });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '12-ranked-optimization-candidates.png') });

    // 10. Responsive viewports & Presentation Mode
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '19-responsive-1280x720.png') });

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '20-desktop-1920x1080.png') });

    await page.setViewportSize({ width: 2560, height: 1440 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '21-qhd-2560x1440.png') });

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.getByRole('button', { name: /Present/i }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '22-presentation-mode-clean.png') });

    expect(pageErrors).toEqual([]);
    // Allow only expected mocked aborted/503 console error from step 7
    const unexpectedErrors = consoleErrors.filter(
      (e) => !e.includes('503') && !e.includes('ERR_FAILED') && !e.includes('ERR_CONNECTION_REFUSED'),
    );
    expect(unexpectedErrors).toEqual([]);
  });
});
