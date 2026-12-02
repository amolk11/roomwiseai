import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useStudioStore } from '../state/useStudioStore';
import { AssistantProposalCard } from './AssistantProposalCard';

const EXAMPLE_PROMPTS = [
  'Explain the spatial problems in my room.',
  'Improve circulation without moving my bed.',
  'Move the study desk closer to the window.',
  'Optimize the layout for more open space.',
  'Increase the room width to 6 meters.',
  'Explain the improvements in this optimized layout.',
];

export function AssistantPanel() {
  const assistantMode = useStudioStore((s) => s.assistantMode);
  const assistantPrivacyAcknowledged = useStudioStore((s) => s.assistantPrivacyAcknowledged);
  const assistantHealth = useStudioStore((s) => s.assistantHealth);
  const assistantStatus = useStudioStore((s) => s.assistantStatus);
  const assistantError = useStudioStore((s) => s.assistantError);
  const assistantMessages = useStudioStore((s) => s.assistantMessages);
  const optimizationRunning = useStudioStore((s) => s.optimizationRunning);
  const optimizationProgress = useStudioStore((s) => s.optimizationProgress);
  const optimizationResult = useStudioStore((s) => s.optimizationResult);

  const checkAssistantHealth = useStudioStore((s) => s.checkAssistantHealth);
  const setAssistantMode = useStudioStore((s) => s.setAssistantMode);
  const acknowledgeAssistantPrivacy = useStudioStore((s) => s.acknowledgeAssistantPrivacy);
  const sendAssistantMessage = useStudioStore((s) => s.sendAssistantMessage);
  const cancelAssistantRequest = useStudioStore((s) => s.cancelAssistantRequest);
  const retryLastAssistantMessage = useStudioStore((s) => s.retryLastAssistantMessage);
  const previewOptimizationCandidate = useStudioStore((s) => s.previewOptimizationCandidate);
  const applyOptimizationCandidate = useStudioStore((s) => s.applyOptimizationCandidate);
  const openOptimizeWorkspace = useStudioStore((s) => s.openOptimizeWorkspace);

  const [input, setInput] = useState('');

  useEffect(() => {
    void checkAssistantHealth();
  }, [checkAssistantHealth]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || assistantStatus === 'loading') return;
    const text = input;
    setInput('');
    void sendAssistantMessage(text);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Mode & Provider Status Bar */}
      <div className="border-b border-stone-200 bg-white px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
            <Bot className="h-4 w-4 text-amber-700" />
            <span>Design Assistant</span>
          </div>
          <div className="flex rounded-md bg-stone-100 p-0.5 text-[10px] font-medium">
            <button
              type="button"
              onClick={() => setAssistantMode('offline-demo')}
              className={`rounded-sm px-2 py-0.5 transition-colors ${
                assistantMode === 'offline-demo'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Offline Demo
            </button>
            <button
              type="button"
              onClick={() => setAssistantMode('online')}
              className={`rounded-sm px-2 py-0.5 transition-colors ${
                assistantMode === 'online'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Online AI
            </button>
          </div>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px]">
          {assistantMode === 'offline-demo' ? (
            <span className="inline-flex items-center gap-1 rounded-sm bg-amber-50 px-1.5 py-0.5 font-medium text-amber-900">
              <WifiOff className="h-3 w-3 shrink-0" />
              Offline Demo Mode — deterministic predefined actions
            </span>
          ) : assistantHealth?.providerConfigured ? (
            <span className="inline-flex items-center gap-1 rounded-sm bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-800">
              <Wifi className="h-3 w-3 shrink-0" />
              Backend Online · {assistantHealth.model}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-sm bg-stone-100 px-1.5 py-0.5 font-medium text-stone-700">
              <WifiOff className="h-3 w-3 shrink-0" />
              {assistantHealth
                ? 'Backend up · OpenRouter key not configured'
                : 'Local backend unreachable'}
            </span>
          )}
        </div>

        {assistantMode === 'online' && !assistantPrivacyAcknowledged && (
          <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-[10.5px] text-amber-950">
            <p className="leading-relaxed">
              Online mode sends your chat messages and current room layout metadata (dimensions,
              openings, furniture labels, and spatial metrics) to the local FastAPI backend and
              configured OpenRouter provider.
            </p>
            <button
              type="button"
              onClick={acknowledgeAssistantPrivacy}
              className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-amber-800 px-2 py-1 text-[10px] font-semibold text-white hover:bg-amber-900"
            >
              <ShieldCheck className="h-3 w-3" />
              Enable Online Mode
            </button>
          </div>
        )}
      </div>

      {/* Conversation Thread */}
      <div className="flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
        {assistantMessages.length === 0 && (
          <div className="space-y-2">
            <p className="text-[11px] leading-relaxed text-stone-600">
              Ask about spatial issues, move furniture using room landmarks, resize the room, or
              launch constrained layout optimization.
            </p>
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                Suggested Prompts
              </div>
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendAssistantMessage(prompt)}
                  className="block w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-left text-[11px] text-stone-700 transition-colors hover:border-amber-600/40 hover:bg-amber-50/40 hover:text-stone-900"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {assistantMessages.map((msg) => (
          <div
            key={msg.id}
            className={`rounded-xl px-2.5 py-2 text-xs ${
              msg.role === 'user'
                ? 'ml-4 bg-stone-900 text-stone-100'
                : 'mr-1 border border-stone-200 bg-[#faf8f5] text-stone-800'
            }`}
          >
            <div className="whitespace-pre-wrap text-[11.5px] leading-relaxed">{msg.content}</div>

            {msg.citedMetrics && msg.citedMetrics.length > 0 && (
              <div className="mt-2 grid grid-cols-2 gap-1">
                {msg.citedMetrics.slice(0, 4).map((m) => (
                  <div
                    key={m.metricId}
                    className="rounded-md border border-stone-200 bg-white px-2 py-1 text-[10px]"
                  >
                    <div className="truncate text-stone-500">{m.label}</div>
                    <div className="font-semibold text-stone-900 tabular-nums">
                      {m.value !== null ? `${m.value} ${m.unit}` : 'Unavailable'}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {msg.proposals?.map((entry) => (
              <AssistantProposalCard key={entry.proposal.proposalId} entry={entry} />
            ))}

            {msg.usage && msg.usage.totalTokens !== null && (
              <div className="mt-1.5 text-[9.5px] text-stone-400 tabular-nums">
                Tokens: {msg.usage.totalTokens}
                {msg.usage.cost !== null && msg.usage.costCurrency
                  ? ` · ${msg.usage.cost.toFixed(5)} ${msg.usage.costCurrency} (provider-reported)`
                  : ''}
              </div>
            )}
          </div>
        ))}

        {/* Live Web Worker Optimization Progress / Results Surface inside Assistant */}
        {optimizationRunning && optimizationProgress && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950">
            <div className="flex items-center justify-between font-semibold">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5" />
                Optimizing Layout…
              </span>
              <span className="tabular-nums">
                {optimizationProgress.evaluatedCount} / {optimizationProgress.maxEvaluations}
              </span>
            </div>
          </div>
        )}

        {!optimizationRunning && optimizationResult && (
          <div
            data-testid="assistant-optimization-result"
            className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-[11px]"
          >
            <div className="flex items-center justify-between font-semibold text-emerald-900">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {optimizationResult.recommendations.length > 0
                  ? `Computed ${optimizationResult.recommendations.length} Option(s)`
                  : optimizationResult.status.replaceAll('_', ' ')}
              </span>
              <button
                type="button"
                onClick={openOptimizeWorkspace}
                className="text-[10px] font-medium underline hover:text-emerald-700"
              >
                Full Details
              </button>
            </div>
            {optimizationResult.recommendations.length === 0 ? (
              <p className="mt-1 text-[10.5px] text-stone-700">{optimizationResult.message}</p>
            ) : (
              <div className="mt-1.5 space-y-1">
                {optimizationResult.recommendations.slice(0, 2).map((cand) => (
                  <div
                    key={cand.id}
                    className="flex items-center justify-between gap-2 rounded-md bg-white px-2 py-1 text-[10.5px]"
                  >
                    <span className="font-medium text-stone-800 tabular-nums">
                      Option #{cand.rank} · U={Math.round(cand.utility.compositeUtility * 100)}%
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => previewOptimizationCandidate(cand.id)}
                        className="rounded-sm border border-stone-200 px-1.5 py-0.5 text-[10px] font-medium hover:bg-stone-50"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => applyOptimizationCandidate(cand.id)}
                        className="rounded-sm bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {assistantStatus === 'error' && assistantError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-900"
          >
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{assistantError.message}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {assistantError.retryable && (
                <button
                  type="button"
                  onClick={() => void retryLastAssistantMessage()}
                  className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-2 py-1 text-[10px] font-medium text-red-800 hover:bg-red-100"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              )}
              {assistantError.suggestOfflineDemo && assistantMode === 'online' && (
                <button
                  type="button"
                  onClick={() => setAssistantMode('offline-demo')}
                  className="inline-flex items-center gap-1 rounded-md bg-stone-900 px-2 py-1 text-[10px] font-semibold text-white hover:bg-stone-800"
                >
                  Switch to Offline Demo
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Input Bar */}
      <form onSubmit={handleSubmit} className="border-t border-stone-200 bg-white p-2.5">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            aria-label="Ask RoomWise Assistant"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about your room or request a layout change…"
            maxLength={2000}
            className="min-w-0 flex-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs text-stone-900 outline-none focus:border-amber-700"
          />
          {assistantStatus === 'loading' ? (
            <button
              type="button"
              onClick={cancelAssistantRequest}
              aria-label="Cancel assistant request"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              <Square className="h-3 w-3" />
              Cancel
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send assistant message"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="h-3 w-3" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
