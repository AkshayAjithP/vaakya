import type {
  AccessRequestItem,
  AccessRequestListResponse,
  AccessRequestStatus,
  AccessRequestSubmitResponse,
  AdminSummary,
  AIModelAdminItem,
  AIModelAdminListResponse,
  AIModelCreatePayload,
  AIModelUpdatePayload,
  AIModelUserListResponse,
  ApprovedUserCreatePayload,
  ApprovedUserItem,
  ApprovedUserListResponse,
  ApprovedUserUpdatePayload,
  AuthAuditLogListResponse,
  AuthResponse,
  CorrectionRequest,
  CorrectionResponse,
  EmailGenerateRequest,
  EmailGenerateResponse,
  ExplanationRequest,
  ExplanationResponse,
  HealthResponse,
  HistoryEntry,
  HistoryListResponse,
  SavedResult,
  SavedResultCreate,
  SavedResultListResponse,
  SmartReplyRequest,
  SmartReplyResponse,
  ToneAnalysisRequest,
  ToneAnalysisResponse,
  TransformationRequest,
  TransformationResponse,
  TranslationRequest,
  TranslationResponse,
  UsageSummary,
  User,
  UserPreferences,
  UserPreferenceUpdate,
} from '../types/writing';

const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });

  if (!response.ok) {
    let message = 'Request failed.';
    try {
      const data = (await response.json()) as {
        detail?: string | Array<{ msg?: string }>;
      };
      if (typeof data.detail === 'string') {
        message = data.detail;
      } else if (Array.isArray(data.detail) && data.detail[0]?.msg) {
        message = data.detail[0].msg;
      }
    } catch {
      // Keep fallback message
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function checkHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/health');
}

export function correctText(payload: CorrectionRequest): Promise<CorrectionResponse> {
  return requestJson<CorrectionResponse>('/correct', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function transformText(
  payload: TransformationRequest,
): Promise<TransformationResponse> {
  return requestJson<TransformationResponse>('/transform', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function explainCorrections(
  payload: ExplanationRequest,
): Promise<ExplanationResponse> {
  return requestJson<ExplanationResponse>('/explain', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function generateEmail(
  payload: EmailGenerateRequest,
): Promise<EmailGenerateResponse> {
  return requestJson<EmailGenerateResponse>('/email/generate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function translateText(
  payload: TranslationRequest,
): Promise<TranslationResponse> {
  return requestJson<TranslationResponse>('/translate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function generateSmartReply(
  payload: SmartReplyRequest,
): Promise<SmartReplyResponse> {
  return requestJson<SmartReplyResponse>('/smart-reply', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function analyzeTone(
  payload: ToneAnalysisRequest,
): Promise<ToneAnalysisResponse> {
  return requestJson<ToneAnalysisResponse>('/analyze-tone', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getGoogleLoginUrl(): string {
  return `${API_BASE_URL}/auth/google/login`;
}

export function fetchAdminSummary(): Promise<AdminSummary> {
  return requestJson<AdminSummary>('/admin/summary');
}

export function fetchAllowlist(params: {
  search?: string;
  limit?: number;
  offset?: number;
} = {}): Promise<ApprovedUserListResponse> {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const query = qs.toString();
  return requestJson<ApprovedUserListResponse>(`/admin/allowlist${query ? `?${query}` : ''}`);
}

export function addApprovedUser(
  payload: ApprovedUserCreatePayload,
): Promise<ApprovedUserItem> {
  return requestJson<ApprovedUserItem>('/admin/allowlist', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateApprovedUser(
  entryId: string,
  payload: ApprovedUserUpdatePayload,
): Promise<ApprovedUserItem> {
  return requestJson<ApprovedUserItem>(`/admin/allowlist/${entryId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteApprovedUser(entryId: string): Promise<void> {
  return requestJson<void>(`/admin/allowlist/${entryId}`, {
    method: 'DELETE',
  });
}

export function fetchAuditLogs(params: {
  email?: string;
  event_type?: string;
  limit?: number;
  offset?: number;
} = {}): Promise<AuthAuditLogListResponse> {
  const qs = new URLSearchParams();
  if (params.email) qs.set('email', params.email);
  if (params.event_type) qs.set('event_type', params.event_type);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const query = qs.toString();
  return requestJson<AuthAuditLogListResponse>(`/admin/audit-logs${query ? `?${query}` : ''}`);
}

export function fetchAvailableModels(): Promise<AIModelUserListResponse> {
  return requestJson<AIModelUserListResponse>('/models');
}

export function fetchAdminModels(): Promise<AIModelAdminListResponse> {
  return requestJson<AIModelAdminListResponse>('/admin/models');
}

export function createAdminModel(
  payload: AIModelCreatePayload,
): Promise<AIModelAdminItem> {
  return requestJson<AIModelAdminItem>('/admin/models', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateAdminModel(
  modelId: string,
  payload: AIModelUpdatePayload,
): Promise<AIModelAdminItem> {
  return requestJson<AIModelAdminItem>(`/admin/models/${modelId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteAdminModel(modelId: string): Promise<void> {
  return requestJson<void>(`/admin/models/${modelId}`, {
    method: 'DELETE',
  });
}

export function registerUser(payload: {
  email: string;
  full_name: string;
  password: string;
}): Promise<AuthResponse> {
  return requestJson<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginUser(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return requestJson<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logoutUser(): Promise<{ message: string }> {
  return requestJson<{ message: string }>('/auth/logout', { method: 'POST' });
}

export function getCurrentUser(): Promise<User> {
  return requestJson<User>('/auth/me');
}

export function fetchHistory(params: {
  search?: string;
  operation?: string;
  sort?: 'newest' | 'oldest';
}): Promise<HistoryListResponse> {
  const query = new URLSearchParams();
  if (params.search) query.set('search', params.search);
  if (params.operation) query.set('operation', params.operation);
  if (params.sort) query.set('sort', params.sort);
  const qs = query.toString();
  return requestJson<HistoryListResponse>(`/history${qs ? `?${qs}` : ''}`);
}

export function fetchHistoryDetail(id: string): Promise<HistoryEntry> {
  return requestJson<HistoryEntry>(`/history/${id}`);
}

export function deleteHistoryRecord(id: string): Promise<void> {
  return requestJson<void>(`/history/${id}`, { method: 'DELETE' });
}

export function fetchSavedResults(search?: string): Promise<SavedResultListResponse> {
  const qs = search ? `?search=${encodeURIComponent(search)}` : '';
  return requestJson<SavedResultListResponse>(`/saved${qs}`);
}

export function createSavedResult(payload: SavedResultCreate): Promise<SavedResult> {
  return requestJson<SavedResult>('/saved', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteSavedResult(id: string): Promise<void> {
  return requestJson<void>(`/saved/${id}`, { method: 'DELETE' });
}

export function fetchPreferences(): Promise<UserPreferences> {
  return requestJson<UserPreferences>('/preferences');
}

export function updatePreferences(
  payload: UserPreferenceUpdate,
): Promise<UserPreferences> {
  return requestJson<UserPreferences>('/preferences', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function fetchUsageSummary(): Promise<UsageSummary> {
  return requestJson<UsageSummary>('/usage');
}

export function submitAccessRequest(
  email: string,
): Promise<AccessRequestSubmitResponse> {
  return requestJson<AccessRequestSubmitResponse>('/access-requests', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function fetchAdminAccessRequests(params: {
  status?: AccessRequestStatus;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<AccessRequestListResponse> {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.search) query.set('search', params.search);
  if (params.limit !== undefined) query.set('limit', String(params.limit));
  if (params.offset !== undefined) query.set('offset', String(params.offset));
  const qs = query.toString();
  return requestJson<AccessRequestListResponse>(
    `/admin/access-requests${qs ? `?${qs}` : ''}`,
  );
}

export function approveAdminAccessRequest(
  requestId: string,
): Promise<AccessRequestItem> {
  return requestJson<AccessRequestItem>(
    `/admin/access-requests/${requestId}/approve`,
    { method: 'POST' },
  );
}

export function rejectAdminAccessRequest(
  requestId: string,
  rejectionReason?: string | null,
): Promise<AccessRequestItem> {
  const trimmed = rejectionReason?.trim() || null;
  return requestJson<AccessRequestItem>(
    `/admin/access-requests/${requestId}/reject`,
    {
      method: 'POST',
      body: JSON.stringify({ rejection_reason: trimmed }),
    },
  );
}
