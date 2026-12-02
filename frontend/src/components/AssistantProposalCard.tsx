import { Check, Eye, ShieldAlert, Sparkles, X } from 'lucide-react';
import type { AssistantProposalEntry } from '../state/useStudioStore';
import { useStudioStore } from '../state/useStudioStore';

interface AssistantProposalCardProps {
  entry: AssistantProposalEntry;
}

const STATUS_BADGE: Record<
  AssistantProposalEntry['status'],
  { label: string; className: string }
> = {
  proposed: { label: 'Proposed', className: 'bg-stone-100 text-stone-700' },
  validated: { label: 'Validated', className: 'bg-emerald-100 text-emerald-800' },
  validation_failed: { label: 'Rejected by Validator', className: 'bg-red-100 text-red-800' },
  previewing: { label: 'Previewing in 3D', className: 'bg-amber-100 text-amber-900' },
  confirmed: { label: 'Authorized', className: 'bg-sky-100 text-sky-800' },
  applying: { label: 'Applying…', className: 'bg-sky-100 text-sky-800' },
  applied: { label: 'Applied', className: 'bg-emerald-600 text-white' },
  rejected: { label: 'Dismissed', className: 'bg-stone-200 text-stone-600' },
  cancelled: { label: 'Cancelled', className: 'bg-stone-200 text-stone-600' },
  stale: { label: 'Stale (Room Changed)', className: 'bg-amber-100 text-amber-900' },
};

export function AssistantProposalCard({ entry }: AssistantProposalCardProps) {
  const previewAssistantProposal = useStudioStore((s) => s.previewAssistantProposal);
  const cancelAssistantPreview = useStudioStore((s) => s.cancelAssistantPreview);
  const applyAssistantProposal = useStudioStore((s) => s.applyAssistantProposal);
  const rejectAssistantProposal = useStudioStore((s) => s.rejectAssistantProposal);
  const authorizeAssistantOptimization = useStudioStore((s) => s.authorizeAssistantOptimization);

  const { proposal, status, simulation } = entry;
  const badge = STATUS_BADGE[status];
  const isOptimizationOnly =
    Boolean(simulation.optimizationIntent) && !simulation.hasProjectMutations;
  const canAct = status === 'validated' || status === 'previewing';

  const beforeScore = simulation.beforeReport.ergonomics.overallScore;
  const afterScore = simulation.afterReport.ergonomics.overallScore;
  const beforeCirc = simulation.beforeReport.circulation.accessibleWalkableRatio;
  const afterCirc = simulation.afterReport.circulation.accessibleWalkableRatio;

  return (
    <div
      data-testid={`assistant-proposal-${proposal.proposalId}`}
      className="mt-2 rounded-lg border border-stone-200 bg-white p-2.5 text-xs shadow-2xs"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="font-semibold text-stone-900">{proposal.title}</div>
        <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${badge.className}`}>
          {badge.label}
        </span>
      </div>

      <p className="mt-1 text-[11px] leading-relaxed text-stone-600">{proposal.summary}</p>

      {simulation.affectedLabels.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {simulation.affectedLabels.map((lbl) => (
            <span
              key={lbl}
              className="rounded-sm bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-700"
            >
              {lbl}
            </span>
          ))}
        </div>
      )}

      {!simulation.valid && simulation.error && (
        <div className="mt-2 flex items-start gap-1.5 rounded-md border border-red-200 bg-red-50 p-2 text-[11px] text-red-800">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{simulation.error}</span>
        </div>
      )}

      {simulation.valid && simulation.hasProjectMutations && (
        <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-md bg-stone-50 p-1.5 text-[10px] tabular-nums">
          <div>
            <span className="text-stone-500">Spatial Score:</span>{' '}
            <span className="font-semibold text-stone-900">
              {beforeScore ?? '—'} → {afterScore ?? '—'}
            </span>
          </div>
          <div>
            <span className="text-stone-500">Walkable:</span>{' '}
            <span className="font-semibold text-stone-900">
              {beforeCirc !== null ? `${Math.round(beforeCirc * 100)}%` : '—'} →{' '}
              {afterCirc !== null ? `${Math.round(afterCirc * 100)}%` : '—'}
            </span>
          </div>
        </div>
      )}

      {simulation.warnings.length > 0 && (
        <div className="mt-1.5 text-[10px] text-amber-800">{simulation.warnings.join(' ')}</div>
      )}

      {canAct && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {isOptimizationOnly ? (
            <button
              type="button"
              onClick={() => authorizeAssistantOptimization(proposal.proposalId)}
              className="inline-flex items-center gap-1 rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-amber-800"
            >
              <Sparkles className="h-3 w-3" />
              Authorize & Run Optimizer
            </button>
          ) : (
            <>
              {status === 'previewing' ? (
                <button
                  type="button"
                  onClick={cancelAssistantPreview}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-400 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                >
                  <X className="h-3 w-3" />
                  Exit Preview
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => previewAssistantProposal(proposal.proposalId)}
                  className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium text-stone-800 hover:bg-stone-50"
                >
                  <Eye className="h-3 w-3" />
                  Preview
                </button>
              )}
              <button
                type="button"
                onClick={() => applyAssistantProposal(proposal.proposalId)}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
              >
                <Check className="h-3 w-3" />
                Confirm & Apply
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => rejectAssistantProposal(proposal.proposalId)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
