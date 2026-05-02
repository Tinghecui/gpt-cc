import axios, { AxiosError, type AxiosResponse } from 'axios';
import { useAuthStore } from '../store/auth';
import type { ApiEnvelope, ApiError } from '../types';

export class ApiException extends Error {
  code: string;
  status?: number;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = 'ApiException';
    this.code = code;
    this.status = status;
  }
}

const client = axios.create({
  baseURL: '/api',
  timeout: 20_000,
});

// Attach Authorization header on every request
client.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Unwrap envelope; throw ApiException on error envelope.
client.interceptors.response.use(
  (response: AxiosResponse<ApiEnvelope<unknown>>) => {
    const body = response.data;
    if (body && typeof body === 'object' && 'error' in body && body.error) {
      const err = body.error as ApiError;
      throw new ApiException(err.code, err.message, response.status);
    }
    return response;
  },
  (error: AxiosError<ApiEnvelope<unknown>>) => {
    // 401 -> wipe token so RequireAuth bounces back to login
    if (error.response?.status === 401) {
      useAuthStore.getState().logout();
    }

    if (error.response?.data?.error) {
      const e = error.response.data.error;
      return Promise.reject(new ApiException(e.code, e.message, error.response.status));
    }
    if (error.code === 'ERR_NETWORK') {
      return Promise.reject(new ApiException('network_error', error.message));
    }
    return Promise.reject(
      new ApiException('unknown', error.message || 'Unknown error', error.response?.status),
    );
  },
);

/** Helper that returns the data field directly (typed). */
export async function apiRequest<T>(
  config: Parameters<typeof client.request>[0],
): Promise<T> {
  const response = await client.request<ApiEnvelope<T>>(config);
  // After interceptor we know envelope has no error.
  return (response.data?.data as T);
}

export default client;
