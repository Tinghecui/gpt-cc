import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { apiRequest } from './client';
import type {
  ApiKey,
  AuthResponse,
  CliAuthApproveResponse,
  CliAuthDecision,
  CliAuthDescribeResponse,
  CreatedApiKey,
  Device,
  DeviceQuota,
  RegisterCodeResponse,
  UsageResponse,
  User,
} from '../types';

// -----------------------------
// Auth
// -----------------------------

export function useRegisterEmailCode() {
  return useMutation({
    mutationFn: (email: string) =>
      apiRequest<RegisterCodeResponse>({
        method: 'POST',
        url: '/auth/register/email-code',
        data: { email },
      }),
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: (payload: { email: string; code: string; password: string }) =>
      apiRequest<AuthResponse>({
        method: 'POST',
        url: '/auth/register',
        data: payload,
      }),
  });
}

export function useLogin() {
  return useMutation({
    mutationFn: (payload: { email: string; password: string }) =>
      apiRequest<AuthResponse>({
        method: 'POST',
        url: '/auth/login',
        data: payload,
      }),
  });
}

export function useLogoutApi() {
  return useMutation({
    mutationFn: () =>
      apiRequest<null>({
        method: 'POST',
        url: '/auth/logout',
      }),
  });
}

// -----------------------------
// Profile
// -----------------------------

export function useMe(options?: Omit<UseQueryOptions<User>, 'queryKey' | 'queryFn'>) {
  return useQuery<User>({
    queryKey: ['me'],
    queryFn: () => apiRequest<User>({ method: 'GET', url: '/app/me' }),
    ...options,
  });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { display_name?: string; avatar_url?: string }) =>
      apiRequest<User>({ method: 'PATCH', url: '/app/me', data: payload }),
    onSuccess: (user) => {
      qc.setQueryData(['me'], user);
    },
  });
}

// -----------------------------
// API Keys
// -----------------------------

export function useApiKeys() {
  return useQuery<ApiKey[]>({
    queryKey: ['api-keys'],
    queryFn: () => apiRequest<ApiKey[]>({ method: 'GET', url: '/app/api-keys' }),
  });
}

export function useCreateApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      apiRequest<CreatedApiKey>({
        method: 'POST',
        url: '/app/api-keys',
        data: { name },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['api-keys'] });
    },
  });
}

export function useDeleteApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest<null>({ method: 'DELETE', url: `/app/api-keys/${id}` }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['api-keys'] });
    },
  });
}

// -----------------------------
// Usage
// -----------------------------

export function useUsage(period: '7d' | '30d' | 'today' = '7d') {
  return useQuery<UsageResponse>({
    queryKey: ['usage', period],
    queryFn: () =>
      apiRequest<UsageResponse>({
        method: 'GET',
        url: `/app/usage/me?period=${period}`,
      }),
  });
}

// -----------------------------
// CLI Authorization (Wave 2)
// -----------------------------

/**
 * Describe a CLI auth session by user_code. Polls every 3s while status is
 * 'pending'; stops polling when the status reaches a terminal state
 * (approved / denied / expired / consumed) or on error.
 */
export function useCliAuthDescribe(userCode: string | null | undefined) {
  return useQuery<CliAuthDescribeResponse>({
    queryKey: ['cli_auth_describe', userCode],
    queryFn: () =>
      apiRequest<CliAuthDescribeResponse>({
        method: 'POST',
        url: '/cli/auth/describe',
        data: { user_code: userCode },
      }),
    enabled: !!userCode,
    refetchInterval: (query) =>
      query.state.data?.status === 'pending' ? 3000 : false,
    refetchIntervalInBackground: false,
    retry: false,
  });
}

/**
 * Approve or deny a CLI auth session. Requires Bearer JWT.
 */
export function useCliAuthApprove() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { user_code: string; decision: CliAuthDecision }) =>
      apiRequest<CliAuthApproveResponse>({
        method: 'POST',
        url: '/cli/auth/approve',
        data: payload,
      }),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({
        queryKey: ['cli_auth_describe', variables.user_code],
      });
    },
  });
}

// -----------------------------
// Devices (Wave 3)
// -----------------------------

export function useDevices() {
  return useQuery<Device[]>({
    queryKey: ['devices'],
    queryFn: () => apiRequest<Device[]>({ method: 'GET', url: '/app/devices' }),
  });
}

export function useDeviceQuota() {
  return useQuery<DeviceQuota>({
    queryKey: ['device-quota'],
    queryFn: () =>
      apiRequest<DeviceQuota>({ method: 'GET', url: '/app/devices/quota' }),
  });
}

export function useDeleteDevice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest<null>({ method: 'DELETE', url: `/app/devices/${id}` }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['devices'] });
      qc.invalidateQueries({ queryKey: ['device-quota'] });
    },
  });
}
