import {
  ASSISTANT_CONTRACT_VERSION,
  type AssistantProposal,
  type AssistantRequest,
  type AssistantResponse,
  type MetricReference,
  type ProposedAction,
} from '../assistant/types';

function buildGroundedMetrics(request: AssistantRequest): MetricReference[] {
  const ctx = request.roomContext;
  const spatial = ctx.spatialReportSummary;
  const circ = spatial.circulationSummary.accessibleWalkableRatio;
  const refs: MetricReference[] = [
    {
      metricId: 'overall_score',
      label: 'Overall Spatial Score',
      objectIds: [],
      baseRevisionKey: ctx.baseRevisionKey,
      unit: 'score',
      value: spatial.overallScore,
      availability: 'available',
    },
    {
      metricId: 'blocking_collision_count',
      label: 'Blocking Collisions',
      objectIds: [],
      baseRevisionKey: ctx.baseRevisionKey,
      unit: 'count',
      value: spatial.blockingCollisionCount,
      availability: 'available',
    },
    {
      metricId: 'accessible_walkable_ratio',
      label: 'Accessible Walkable Floor',
      objectIds: spatial.doorways.map((d) => d.openingId),
      baseRevisionKey: ctx.baseRevisionKey,
      unit: '%',
      value: circ !== null ? Number((circ * 100).toFixed(1)) : null,
      availability: circ !== null ? 'available' : 'unavailable',
    },
  ];
  for (const doorway of spatial.doorways.slice(0, 3)) {
    refs.push({
      metricId: `door_clear_depth_${doorway.openingId}`,
      label: `${doorway.label} Clear Depth`,
      objectIds: [doorway.openingId],
      baseRevisionKey: ctx.baseRevisionKey,
      unit: 'm',
      value: Number(doorway.approachClearDepth.toFixed(2)),
      availability: 'available',
    });
  }
  return refs;
}

