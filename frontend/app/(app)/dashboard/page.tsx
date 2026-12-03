"use client";

import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  EmptyState,
  ErrorState,
  Skeleton,
} from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuth } from "@/context/AuthProvider";
import { api, getErrorMessage } from "@/lib/api";
import { formatCurrency, formatDateTime } from "@/lib/format";
import type { Booking, Page } from "@/lib/types";

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  icon: typeof CalendarCheck;
  tone: string;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {label}
          </p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            {value}
          </p>
        </div>
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}>
          <Icon className="h-5 w-5" />
        </span>
      </div>
    </Card>
  );
}

export default function CustomerDashboardPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (user?.role === "ADMIN") {
      router.replace("/admin");
    }
  }, [user, router]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get<Page<Booking>>("/bookings", {
        params: { page: 1, page_size: 100, sort_by: "scheduled_at", order: "desc" },
      });
      setBookings(data.items);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => {
    const now = Date.now();
    return {
      upcoming: bookings.filter(
        (booking) =>
          ["PENDING", "CONFIRMED", "IN_PROGRESS"].includes(booking.status) &&
          new Date(booking.scheduled_at).getTime() >= now,
      ).length,
      completed: bookings.filter((booking) => booking.status === "COMPLETED")
        .length,
      pending: bookings.filter((booking) => booking.status === "PENDING").length,
    };
  }, [bookings]);

  const upcoming = useMemo(() => {
    const now = Date.now();
    return bookings
      .filter(
        (booking) =>
          ["PENDING", "CONFIRMED", "IN_PROGRESS"].includes(booking.status) &&
          new Date(booking.scheduled_at).getTime() >= now,
      )
      .sort(
        (a, b) =>
          new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime(),
      )
      .slice(0, 4);
  }, [bookings]);

  if (user?.role === "ADMIN") return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${user?.full_name.split(" ")[0] ?? "there"} 👋`}
        description="Here is a snapshot of your bookings and what is coming up."
        action={
          <Button onClick={() => router.push("/services")}>
            <Sparkles className="h-4 w-4" /> Browse services
          </Button>
        }
      />

      {error ? <ErrorState message={error} onRetry={load} /> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        {loading ? (
          Array.from({ length: 3 }).map((_, index) => (
            <Card key={index} className="p-5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-3 h-8 w-12" />
            </Card>
          ))
        ) : (
          <>
            <StatCard
              label="Upcoming"
              value={stats.upcoming}
              icon={CalendarCheck}
              tone="bg-sky-50 text-sky-600"
            />
            <StatCard
              label="Completed"
              value={stats.completed}
              icon={CheckCircle2}
              tone="bg-emerald-50 text-emerald-600"
            />
            <StatCard
              label="Pending confirmation"
              value={stats.pending}
              icon={Clock}
              tone="bg-amber-50 text-amber-600"
            />
          </>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Upcoming appointments
              </h2>
              <p className="text-xs text-slate-500">
                Your next scheduled services.
              </p>
            </div>
            <Link
              href="/bookings"
              className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
            >
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {loading ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : upcoming.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<CalendarCheck className="h-6 w-6" />}
                  title="No upcoming appointments"
                  description="Browse the catalogue and book your next service."
                  action={
                    <Button size="sm" onClick={() => router.push("/services")}>
                      Find a service
                    </Button>
                  }
                />
              </div>
            ) : (
              upcoming.map((booking) => (
                <div
                  key={booking.id}
                  className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {booking.service.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDateTime(booking.scheduled_at)} ·{" "}
                      {booking.service.category ?? "General"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium text-slate-700">
                      {formatCurrency(booking.price_at_booking)}
                    </span>
                    <StatusBadge status={booking.status} />
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Quick actions
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Jump straight into the most common tasks.
          </p>
          <div className="mt-4 space-y-2">
            <Button
              variant="outline"
              className="w-full justify-start"
              onClick={() => router.push("/services")}
            >
              <Sparkles className="h-4 w-4" /> Browse services
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start"
              onClick={() => router.push("/bookings")}
            >
              <CalendarCheck className="h-4 w-4" /> Manage bookings
            </Button>
          </div>
          <div className="mt-5 rounded-xl bg-slate-50 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Account
            </p>
            <p className="mt-2 text-sm font-semibold text-slate-900">
              {user?.full_name}
            </p>
            <p className="text-xs text-slate-500">{user?.email}</p>
            <p className="mt-2 text-xs text-slate-500">
              Member since{" "}
              {user ? new Date(user.created_at).toLocaleDateString() : "—"}
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
