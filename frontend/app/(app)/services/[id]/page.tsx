"use client";

import {
  ArrowLeft,
  Banknote,
  CalendarPlus,
  Clock,
  ShieldCheck,
  Tag,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorState, Skeleton } from "@/components/ui/Feedback";
import { useAuth } from "@/context/AuthProvider";
import { api, getErrorMessage } from "@/lib/api";
import { formatCurrency, formatDateTime, formatDuration } from "@/lib/format";
import type { Service } from "@/lib/types";

export default function ServiceDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [service, setService] = useState<Service | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get<Service>(`/services/${params.id}`);
      setService(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-4 w-32" />
        <Card className="p-6">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="mt-3 h-4 w-full" />
          <Skeleton className="mt-2 h-4 w-4/5" />
          <Skeleton className="mt-8 h-11 w-40" />
        </Card>
      </div>
    );
  }

  if (error || !service) {
    return (
      <div className="space-y-4">
        <Link
          href="/services"
          className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-4 w-4" /> Back to services
        </Link>
        <ErrorState message={error || "Service not found."} onRetry={load} />
      </div>
    );
  }

  const isCustomer = user?.role === "CUSTOMER";

  return (
    <div className="space-y-6">
      <Link
        href="/services"
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft className="h-4 w-4" /> Back to services
      </Link>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              {service.category ? (
                <Badge tone="brand">
                  <Tag className="mr-1 h-3 w-3" /> {service.category}
                </Badge>
              ) : (
                <Badge tone="slate">General</Badge>
              )}
              {service.is_active ? (
                <Badge tone="green">Available</Badge>
              ) : (
                <Badge tone="red">Unavailable</Badge>
              )}
            </div>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
              {service.name}
            </h1>
            <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">
              {service.description ?? "No description provided for this service."}
            </p>

            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-slate-50 p-4">
                <Banknote className="h-5 w-5 text-brand-600" />
                <p className="mt-2 text-xs uppercase tracking-wide text-slate-500">
                  Price
                </p>
                <p className="text-lg font-bold text-slate-900">
                  {formatCurrency(service.price)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <Clock className="h-5 w-5 text-brand-600" />
                <p className="mt-2 text-xs uppercase tracking-wide text-slate-500">
                  Duration
                </p>
                <p className="text-lg font-bold text-slate-900">
                  {formatDuration(service.duration_minutes)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <ShieldCheck className="h-5 w-5 text-brand-600" />
                <p className="mt-2 text-xs uppercase tracking-wide text-slate-500">
                  Listed since
                </p>
                <p className="text-lg font-bold text-slate-900">
                  {formatDateTime(service.created_at).split(",")[0]}
                </p>
              </div>
            </div>

            <div className="mt-8 flex flex-col gap-2 border-t border-slate-200 pt-6 sm:flex-row">
              {isCustomer ? (
                service.is_active ? (
                  <Button
                    size="lg"
                    onClick={() =>
                      router.push(`/bookings/new?serviceId=${service.id}`)
                    }
                  >
                    <CalendarPlus className="h-4 w-4" /> Book this service
                  </Button>
                ) : (
                  <p className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">
                    This service is currently unavailable for booking.
                  </p>
                )
              ) : (
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => router.push("/admin/services")}
                >
                  Manage services
                </Button>
              )}
            </div>
          </div>
        </Card>

        <Card className="h-fit p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Booking information
          </h2>
          <ul className="mt-4 space-y-3 text-sm text-slate-600">
            <li className="flex gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
              Choose a date and time that suits you; the slot is reserved
              instantly.
            </li>
            <li className="flex gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
              Your booking starts as <strong>Pending</strong> and is confirmed by
              an administrator.
            </li>
            <li className="flex gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
              You can cancel while a booking is Pending or Confirmed.
            </li>
            <li className="flex gap-2">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
              The service price is captured at booking time and never changes for
              that order.
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
