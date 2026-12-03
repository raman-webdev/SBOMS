"use client";

import type { ReactNode } from "react";

import { AuthProvider } from "@/context/AuthProvider";
import { RealtimeProvider } from "@/context/RealtimeProvider";
import { ToastProvider } from "@/context/ToastProvider";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ToastProvider>
        <RealtimeProvider>{children}</RealtimeProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
