import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import type {
  AdminStats,
  ClaudeAccount,
  CreateAccountPayload,
  CreateProxyPayload,
  Proxy,
  ProxyCheckResponse,
  RefreshAccountResponse,
  UpdateAccountPayload,
  UpdateProxyPayload,
} from '../types/admin';

// -----------------------------
// Claude Accounts
// -----------------------------

export function useAccounts() {
  return useQuery<ClaudeAccount[]>({
    queryKey: ['admin', 'accounts'],
    queryFn: () =>
      apiRequest<ClaudeAccount[]>({ method: 'GET', url: '/admin/accounts' }),
  });
}

export function useCreateAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateAccountPayload) =>
      apiRequest<ClaudeAccount>({
        method: 'POST',
        url: '/admin/accounts',
        data: payload,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'accounts'] });
    },
  });
}

export function useUpdateAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: UpdateAccountPayload & { id: number }) =>
      apiRequest<ClaudeAccount>({
        method: 'PATCH',
        url: `/admin/accounts/${id}`,
        data: payload,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'accounts'] });
    },
  });
}

export function useDeleteAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest<null>({ method: 'DELETE', url: `/admin/accounts/${id}` }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'accounts'] });
    },
  });
}

export function useRefreshAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest<RefreshAccountResponse>({
        method: 'POST',
        url: `/admin/accounts/${id}/refresh`,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'accounts'] });
    },
  });
}

// -----------------------------
// Proxies
// -----------------------------

export function useProxies() {
  return useQuery<Proxy[]>({
    queryKey: ['admin', 'proxies'],
    queryFn: () =>
      apiRequest<Proxy[]>({ method: 'GET', url: '/admin/proxies' }),
  });
}

export function useCreateProxy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateProxyPayload) =>
      apiRequest<Proxy>({
        method: 'POST',
        url: '/admin/proxies',
        data: payload,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'proxies'] });
    },
  });
}

export function useUpdateProxy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: UpdateProxyPayload & { id: number }) =>
      apiRequest<Proxy>({
        method: 'PATCH',
        url: `/admin/proxies/${id}`,
        data: payload,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'proxies'] });
    },
  });
}

export function useDeleteProxy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest<null>({ method: 'DELETE', url: `/admin/proxies/${id}` }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'proxies'] });
    },
  });
}

export function useCheckProxy() {
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest<ProxyCheckResponse>({
        method: 'POST',
        url: `/admin/proxies/${id}/check`,
      }),
  });
}

// -----------------------------
// Stats
// -----------------------------

export function useAdminStats() {
  return useQuery<AdminStats>({
    queryKey: ['admin', 'stats'],
    queryFn: () =>
      apiRequest<AdminStats>({ method: 'GET', url: '/admin/stats' }),
    refetchInterval: 30_000, // Refresh every 30 seconds
  });
}
