"use client";

import { CalendarCheck, CalendarX2, Clock, Eye } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  EmptyState,
  ErrorState,
  Skeleton,
} from "@/components/ui/Feedback";
import { Input, Select } from "@/components/ui/FormFields";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { useToast } from "@/context/ToastProvider";
import { api, getErrorMessage } from "@/lib/api";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { canCustomerCancel, STATUS_LABELS } from "@/lib/transitions";
import type { Booking, BookingStatus, Page } from "@/lib/types";

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
];

const PAGE_SIZE = 8;

export default function MyBookingsPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [data, setData] = useState<Page<Booking> | null>(null);
  const [status, setStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Booking | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: response } = await api.get<Page<Booking>>("/bookings", {
        params: {
          status: status || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          page,
          page_size: PAGE_SIZE,
          sort_by: "scheduled_at",
          order: "desc",
        },
      });
      setData(response);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [status, dateFrom, dateTo, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await api.post(`/bookings/${cancelTarget.id}/cancel`);
      toast("Booking cancelled.");
      setCancelTarget(null);
      await load();
    } catch (err) {
      toast(getErrorMessage(err), "error");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My bookings"
        description="Track appointments, review history and cancel eligible bookings."
        action={
          <Button onClick={() => router.push("/services")}>
            <CalendarCheck className="h-4 w-4" /> New booking
          </Button>
        }
      />

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Select
            label="Status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            options={STATUS_OPTIONS}
          />
          <Input
            label="From"
            type="date"
            value={dateFrom}
            onChange={(event) => {
              setDateFrom(event.target.value);
              setPage(1);
            }}
          />
          <Input
            label="To"
            type="date"
            value={dateTo}
            onChange={(event) => {
              setDateTo(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </Card>

      {error ? <ErrorState message={error} onRetry={load} /> : null}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <Card key={index} className="p-5">
              <Skeleton className="h-5 w-1/3" />
              <Skeleton className="mt-3 h-3 w-1/2" />
            </Card>
          ))}
        </div>
      ) : !error && data && data.items.length === 0 ? (
        <EmptyState
          icon={<CalendarX2 className="h-6 w-6" />}
          title="No bookings found"
          description={
            status || dateFrom || dateTo
              ? "No bookings match these filters. Try widening your search."
              : "You have not booked a service yet. Browse the catalogue to get started."
          }
          action={
            <Button onClick={() => router.push("/services")}>
              Browse services
            </Button>
          }
        />
      ) : data ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Service</th>
                  <th className="px-4 py-3 font-semibold">Scheduled</th>
                  <th className="px-4 py-3 font-semibold">Price</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((booking) => (
                  <tr key={booking.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {booking.service.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {booking.service.category ?? "General"} ·{" "}
                        {booking.service.duration_minutes} min
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {formatDateTime(booking.scheduled_at)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                      {formatCurrency(booking.price_at_booking)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={booking.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelected(booking)}
                        >
                          <Eye className="h-4 w-4" /> Details
                        </Button>
                        {canCustomerCancel(booking.status) ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setCancelTarget(booking)}
                          >
                            Cancel
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={data.page}
            pages={data.pages}
            total={data.total}
            pageSize={data.page_size}
            onPageChange={setPage}
          />
        </Card>
      ) : null}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.service.name ?? "Booking details"}
        description={
          selected ? `Booking #${selected.id}` : undefined
        }
      >
        {selected ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Status</span>
              <StatusBadge status={selected.status as BookingStatus} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Scheduled</span>
              <span className="font-medium text-slate-900">
                {formatDateTime(selected.scheduled_at)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Price at booking</span>
              <span className="font-medium text-slate-900">
                {formatCurrency(selected.price_at_booking)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Duration</span>
              <span className="font-medium text-slate-900">
                {selected.service.duration_minutes} minutes
              </span>
            </div>
            <div>
              <p className="text-slate-500">Notes</p>
              <p className="mt-1 rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
                {selected.notes || "No notes provided."}
              </p>
            </div>
            <div className="border-t border-slate-200 pt-3 text-xs text-slate-500">
              Created {formatDateTime(selected.created_at)} · Last updated{" "}
              {formatDateTime(selected.updated_at)}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel this booking?"
        description={
          cancelTarget
            ? `${cancelTarget.service.name} on ${formatDateTime(cancelTarget.scheduled_at)}`
            : ""
        }
        confirmLabel="Yes, cancel booking"
        loading={cancelling}
        onConfirm={handleCancel}
        onClose={() => setCancelTarget(null)}
      />
    </div>
  );
}
