"use client";

import { ArrowLeft, CalendarPlus, Clock, Tag } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/Feedback";
import { Input, Textarea } from "@/components/ui/FormFields";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/context/ToastProvider";
import { api, getErrorMessage } from "@/lib/api";
import {
  defaultBookingTime,
  formatCurrency,
  formatDuration,
} from "@/lib/format";
import { isFuture } from "@/lib/validation";
import type { Booking, Service } from "@/lib/types";

function BookingCreateForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const serviceId = searchParams.get("serviceId");
  const [service, setService] = useState<Service | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [scheduledAt, setScheduledAt] = useState(defaultBookingTime());
  const [notes, setNotes] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    scheduled_at?: string;
    notes?: string;
  }>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!serviceId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get<Service>(`/services/${serviceId}`);
      setService(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [serviceId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!serviceId) {
    return (
      <EmptyState
        title="No service selected"
        description="Pick a service from the catalogue before creating a booking."
        action={
          <Button onClick={() => router.push("/services")}>
            Browse services
          </Button>
        }
      />
    );
  }

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (error || !service) {
    return <ErrorState message={error || "Service not found."} onRetry={load} />;
  }

  if (!service.is_active) {
    return (
      <EmptyState
        title="Service unavailable"
        description="This service is no longer accepting bookings."
        action={
          <Button onClick={() => router.push("/services")}>
            Browse other services
          </Button>
        }
      />
    );
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const errors: typeof fieldErrors = {};
    if (!scheduledAt) {
      errors.scheduled_at = "Choose a date and time.";
    } else if (!isFuture(scheduledAt)) {
      errors.scheduled_at = "Choose a time in the future.";
    }
    if (notes.length > 1000) {
      errors.notes = "Notes must be at most 1000 characters.";
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    setFormError("");
    try {
      await api.post<Booking>("/bookings", {
        service_id: service.id,
        scheduled_at: new Date(scheduledAt).toISOString(),
        notes: notes.trim() || null,
      });
      toast("Booking created! It is now pending confirmation.");
      router.push("/bookings");
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <div className="border-b border-slate-200 px-6 py-5">
          <h2 className="text-base font-semibold text-slate-900">
            Appointment details
          </h2>
          <p className="text-xs text-slate-500">
            All times are shown in your local timezone.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-5 p-6" noValidate>
          {formError ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {formError}
            </div>
          ) : null}
          <Input
            label="Date and time"
            type="datetime-local"
            value={scheduledAt}
            min={defaultBookingTime()}
            onChange={(event) => setScheduledAt(event.target.value)}
            error={fieldErrors.scheduled_at}
            hint="Past times are rejected and already-booked slots are blocked."
          />
          <Textarea
            label="Notes for the provider (optional)"
            placeholder="Access instructions, preferences, or anything the provider should know."
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            error={fieldErrors.notes}
            hint={`${notes.length}/1000 characters`}
          />
          <div className="flex flex-col gap-2 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.back()}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              <CalendarPlus className="h-4 w-4" /> Confirm booking
            </Button>
          </div>
        </form>
      </Card>

      <Card className="h-fit p-6">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
          You are booking
        </p>
        <h3 className="mt-1 text-lg font-semibold text-slate-900">
          {service.name}
        </h3>
        <div className="mt-2 flex flex-wrap gap-2">
          {service.category ? (
            <Badge tone="brand">
              <Tag className="mr-1 h-3 w-3" /> {service.category}
            </Badge>
          ) : null}
          <Badge tone="slate">
            <Clock className="mr-1 h-3 w-3" />
            {formatDuration(service.duration_minutes)}
          </Badge>
        </div>
        <p className="mt-4 line-clamp-3 text-sm text-slate-500">
          {service.description ?? "No description provided."}
        </p>
        <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-4">
          <span className="text-sm text-slate-500">Service price</span>
          <span className="text-lg font-bold text-slate-900">
            {formatCurrency(service.price)}
          </span>
        </div>
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
          No payment is taken online. The price is recorded against your booking
          for reference.
        </p>
      </Card>
    </div>
  );
}

export default function NewBookingPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Create a booking"
        description="Choose a time and add any details the provider needs."
      />
      <Link
        href="/services"
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft className="h-4 w-4" /> Back to services
      </Link>
      <Suspense
        fallback={
          <div className="flex justify-center py-24">
            <Spinner className="h-8 w-8" />
          </div>
        }
      >
        <BookingCreateForm />
      </Suspense>
    </div>
  );
}
