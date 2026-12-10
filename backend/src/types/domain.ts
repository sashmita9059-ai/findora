export type UserRole = 'student' | 'admin' | 'staff';

export type RecoveryStatus =
  | 'report_submitted'
  | 'ai_analysis_in_progress'
  | 'potential_match_found'
  | 'no_match_found'
  | 'ownership_verification_pending'
  | 'verification_successful'
  | 'verification_failed'
  | 'admin_review_required'
  | 'claim_rejected'
  | 'awaiting_collection'
  | 'item_recovered'
  | 'closed';

export type ConfidenceTier = 'high' | 'medium' | 'low';

export interface MatchingWeights {
  image: number;
  description: number;
  category: number;
  location: number;
  time: number;
  characteristics: number;
}

export interface ImageAnalysisOutput {
  provider: string;
  mode: 'cloud-vision' | 'local-vision-fallback';
  probableCategory: string;
  detectedObject: string;
  primaryColor: string;
  secondaryColors: string[];
  shape: string;
  patterns: string;
  visibleFeatures: string[];
  generatedDescription: string;
  embedding: number[];
  confidence: number;
  rawResponse?: Record<string, unknown>;
}

export interface ReportStructuredData {
  normalizedName: string;
  inferredCategorySlug: string;
  keywords: string[];
  colors: string[];
  brandsOrModels: string[];
  materials: string[];
  campusZone: string;
  missingInformation: string[];
  summary: string;
}

export interface AgentResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}
