// Wave 3: Admin types for account pool and proxy pool management

export type AccountStatus = 'active' | 'suspended' | 'revoked' | 'cooldown';
export type AccountTier = 'max' | 'pro';

export interface ClaudeAccount {
  id: number;
  email: string;
  display_name: string | null;
  status: AccountStatus;
  tier: AccountTier;
  daily_limit: number;
  daily_used: number;
  daily_reset_at: string | null;
  last_used_at: string | null;
  last_error: string | null;
  error_count: number;
  cooldown_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateAccountPayload {
  email: string;
  session_token: string;
  display_name?: string;
  tier?: AccountTier;
  daily_limit?: number;
}

export interface UpdateAccountPayload {
  status?: AccountStatus;
  display_name?: string;
  session_token?: string;
  tier?: AccountTier;
  daily_limit?: number;
}

export interface RefreshAccountResponse {
  status: 'active' | 'revoked';
}

export type ProxyType = 'egress' | 'hop';
export type ProxyProtocol = 'http' | 'https' | 'socks5';
export type ProxyStatus = 'active' | 'suspended' | 'dead';

export interface Proxy {
  id: number;
  name: string;
  type: ProxyType;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username: string | null;
  status: ProxyStatus;
  priority: number;
  region: string | null;
  last_used_at: string | null;
  last_check_at: string | null;
  last_error: string | null;
  error_count: number;
  created_at: string;
  updated_at: string;
}

export interface CreateProxyPayload {
  name: string;
  type: ProxyType;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string;
  password?: string;
  priority?: number;
  region?: string;
}

export interface UpdateProxyPayload {
  name?: string;
  status?: ProxyStatus;
  priority?: number;
  region?: string;
  username?: string;
  password?: string;
}

export interface ProxyCheckResponse {
  reachable: boolean;
  latency_ms: number;
}

export interface AdminStats {
  accounts: {
    total: number;
    active: number;
    cooldown: number;
    suspended: number;
    revoked: number;
  };
  proxies: {
    total: number;
    active: number;
    dead: number;
  };
  today: {
    requests: number;
    success_rate: number;
    total_tokens: number;
  };
}
