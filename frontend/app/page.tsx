"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { FullPageLoader } from "@/components/ui/Feedback";
import { useAuth } from "@/context/AuthProvider";
import { homeForRole } from "@/lib/transitions";

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    router.replace(user ? homeForRole(user.role) : "/login");
  }, [user, loading, router]);

  return <FullPageLoader label="Loading SBOMS…" />;
}
