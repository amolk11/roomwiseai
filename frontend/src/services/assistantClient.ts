import {
  AssistantResponseSchema,
  BackendHealthResponseSchema,
  StructuredErrorSchema,
} from '../assistant/schemas';
import type {
  AssistantRequest,
  AssistantResponse,
  BackendHealthResponse,
  StructuredError,
} from '../assistant/types';

const DEFAULT_BACKEND_URL =
  ((import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
    ?.VITE_ASSISTANT_API_URL?.replace(/\/$/, '')) || 'http://127.0.0.1:8000';

export class AssistantClientError extends Error {
  readonly structured: StructuredError;

  constructor(structured: StructuredError) {
    super(structured.message);
    this.name = 'AssistantClientError';
    this.structured = structured;
  }
}

export async function fetchAssistantHealth(
  signal?: AbortSignal,
  baseUrl: string = DEFAULT_BACKEND_URL,
): Promise<BackendHealthResponse | null> {
  try {
    const res = await fetch(`${baseUrl}/api/v1/health`, {
      method: 'GET',
      signal,
    });
    if (!res.ok) return null;
    const json: unknown = await res.json();
    const parsed = BackendHealthResponseSchema.safeParse(json);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function sendAssistantChat(
  request: AssistantRequest,
  signal?: AbortSignal,
  baseUrl: string = DEFAULT_BACKEND_URL,
): Promise<AssistantResponse> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/v1/assistant/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Request-ID': request.requestId,
      },
      body: JSON.stringify(request),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new AssistantClientError({
        code: 'REQUEST_CANCELLED',
        message: 'Assistant request was cancelled.',
        retryable: false,
        suggestOfflineDemo: false,
      });
    }
    throw new AssistantClientError({
      code: 'BACKEND_UNREACHABLE',
      message: 'Local FastAPI assistant backend is unreachable. You can continue in Offline Demo Mode.',
      retryable: true,
      suggestOfflineDemo: true,
    });
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const detail =
      body && typeof body === 'object' && 'detail' in body
        ? (body as { detail: unknown }).detail
        : null;
    const parsedErr = StructuredErrorSchema.safeParse(detail);
    if (parsedErr.success) {
      throw new AssistantClientError(parsedErr.data);
    }
    throw new AssistantClientError({
      code: `HTTP_${response.status}`,
      message: `Assistant backend returned HTTP ${response.status}.`,
      retryable: response.status >= 500 || response.status === 429,
      suggestOfflineDemo: true,
    });
  }

  const parsed = AssistantResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new AssistantClientError({
      code: 'INVALID_BACKEND_RESPONSE',
      message: `Backend response failed contract validation: ${parsed.error.issues[0]?.message ?? 'Invalid schema'}`,
      retryable: false,
      suggestOfflineDemo: true,
    });
  }

  return parsed.data;
}
