"use client";

import {
  ArrowRight,
  CalendarRange,
  Clock,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorState, Skeleton } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { api, getErrorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { BOOKING_STATUSES, STATUS_LABELS } from "@/lib/transitions";
import type { AdminStats, Booking, Page } from "@/lib/types";

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
  href,
}: {
  label: string;
  value: number;
  icon: typeof Users;
  tone: string;
  href: string;
}) {
  return (
    <Link href={href}>
      <Card className="p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {label}
            </p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              {value}
            </p>
          </div>
          <span
            className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}
          >
            <Icon className="h-5 w-5" />
          </span>
        </div>
      </Card>
    </Link>
  );
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [recent, setRecent] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [statsResponse, bookingsResponse] = await Promise.all([
        api.get<AdminStats>("/admin/stats"),
        api.get<Page<Booking>>("/admin/bookings", {
          params: {
            page: 1,
            page_size: 6,
            sort_by: "created_at",
            order: "desc",
          },
        }),
      ]);
      setStats(statsResponse.data);
      setRecent(bookingsResponse.data.items);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return <ErrorState message={error} onRetry={load} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administration overview"
        description="Monitor bookings, services and customers at a glance."
        action={
          <Button variant="outline" onClick={() => void load()}>
            Refresh
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading || !stats ? (
          Array.from({ length: 4 }).map((_, index) => (
            <Card key={index} className="p-5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-3 h-8 w-12" />
            </Card>
          ))
        ) : (
          <>
            <StatCard
              label="Customers & admins"
              value={stats.total_users}
              icon={Users}
              tone="bg-brand-50 text-brand-600"
              href="/admin/bookings"
            />
            <StatCard
              label="Active services"
              value={stats.active_services}
              icon={Wrench}
              tone="bg-emerald-50 text-emerald-600"
              href="/admin/services"
            />
            <StatCard
              label="Total bookings"
              value={stats.total_bookings}
              icon={CalendarRange}
              tone="bg-sky-50 text-sky-600"
              href="/admin/bookings"
            />
            <StatCard
              label="Upcoming bookings"
              value={stats.upcoming_bookings}
              icon={Clock}
              tone="bg-amber-50 text-amber-600"
              href="/admin/bookings"
            />
          </>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Recent bookings
              </h2>
              <p className="text-xs text-slate-500">
                Latest activity across all customers.
              </p>
            </div>
            <Link
              href="/admin/bookings"
              className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
            >
              Manage <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {loading ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : recent.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500">
                No bookings yet.
              </p>
            ) : (
              recent.map((booking) => (
                <div
                  key={booking.id}
                  className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {booking.service.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {booking.user.full_name} · {formatDateTime(booking.scheduled_at)}
                    </p>
                  </div>
                  <StatusBadge status={booking.status} />
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-brand-600" /> Booking pipeline
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Current distribution across the lifecycle.
          </p>
          <div className="mt-4 space-y-2">
            {BOOKING_STATUSES.map((status) => (
              <div
                key={status}
                className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
              >
                <Badge
                  tone={
                    status === "PENDING"
                      ? "amber"
                      : status === "CONFIRMED"
                        ? "blue"
                        : status === "IN_PROGRESS"
                          ? "purple"
                          : status === "COMPLETED"
                            ? "green"
                            : "red"
                  }
                >
                  {STATUS_LABELS[status]}
                </Badge>
                <span className="text-sm font-semibold text-slate-900">
                  {stats?.bookings_by_status[status] ?? 0}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-5 flex gap-2">
            <Button
              size="sm"
              className="flex-1"
              onClick={() => router.push("/admin/services")}
            >
              <Wrench className="h-4 w-4" /> Services
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex-1"
              onClick={() => router.push("/admin/bookings")}
            >
              <CalendarRange className="h-4 w-4" /> Bookings
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
