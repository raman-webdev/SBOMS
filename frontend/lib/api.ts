import axios, { AxiosError } from "axios";

import { clearAuthStorage, getToken } from "@/lib/storage";
import type { ApiErrorPayload } from "@/lib/types";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

export const api = axios.create({
  baseURL: API_URL,
  headers: { "Content-Type": "application/json" },
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const url = error.config?.url ?? "";
    const isAuthCall = url.includes("/auth/login") || url.includes("/auth/register");
    if (
      error.response?.status === 401 &&
      !isAuthCall &&
      typeof window !== "undefined"
    ) {
      clearAuthStorage();
      if (!window.location.pathname.startsWith("/login")) {
        const next = encodeURIComponent(
          window.location.pathname + window.location.search,
        );
        window.location.href = `/login?next=${next}`;
      }
    }
    return Promise.reject(error);
  },
);

export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const payload = error.response?.data as ApiErrorPayload | undefined;
    if (payload?.errors?.length) {
      return payload.errors[0].message;
    }
    if (payload?.detail) return payload.detail;
    if (error.code === "ECONNABORTED") return "The request timed out. Please retry.";
    if (!error.response) return "Cannot reach the API. Is the backend running?";
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

export function getFieldErrors(error: unknown): Record<string, string> {
  if (!axios.isAxiosError(error)) return {};
  const payload = error.response?.data as ApiErrorPayload | undefined;
  const result: Record<string, string> = {};
  payload?.errors?.forEach((item) => {
    if (item.field && !result[item.field]) {
      result[item.field] = item.message;
    }
  });
  return result;
}
