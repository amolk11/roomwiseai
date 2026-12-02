import { useRef, useState, type ChangeEvent } from 'react';
import {
  Camera,
  Download,
  FilePlus2,
  FolderOpen,
  PlayCircle,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import { DEMO_SCENARIOS, type DemoScenarioSpec } from '../domain/demoScenarios';
import {
  captureViewportScreenshot,
  getProjectExportFilename,
  parseImportedProjectJson,
  serializeProjectForExport,
  triggerFileDownload,
} from '../services/projectIO';
import { useStudioStore } from '../state/useStudioStore';
import type { ProjectDocument } from '../types/room';

export function ProjectManagementPanel() {
  const project = useStudioStore((s) => s.project);
  const renameProject = useStudioStore((s) => s.renameProject);
  const createNewProject = useStudioStore((s) => s.createNewProject);
  const restoreDefaultRoom = useStudioStore((s) => s.restoreDefaultRoom);
  const saveProjectNow = useStudioStore((s) => s.saveProjectNow);
  const loadDemoScenario = useStudioStore((s) => s.loadDemoScenario);
  const loadImportedProject = useStudioStore((s) => s.loadImportedProject);
  const setEditorFeedback = useStudioStore((s) => s.setEditorFeedback);

  const [nameInput, setNameInput] = useState(project.name);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    project: ProjectDocument;
    message?: string;
  } | null>(null);
  const [pendingScenario, setPendingScenario] = useState<DemoScenarioSpec | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportJson = () => {
    const json = serializeProjectForExport(project);
    triggerFileDownload(getProjectExportFilename(project), json, 'application/json');
    setEditorFeedback({
      kind: 'info',
      message: `Exported "${project.name}" JSON cleanly.`,
    });
  };

  const handleExportPng = () => {
    const res = captureViewportScreenshot(project.name);
    if (!res.ok) {
      setEditorFeedback({
        kind: 'warning',
        message: res.error ?? 'Could not export viewport PNG.',
      });
    } else {
      setEditorFeedback({ kind: 'info', message: 'Exported viewport PNG screenshot.' });
    }
  };

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    const text = await file.text();
    const res = parseImportedProjectJson(text);
    if (!res.ok || !res.project) {
      setImportError(res.error ?? 'Invalid RoomWise JSON file.');
      setEditorFeedback({
        kind: 'error',
        message: res.error ?? 'Project import failed schema validation.',
      });
      return;
    }
    setPendingImport({ project: res.project, message: res.message });
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Project Name */}
      <section className="space-y-1.5">
        <label className="block text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
          Project Name
        </label>
        <div className="flex gap-1.5">
          <input
            type="text"
            aria-label="Project Name"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            onBlur={() => renameProject(nameInput)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') renameProject(nameInput);
            }}
            className="min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 outline-none focus:border-amber-700"
          />
          <button
            type="button"
            onClick={saveProjectNow}
            className="inline-flex items-center gap-1 rounded-md bg-stone-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-stone-800"
            title="Save project to browser local storage"
          >
            <Save className="h-3.5 w-3.5" />
            Save
          </button>
        </div>
      </section>

      {/* Export / Import / Actions */}
      <section className="space-y-1.5 border-t border-stone-200 pt-3">
        <h3 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
          <FolderOpen className="h-3.5 w-3.5" />
          <span>File & Export</span>
        </h3>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-[11px] font-medium text-stone-800 hover:bg-stone-50"
          >
            <Download className="h-3.5 w-3.5 text-amber-700" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-[11px] font-medium text-stone-800 hover:bg-stone-50"
          >
            <Upload className="h-3.5 w-3.5 text-amber-700" />
            Import JSON
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-[11px] font-medium text-stone-800 hover:bg-stone-50"
          >
            <Camera className="h-3.5 w-3.5 text-stone-600" />
            Export PNG
          </button>
          <button
            type="button"
            onClick={createNewProject}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-[11px] font-medium text-stone-800 hover:bg-stone-50"
          >
            <FilePlus2 className="h-3.5 w-3.5 text-stone-600" />
            New Room
          </button>
        </div>

        <button
          type="button"
          onClick={() => restoreDefaultRoom()}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Restore Default Bedroom
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          aria-label="Import Project JSON File"
          onChange={handleFileSelected}
          className="hidden"
        />

        {importError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 p-2 text-[11px] text-red-800"
          >
            {importError}
          </div>
        )}

        {pendingImport && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950">
            <p className="font-semibold">
              Replace current room with &ldquo;{pendingImport.project.name}&rdquo;?
            </p>
            <div className="mt-2 flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  loadImportedProject(pendingImport.project, pendingImport.message);
                  setNameInput(pendingImport.project.name);
                  setPendingImport(null);
                }}
                className="rounded-md bg-emerald-600 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-emerald-700"
              >
                Confirm Replace
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[10.5px] font-medium text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Reusable Academic Demo Scenarios */}
      <section className="space-y-2 border-t border-stone-200 pt-3">
        <h3 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
          <PlayCircle className="h-3.5 w-3.5 text-amber-700" />
          <span>Demo Scenarios</span>
        </h3>

        <div className="space-y-1.5">
          {DEMO_SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => setPendingScenario(sc)}
              className="block w-full rounded-lg border border-stone-200 bg-white p-2 text-left transition-colors hover:border-amber-600/40 hover:bg-amber-50/40"
            >
              <div className="font-semibold text-stone-900">{sc.title}</div>
              <div className="text-[10.5px] text-stone-500">{sc.subtitle}</div>
            </button>
          ))}
        </div>

        {pendingScenario && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950">
            <p className="font-semibold">Load {pendingScenario.title}?</p>
            <p className="mt-0.5 text-[10.5px] text-amber-900">
              {pendingScenario.highlights}
            </p>
            <div className="mt-2 flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  loadDemoScenario(pendingScenario.id);
                  setNameInput(pendingScenario.title);
                  setPendingScenario(null);
                }}
                className="rounded-md bg-stone-900 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-stone-800"
              >
                Load Scenario
              </button>
              <button
                type="button"
                onClick={() => setPendingScenario(null)}
                className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[10.5px] font-medium text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
