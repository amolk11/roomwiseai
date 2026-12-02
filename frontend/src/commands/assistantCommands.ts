import { simulateAssistantProposal } from '../assistant/toolExecutor';
import type { AssistantProposal } from '../assistant/types';
import { cloneProjectDocument } from '../domain/projectSchema';
import type { OptimizationPreferences } from '../optimization/types';
import { buildSpatialRevisionKey } from '../spatial/analyzeRoom';
import type { SpatialAnalysisReport } from '../spatial/types';
import type { ProjectDocument } from '../types/room';
import type { CommandResult, EditorCommand } from './types';

let assistantCmdCounter = 1;

export class ApplyAssistantBatchCommand implements EditorCommand {
  readonly id = `ai-batch-${Date.now()}-${assistantCmdCounter++}`;
  readonly label: string;
  readonly timestamp = Date.now();
  private readonly proposal: AssistantProposal;
  private readonly beforeReport: SpatialAnalysisReport;
  private readonly preferences: OptimizationPreferences;
  private readonly lockedFurnitureIds: readonly string[];
  private readonly appliedProposalIds: ReadonlySet<string>;
  private beforeSnapshot: ProjectDocument | null = null;
  private afterSnapshot: ProjectDocument | null = null;

  constructor(params: {
    proposal: AssistantProposal;
    beforeReport: SpatialAnalysisReport;
    preferences: OptimizationPreferences;
    lockedFurnitureIds: readonly string[];
    appliedProposalIds: ReadonlySet<string>;
  }) {
    this.proposal = params.proposal;
    this.beforeReport = params.beforeReport;
    this.preferences = params.preferences;
    this.lockedFurnitureIds = [...params.lockedFurnitureIds];
    this.appliedProposalIds = params.appliedProposalIds;
    this.label = `AI: ${params.proposal.title}`;
  }

  execute(project: ProjectDocument): CommandResult {
    if (!this.afterSnapshot) {
      const simulated = simulateAssistantProposal({
        proposal: this.proposal,
        project,
        beforeReport: this.beforeReport,
        preferences: this.preferences,
        lockedFurnitureIds: this.lockedFurnitureIds,
        appliedProposalIds: this.appliedProposalIds,
      });

      if (!simulated.valid) {
        return {
          ok: false,
          error: simulated.error ?? 'AI proposal failed revalidation against current room state.',
          nextProject: project,
        };
      }

      if (!simulated.hasProjectMutations) {
        return { ok: true, noOp: true, nextProject: project };
      }

      const beforeRev = buildSpatialRevisionKey(project);
      const afterRev = buildSpatialRevisionKey(simulated.candidateProject);
      if (beforeRev === afterRev) {
        return { ok: true, noOp: true, nextProject: project };
      }

      this.beforeSnapshot = cloneProjectDocument(project);
      this.afterSnapshot = cloneProjectDocument(simulated.candidateProject);
    }

    return {
      ok: true,
      nextProject: cloneProjectDocument(this.afterSnapshot),
    };
  }

  undo(project: ProjectDocument): CommandResult {
    if (!this.beforeSnapshot) {
      return { ok: true, noOp: true, nextProject: project };
    }
    return {
      ok: true,
      nextProject: cloneProjectDocument(this.beforeSnapshot),
    };
  }
}
