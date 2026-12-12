export type ToneId =
  | 'natural'
  | 'simple'
  | 'polite'
  | 'professional'
  | 'formal'
  | 'casual'
  | 'concise'
  | 'friendly';

export interface ToneDefinition {
  id: ToneId;
  label: string;
  description: string;
}

export interface ToneRewriteResult {
  tone: ToneId;
  label: string;
  description: string;
  corrected_text: string;
}

export interface CorrectionRequest {
  text: string;
  tones: ToneId[];
}

export interface UsageMetadata {
  generation_id?: string | null;
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  total_tokens?: number | null;
  cost?: number | null;
}

export interface CorrectionResponse {
  original_text: string;
  grammar_only: string;
  tone_results: ToneRewriteResult[];
  model_used: string;
  is_mock: boolean;
  usage?: UsageMetadata | null;
}

export interface HealthResponse {
  status: string;
  app_name: string;
  version: string;
  mode: string;
}

export type TransformationOperation =
  | 'rephrase'
  | 'shorten'
  | 'expand'
  | 'improve_clarity'
  | 'custom';

export type WorkspaceMode = 'grammar' | TransformationOperation;

export interface TransformationRequest {
  text: string;
  operation: TransformationOperation;
  instructions?: string;
}

export interface TransformationItem {
  id: string;
  text: string;
}

export interface TransformationResponse {
  original_text: string;
  operation: TransformationOperation;
  results: TransformationItem[];
  model_used: string;
  is_mock: boolean;
  usage?: UsageMetadata | null;
}

export interface ExplanationRequest {
  original_text: string;
  corrected_text: string;
}

export interface ExplanationItem {
  original: string;
  corrected: string;
  category: string;
  explanation: string;
  rule?: string | null;
}

export interface ExplanationResponse {
  original_text: string;
  corrected_text: string;
  explanations: ExplanationItem[];
  model_used: string;
  is_mock: boolean;
  usage?: UsageMetadata | null;
}

export type AppPage =
  | 'studio'
  | 'email'
  | 'smart-reply'
  | 'tone-analyzer'
  | 'translate'
  | 'history'
  | 'saved'
  | 'preferences'
  | 'admin'
  | 'about';

export type TargetLanguage =
  | 'english'
  | 'malayalam'
  | 'hindi'
  | 'marathi'
  | 'manglish';

export interface TranslationRequest {
  text: string;
  target_language: TargetLanguage;
}

export interface TranslationResponse {
  original_text: string;
  detected_source_language: string;
  target_language: TargetLanguage;
  translated_text: string;
  model_used: string;
  is_mock: boolean;
  usage?: UsageMetadata | null;
}

export type EmailTone = 'professional' | 'formal' | 'friendly' | 'polite' | 'concise';

export interface EmailGenerateRequest {
  topic: string;
  key_points: string;
  tone: EmailTone;
}

export interface EmailGenerateResponse {
  subject: string;
  body: string;
  tone: EmailTone;
  model_used: string;
  is_mock: boolean;
  usage?: UsageMetadata | null;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  role?: 'user' | 'admin';
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  user: User;
  message: string;
}

export interface HistoryEntry {
  id: string;
  record_type: 'correction' | 'transformation';
  operation: string;
  original_text: string;
  grammar_only?: string | null;
  selected_tones?: string[] | null;
  tone_results?: ToneRewriteResult[] | null;
  corrected_text?: string | null;
  instructions?: string | null;
  results?: Array<Record<string, unknown>> | null;
  model_used: string;
  is_mock: boolean;
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  total_tokens?: number | null;
  cost?: number | null;
  created_at: string;
}

export interface HistoryListResponse {
  items: HistoryEntry[];
  total: number;
}