function makeProposal(
  request: AssistantRequest,
  title: string,
  summary: string,
  actions: ProposedAction[],
): AssistantProposal {
  const ctx = request.roomContext;
  return {
    proposalId: `offline-prop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    requestId: request.requestId,
    contractVersion: ASSISTANT_CONTRACT_VERSION,
    baseRevisionKey: ctx.baseRevisionKey,
    lockSignature: ctx.lockSignature,
    spatialConfigSignature: ctx.spatialConfigSignature,
    optimizationConfigSignature: ctx.optimizationConfigSignature,
    title,
    summary,
    actions,
  };
}

export function runBrowserOfflineAssistant(request: AssistantRequest): AssistantResponse {
  const ctx = request.roomContext;
  const msg = request.message.toLowerCase();
  const citedMetrics = buildGroundedMetrics(request);
  const proposals: AssistantProposal[] = [];
  let assistantMessage: string;

  const warnings = [
    {
      code: 'OFFLINE_DEMO_MODE',
      message: 'Offline Demo Mode — deterministic predefined actions.',
      severity: 'info' as const,
    },
  ];

  // 1. Explain optimization improvements if user asks why recommended layout is better
  if (msg.includes('better') || msg.includes('candidate') || msg.includes('compare') || msg.includes('improvement')) {
    if (ctx.optimizationState.recentCandidates.length > 0) {
      const top = ctx.optimizationState.recentCandidates[0]!;
      const circText =
        top.accessibleWalkableRatio !== null
          ? `${Math.round(top.accessibleWalkableRatio * 100)}% walkable floor`
          : 'N/A walkable floor';
      assistantMessage = `Observed Optimization Option #${top.rank}: composite utility ${(top.compositeUtility * 100).toFixed(0)}%, ergonomic score ${top.ergonomicScore ?? 'N/A'}/100, ${circText}. Moves: ${top.moveSummaries.slice(0, 3).join('; ') || 'No item moves.'}`;
    } else {
      assistantMessage =
        'No completed optimization candidates are available yet. Run an optimization request first so real before/after improvements can be explained.';
    }
  }
  // 2. Demonstrate invalid move rejection (routed through real toolExecutor / validateAndResolvePlacement)
  else if (msg.includes('invalid') || msg.includes('outside') || msg.includes('99')) {
    const target = ctx.furniture.find((f) => f.placementType === 'floor') ?? ctx.furniture[0];
    if (target) {
      proposals.push(
        makeProposal(
          request,
          'Invalid Out-of-Bounds Move Test',
          `Attempt to move ${target.label} to (99.0, 99.0) m to verify deterministic spatial rejection.`,
          [
            {
              type: 'move_furniture',
              furnitureId: target.id,
              target: { kind: 'explicit_position', x: 24.5, z: 24.5 },
            },
          ],
        ),
      );
      assistantMessage =
        'Prepared an out-of-bounds move proposal so the local spatial validator can demonstrate deterministic rejection.';
    } else {
      assistantMessage = 'No furniture available in the current room snapshot.';
    }
  }
  // 3. Explain spatial problems
  else if (
    msg.includes('explain') ||
    msg.includes('problem') ||
    msg.includes('issue') ||
    msg.includes('spatial')
  ) {
    const sp = ctx.spatialReportSummary;
    const violList = sp.violations
      .slice(0, 3)
      .map((v) => v.message)
      .join(' ');
    assistantMessage =
      `Observed Room Facts (${ctx.dimensions.width.toFixed(2)}×${ctx.dimensions.length.toFixed(2)} m): ` +
      `Spatial Score ${sp.overallScore}/100, ${sp.blockingCollisionCount} blocking collision(s), ` +
      `${sp.blockedDoorCount} blocked doorway(s). ${violList || 'No active spatial violations.'}`;
  }
  // 4. Optimize circulation or open space
  else if (msg.includes('optim') || msg.includes('circulat') || msg.includes('open space')) {
    const presetId = msg.includes('open space') ? 'open-space' : 'circulation';
    const presetLabel =
      presetId === 'open-space' ? 'Maximize Open Space' : 'Clear Circulation Priority';
    const bed = ctx.furniture.find(
      (f) => f.catalogId.includes('bed') || f.label.toLowerCase().includes('bed'),
    );
    const lockIds =
      bed && (msg.includes('bed') || msg.includes('keep') || msg.includes('fix')) ? [bed.id] : [];
    proposals.push(
      makeProposal(
        request,
        lockIds.length > 0 ? `Optimize ${presetLabel} (Bed Locked)` : `Optimize: ${presetLabel}`,
        lockIds.length > 0
          ? `Run ${presetLabel} optimization with ${bed!.label} locked for this run.`
          : `Run ${presetLabel} optimization.`,
        [
          {
            type: 'run_optimization',
            presetId,
            requestLockIds: lockIds,
            requireAllDoorsAccessible: true,
            prioritizeWindowWorkspace: false,
            mode: 'interactive-time-budget',
          },
        ],
      ),
    );
    assistantMessage =
      lockIds.length > 0
        ? `Interpreted request: ${presetLabel} with ${bed!.label} locked for this optimization run. Review and authorize below.`
        : `Interpreted request: ${presetLabel} optimization. Review and authorize below.`;
  }
  // 5. Move study desk near window
  else if (msg.includes('desk') && msg.includes('window')) {
    const desk = ctx.furniture.find(
      (f) => f.catalogId.includes('desk') || f.label.toLowerCase().includes('desk'),
    );
    const windowOpening = ctx.openings.find((o) => o.kind === 'window');
    if (desk && windowOpening) {
      proposals.push(
        makeProposal(
          request,
          `Move ${desk.label} Near ${windowOpening.label}`,
          `Resolve a collision-free pose for ${desk.label} near ${windowOpening.label}.`,
          [
            {
              type: 'move_furniture',
              furnitureId: desk.id,
              target: { kind: 'near_opening', openingId: windowOpening.id },
            },
          ],
        ),
      );
      assistantMessage = `Proposed moving ${desk.label} near ${windowOpening.label}. Preview or apply the validated placement below.`;
    } else {
      assistantMessage = 'Could not find both a desk and a window in the current room.';
    }
  }
  // 6. Resize room
  else if (msg.includes('resize') || msg.includes('width') || msg.includes('six') || msg.includes('6')) {
    const targetWidth = msg.includes('6') || msg.includes('six') ? 6.0 : Number((ctx.dimensions.width + 0.6).toFixed(2));
    proposals.push(
      makeProposal(
        request,
        `Resize Room Width to ${targetWidth.toFixed(1)} m`,
        `Expand room width from ${ctx.dimensions.width.toFixed(2)} m to ${targetWidth.toFixed(2)} m.`,
        [{ type: 'resize_room', width: targetWidth }],
      ),
    );
    assistantMessage = `Proposed resizing room width to ${targetWidth.toFixed(1)} m. Preview or confirm below.`;
  }
  // 7. Unsupported offline prompt
  else {
    assistantMessage =
      'Offline Demo Mode — deterministic predefined actions. Supported offline prompts: ' +
      '(1) Explain spatial problems, (2) Improve circulation without moving bed, ' +
      '(3) Move study desk near window, (4) Resize room width to 6m, ' +
      '(5) Test invalid move rejection, (6) Explain why the recommended layout is better.';
  }

  return {
    requestId: request.requestId,
    contractVersion: ASSISTANT_CONTRACT_VERSION,
    baseRevisionKey: ctx.baseRevisionKey,
    modeUsed: 'offline-demo',
    assistantMessage,
    citedMetrics,
    proposals,
    warnings,
    usage: null,
  };
}
