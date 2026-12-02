# ADR-003: Conversational AI Orchestration Architecture (v0.6.0)

- **Status**: Accepted (`2026-12-02`)
- **Release Scope**: `v0.6.0 — Conversational AI Interior Design Agent`
- **Deciders**: RoomWise AI Engineering Team
- **Builds Upon**: [`ADR-002`](ADR-002-client-worker-optimization-architecture.md)

---

## 1. Context

`v0.6.0` transforms RoomWise AI into a conversational AI-powered interior design studio. Users issue natural-language requests (e.g., explaining spatial problems, optimizing circulation with locked furniture, moving a desk near a window, resizing the room, or adding openings/furniture).

This introduces two competing requirements:
1. **Strict API Credential & Security Isolation**: Calling OpenRouter from the browser would expose `OPENROUTER_API_KEY` in client bundles or network traffic, and would lack server-side rate/token/budget enforcement.
2. **Single-Source Deterministic Geometry & Optimization**: `v0.4.0` (`frontend/src/spatial/`) and `v0.5.0` (`frontend/src/optimization/`, `layoutOptimizer.worker.ts`) already implement authoritative OBB/SAT collision detection, directional clearances, `0.10 m` 4-connected BFS circulation, ergonomic scoring, and seeded simulated annealing in pure TypeScript. Duplicating this geometry in Python would cause mathematical drift and maintenance overhead.

---

## 2. Decision

Adopt a **Hybrid Intent-vs-Authority Architecture** using **Python 3.12 + FastAPI + Pydantic v2 + `pydantic-settings` + async `httpx` + OpenRouter** for conversational orchestration, paired with **TypeScript frontend semantic resolution, spatial validation, Web Worker optimization, and atomic `CommandHistory` execution**:

1. **Custom Bounded Tool-Calling Loop (`<= 200 LOC`)**:
   - Use a simple, inspectable deterministic state machine instead of LangChain or LangGraph.
   - Enforce strict per-turn budgets: `ASSISTANT_MAX_TOOL_CALLS=6`, `ASSISTANT_MAX_REPAIR_RETRIES=2`, `OPENROUTER_MAX_RETRIES=2`, `ASSISTANT_TURN_TIMEOUT_SECONDS=30`, cumulative model invocation & token caps, context size limits, and bounded concurrency.
2. **OpenRouter Chat Completions API (`POST https://openrouter.ai/api/v1/chat/completions`)**:
   - Configurable `OPENROUTER_MODEL` (no hardcoded obsolete model slug or silent paid-model switching).
   - Use `provider.require_parameters: true` when sending `tools` / `response_format` (`json_schema`, `strict: true`), with a documented tool-based structured-output fallback for models lacking native `json_schema` support.
   - Treat all LLM outputs and room/furniture labels as untrusted input.
3. **Zero Geometry Duplication**:
   - The Python backend **never** re-implements SAT, OBB, BFS, or simulated annealing.
   - Read-only backend tools (`get_room_summary`, `get_furniture_inventory`, `get_spatial_report`, `explain_spatial_violation`, `compare_layout_candidates`) query the sanitized `RoomContextSnapshot` sent with the request.
   - Mutation and optimization tools (`propose_*`, `request_layout_optimization`) emit typed **semantic proposals** (`near_opening`, `against_wall`, `near_furniture`, `relative_translation`, etc.) validated against shared Pydantic/Zod contracts.
4. **Frontend Authoritative Execution & Fully Local Offline Demo Mode**:
   - Frontend `assistant/` resolves semantic targets deterministically using `WallFrame`, `src/spatial/`, and `src/optimization/`, previews changes non-destructively via `displayedProject`, and commits atomically via `ApplyAssistantBatchCommand` (one Undo/Redo entry).
   - A mandatory **browser-local Offline Demo Mode** (`Offline Demo Mode — deterministic predefined actions`) runs the exact same frontend validation, spatial engine, and Web Worker optimizer even when FastAPI is stopped or no API key is configured.

---

## 3. Consequences & Safeguards

- **Trustworthy Grounding**: Every factual metric cited to the user is backed by `MetricReference` records verified against the committed `RoomContextSnapshot` or live TypeScript spatial/optimization results.
- **Proposal Identity & Stale Protection**: Every `AssistantProposal` carries `proposalId`, `requestId`, `contractVersion`, `baseRevisionKey`, `lockSignature`, `spatialConfigSignature`, and optional `optimizationConfigSignature`; any room edit, Undo/Redo, or lock/preference change invalidates stale proposals before preview or confirmation.
- **Scope Discipline**: No database, Redis, auth server, or public internet exposure; the unauthenticated local FastAPI service binds to `127.0.0.1` by default for local development and academic demonstration.