export interface SavedResult {
  id: string;
  source_type: string;
  title: string;
  original_text: string;
  result_text: string;
  tone?: string | null;
  model_used?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SavedResultCreate {
  source_type: string;
  title: string;
  original_text: string;
  result_text: string;
  tone?: string | null;
  model_used?: string | null;
}

export interface SavedResultListResponse {
  items: SavedResult[];
  total: number;
}

export interface UserPreferences {
  preferred_tones: ToneId[];
  default_mode: WorkspaceMode;
  preferred_model?: string | null;
  auto_explain: boolean;
  compact_view: boolean;
  updated_at: string;
}

export type UserPreferenceUpdate = Omit<UserPreferences, 'updated_at'>;

export interface UsageRecord {
  id: string;
  operation: string;
  model_used: string;
  is_mock: boolean;
  generation_id?: string | null;
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  total_tokens?: number | null;
  cost?: number | null;
  created_at: string;
}

export interface UsageSummary {
  total_requests: number;
  total_prompt_tokens: number;
  total_completion_tokens: number;
  total_tokens: number;
  total_known_cost?: number | null;
  records: UsageRecord[];
}

export type ReplyTone =
  | 'professional'
  | 'formal'
  | 'friendly'
  | 'polite'
  | 'casual'
  | 'confident'
  | 'diplomatic'
  | 'concise';

export interface SmartReplyRequest {
  incoming_message: string;
  intended_reply?: string | null;
  key_points: string[];
  tone: ReplyTone;
}

export interface SmartReplyResponse {
  reply: string;
  needs_clarification: boolean;
  clarification_note?: string | null;
  tone: ReplyTone;
  model_used: string;
  is_mock: boolean;
  usage?: UsageMetadata | null;
}

export interface ApprovedUserItem {
  id: string;
  email: string;
  is_active: boolean;
  is_admin: boolean;
  notes?: string | null;
  added_by_email?: string | null;
  is_bootstrap_admin: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApprovedUserListResponse {
  items: ApprovedUserItem[];
  total: number;
}

export interface ApprovedUserCreatePayload {
  email: string;
  is_admin: boolean;
  notes?: string | null;
}

export interface ApprovedUserUpdatePayload {
  is_active?: boolean;
  is_admin?: boolean;
  notes?: string | null;
}

export interface AuthAuditLogItem {
  id: string;
  email: string;
  event_type: string;
  detail?: string | null;
  ip_address?: string | null;
  created_at: string;
}

export interface AuthAuditLogListResponse {
  items: AuthAuditLogItem[];
  total: number;
}

export interface AdminSummary {
  total_approved: number;
  active_users: number;
  disabled_users: number;
  administrators: number;
  recent_logins_24h: number;
}

export interface AIModelUserItem {
  id: string;
  model_id: string;
  display_name: string;
  provider: string;
  description?: string | null;
  is_default: boolean;
  sort_order: number;
}

export interface AIModelUserListResponse {
  items: AIModelUserItem[];
  effective_model_id: string;
  preferred_model_id?: string | null;
  default_model_id: string;
}

export interface AIModelAdminItem extends AIModelUserItem {
  is_enabled: boolean;
  created_by_email?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AIModelAdminListResponse {
  items: AIModelAdminItem[];
  total: number;
}

export interface AIModelCreatePayload {
  model_id: string;
  display_name: string;
  provider: string;
  description?: string | null;
  is_enabled: boolean;
  is_default: boolean;
  sort_order: number;
}

export interface AIModelUpdatePayload {
  display_name?: string;
  provider?: string;
  description?: string | null;
  is_enabled?: boolean;
  is_default?: boolean;
  sort_order?: number;
}

export type AccessRequestStatus = 'pending' | 'approved' | 'rejected';

export interface AccessRequestItem {
  id: string;
  email: string;
  status: AccessRequestStatus;
  requested_at: string;
  reviewed_at?: string | null;
  reviewed_by_email?: string | null;
  rejection_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AccessRequestListResponse {
  items: AccessRequestItem[];
  total: number;
  pending_count: number;
}

export interface AccessRequestSubmitResponse {
  message: string;
}

export type ToneAnalysisLabel =
  | 'professional'
  | 'formal'
  | 'casual'
  | 'friendly'
  | 'diplomatic'
  | 'assertive'
  | 'persuasive'
  | 'direct'
  | 'sarcastic'
  | 'neutral';

export type EmotionAnalysisLabel =
  | 'frustration'
  | 'happiness'
  | 'sadness'
  | 'disappointment'
  | 'excitement'
  | 'concern'
  | 'anger'
  | 'confidence'
  | 'neutral';

export type AnalysisConfidenceLevel = 'low' | 'medium' | 'high';
export type EmotionIntensityLevel = 'subtle' | 'moderate' | 'strong';
export type ContextSufficiency = 'sufficient' | 'limited';
export type PolitenessLevel = 'low' | 'moderate' | 'high';
export type ProfessionalismLevel = 'low' | 'moderate' | 'high';
export type AssertivenessLevel = 'passive' | 'balanced' | 'assertive' | 'aggressive';
export type ClarityLevel = 'unclear' | 'moderate' | 'clear';
export type ConcisenessLevel = 'verbose' | 'balanced' | 'concise';

export interface ToneAssessment {
  tone: ToneAnalysisLabel;
  confidence: AnalysisConfidenceLevel;
}

export interface EmotionalSignalItem {
  emotion: EmotionAnalysisLabel;
  intensity: EmotionIntensityLevel;
  confidence: AnalysisConfidenceLevel;
  evidence?: string | null;
}

export interface QualityMetricAssessment<TLevel extends string> {
  level: TLevel;
  note: string;
}

export interface CommunicationQuality {
  politeness: QualityMetricAssessment<PolitenessLevel>;
  professionalism: QualityMetricAssessment<ProfessionalismLevel>;
  assertiveness: QualityMetricAssessment<AssertivenessLevel>;
  clarity: QualityMetricAssessment<ClarityLevel>;
  conciseness: QualityMetricAssessment<ConcisenessLevel>;
}

export interface RecipientPerception {
  likely_interpretation: string;
  potential_risks: string[];
  context_sufficiency: ContextSufficiency;
  uncertainty_note?: string | null;
}

export interface EvidencePhrase {
  phrase: string;
  signal: string;
  explanation: string;
}

export interface ToneAnalysisRequest {
  text: string;
  context?: string | null;
}

export interface ToneAnalysisResponse {
  original_text: string;
  summary: string;
  primary_tone: ToneAssessment;
  secondary_tones: ToneAssessment[];
  emotional_signals: EmotionalSignalItem[];
  communication_quality: CommunicationQuality;
  recipient_perception: RecipientPerception;
  evidence_phrases: EvidencePhrase[];
  improvement_suggestions: string[];
  suggested_alternative?: string | null;
  model_used: string;
  is_mock: boolean;
  usage?: UsageMetadata | null;
}
