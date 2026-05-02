export interface User {
  id: number;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  plan: string;
  status?: string;
  created_at: string;
  updated_at?: string;
}

export interface ApiKey {
  id: number;
  name: string;
  masked: string;
  key_prefix: string;
  last_used_at: string | null;
  created_at: string;
}

export interface CreatedApiKey extends ApiKey {
  key: string; // plain text returned only once
}

export interface UsageDaily {
  date: string;
  requests: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
}

export interface UsageSummary {
  total_requests: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
}

export interface UsageResponse {
  summary: UsageSummary;
  daily: UsageDaily[];
}

export interface ApiError {
  code: string;
  message: string;
}

export interface ApiEnvelope<T> {
  data: T | null;
  error: ApiError | null;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface RegisterCodeResponse {
  ttl: number;
  dev_code?: string;
}

// -----------------------------
// CLI Authorization (Wave 2)
// -----------------------------

export type CliAuthStatus =
  | 'pending'
  | 'approved'
  | 'denied'
  | 'expired'
  | 'consumed';

export interface CliAuthDescribeResponse {
  user_code: string;
  device_name: string;
  client_version: string;
  status: CliAuthStatus;
  expires_at: string;
  created_at: string;
}

export interface CliAuthApproveResponse {
  user_code: string;
  status: CliAuthStatus;
}

export type CliAuthDecision = 'approve' | 'deny';

// -----------------------------
// Devices (Wave 3)
// -----------------------------

export interface Device {
  id: number;
  device_name: string;
  last_ip: string | null;
  last_used_at: string | null;
  created_at: string;
}

export interface DeviceQuota {
  used: number;
  max: number;
}

// Re-export admin types
export * from './admin';
