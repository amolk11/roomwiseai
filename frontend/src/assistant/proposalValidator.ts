import type { OptimizationPreferences } from '../optimization/types';
import { buildSpatialRevisionKey } from '../spatial/analyzeRoom';
import type { ProjectDocument } from '../types/room';
import {
  buildLockSignature,
  buildOptimizationConfigSignature,
  buildSpatialConfigSignature,
} from './contextBuilder';
import { AssistantProposalSchema } from './schemas';
import type { AssistantProposal } from './types';

export interface ProposalIdentityCheckResult {
  valid: boolean;
  stale: boolean;
  reason?: string;
}

export function validateProposalIdentity(params: {
  proposal: AssistantProposal;
  project: ProjectDocument;
  preferences: OptimizationPreferences;
  lockedFurnitureIds: readonly string[];
  appliedProposalIds: ReadonlySet<string>;
}): ProposalIdentityCheckResult {
  const { proposal, project, preferences, lockedFurnitureIds, appliedProposalIds } = params;

  const parsed = AssistantProposalSchema.safeParse(proposal);
  if (!parsed.success) {
    return {
      valid: false,
      stale: false,
      reason: `Proposal schema validation failed: ${parsed.error.issues[0]?.message ?? 'Invalid structure'}`,
    };
  }

  if (appliedProposalIds.has(proposal.proposalId)) {
    return {
      valid: false,
      stale: false,
      reason: 'This proposal has already been applied.',
    };
  }

  const currentRevisionKey = buildSpatialRevisionKey(project);
  if (proposal.baseRevisionKey !== currentRevisionKey) {
    return {
      valid: false,
      stale: true,
      reason: 'Room geometry or furniture changed since this proposal was generated.',
    };
  }

  const currentLockSig = buildLockSignature(lockedFurnitureIds);
  if (proposal.lockSignature !== currentLockSig) {
    return {
      valid: false,
      stale: true,
      reason: 'Furniture locks changed since this proposal was generated.',
    };
  }

  const currentSpatialSig = buildSpatialConfigSignature();
  if (proposal.spatialConfigSignature !== currentSpatialSig) {
    return {
      valid: false,
      stale: true,
      reason: 'Spatial configuration changed since this proposal was generated.',
    };
  }

  if (proposal.optimizationConfigSignature) {
    const currentOptSig = buildOptimizationConfigSignature(preferences, lockedFurnitureIds);
    if (proposal.optimizationConfigSignature !== currentOptSig) {
      return {
        valid: false,
        stale: true,
        reason: 'Optimization preferences changed since this proposal was generated.',
      };
    }
  }

  return { valid: true, stale: false };
}
