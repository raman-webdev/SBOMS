"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { FullPageLoader } from "@/components/ui/Feedback";
import { useAuth } from "@/context/AuthProvider";
import { homeForRole } from "@/lib/transitions";
import type { Role } from "@/lib/types";

export function ProtectedRoute({
  roles,
  children,
}: {
  roles?: Role[];
  children: ReactNode;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      const next = encodeURIComponent(pathname);
      router.replace(`/login?next=${next}`);
      return;
    }
    const normalizedRole = user.role?.toUpperCase?.() ?? "";
    if (roles && !roles.some((r) => r.toUpperCase() === normalizedRole)) {
      router.replace(homeForRole(user.role));
    }
  }, [user, loading, roles, router, pathname]);

  if (loading) return <FullPageLoader label="Checking your session…" />;
  if (!user) return <FullPageLoader label="Redirecting to sign in…" />;
  const normalizedRole = user.role?.toUpperCase?.() ?? "";
  if (roles && !roles.some((r) => r.toUpperCase() === normalizedRole)) {
    return <FullPageLoader label="Redirecting…" />;
  }
  return <>{children}</>;
}
