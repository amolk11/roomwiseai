import { Check, Eye, X } from 'lucide-react';
import { useStudioStore } from '../state/useStudioStore';

export function PreviewBanner() {
  const optPreview = useStudioStore((s) => s.optimizationPreview);
  const assistantPreview = useStudioStore((s) => s.assistantPreview);
  const isPresentationMode = useStudioStore((s) => s.isPresentationMode);
  const applyOptimizationCandidate = useStudioStore((s) => s.applyOptimizationCandidate);
  const cancelOptimizationPreview = useStudioStore((s) => s.cancelOptimizationPreview);
  const applyAssistantProposal = useStudioStore((s) => s.applyAssistantProposal);
  const cancelAssistantPreview = useStudioStore((s) => s.cancelAssistantPreview);

  if (isPresentationMode || (!optPreview && !assistantPreview)) return null;

  if (assistantPreview) {
    const score = assistantPreview.previewReport.ergonomics.overallScore;
    return (
      <div
        role="region"
        aria-label="AI Proposal Preview"
        className="pointer-events-auto absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-500/50 bg-stone-900/95 px-3.5 py-2 text-xs text-white shadow-lg backdrop-blur-sm"
      >
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
            <Eye className="h-3 w-3" />
            Previewing AI Proposal
          </span>
          <span className="text-[11px] text-stone-200 tabular-nums">
            {assistantPreview.title}
            {score !== null ? ` · Score ${score}/100` : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => applyAssistantProposal(assistantPreview.proposalId)}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-500"
          >
            <Check className="h-3 w-3" />
            Confirm & Apply
          </button>
          <button
            type="button"
            onClick={cancelAssistantPreview}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-600 bg-stone-800 px-2.5 py-1 text-[11px] font-medium text-stone-200 transition-colors hover:bg-stone-700"
          >
            <X className="h-3 w-3" />
            Cancel Preview
          </button>
        </div>
      </div>
    );
  }

  const { candidate, previewReport } = optPreview!;
  const uPct = Math.round(candidate.utility.compositeUtility * 100);
  const score = previewReport.ergonomics.overallScore;

  return (
    <div
      role="region"
      aria-label="Optimization Candidate Preview"
      className="pointer-events-auto absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-500/50 bg-stone-900/95 px-3.5 py-2 text-xs text-white shadow-lg backdrop-blur-sm"
    >
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
          <Eye className="h-3 w-3" />
          Previewing Option #{candidate.rank}
        </span>
        <span className="text-[11px] text-stone-200 tabular-nums">
          Uncommitted · U = {uPct}%{score !== null ? ` · Score ${score}/100` : ''}
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => applyOptimizationCandidate(candidate.id)}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-500"
        >
          <Check className="h-3 w-3" />
          Apply Layout
        </button>
        <button
          type="button"
          onClick={cancelOptimizationPreview}
          className="inline-flex items-center gap-1 rounded-lg border border-stone-600 bg-stone-800 px-2.5 py-1 text-[11px] font-medium text-stone-200 transition-colors hover:bg-stone-700"
        >
          <X className="h-3 w-3" />
          Cancel Preview
        </button>
      </div>
    </div>
  );
}
