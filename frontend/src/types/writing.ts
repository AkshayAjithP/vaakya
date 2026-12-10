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
  | 'translate'
  | 'history'
  | 'saved'
  | 'preferences'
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
