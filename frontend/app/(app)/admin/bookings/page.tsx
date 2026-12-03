"use client";

import { CalendarRange, Eye, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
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
import {
  NEXT_STATUSES,
  STATUS_LABELS,
} from "@/lib/transitions";
import type { Booking, BookingStatus, Page } from "@/lib/types";

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
];

const PAGE_SIZE = 10;

export default function AdminBookingsPage() {
  const { toast } = useToast();
  const [data, setData] = useState<Page<Booking> | null>(null);
  const [status, setStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Booking | null>(null);
  const [nextStatus, setNextStatus] = useState<BookingStatus | "">("");
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: response } = await api.get<Page<Booking>>("/admin/bookings", {
        params: {
          status: status || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          q: debouncedSearch || undefined,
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
  }, [status, dateFrom, dateTo, debouncedSearch, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const openBooking = (booking: Booking) => {
    setSelected(booking);
    const allowed = NEXT_STATUSES[booking.status];
    setNextStatus(allowed[0] ?? "");
  };

  const updateStatus = async () => {
    if (!selected || !nextStatus) return;
    setUpdating(true);
    try {
      const { data: updated } = await api.patch<Booking>(
        `/admin/bookings/${selected.id}/status`,
        { status: nextStatus },
      );
      toast(`Booking moved to ${STATUS_LABELS[updated.status]}.`);
      setSelected(updated);
      setNextStatus(NEXT_STATUSES[updated.status][0] ?? "");
      await load();
    } catch (err) {
      toast(getErrorMessage(err), "error");
    } finally {
      setUpdating(false);
    }
  };

  const allowedNext = selected ? NEXT_STATUSES[selected.status] : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Booking management"
        description="Review every customer booking and enforce a safe status lifecycle."
      />

      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              aria-label="Search bookings"
              placeholder="Customer, email or service…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            aria-label="Filter bookings by status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            options={STATUS_OPTIONS}
          />
          <Input
            aria-label="Bookings from date"
            type="date"
            value={dateFrom}
            onChange={(event) => {
              setDateFrom(event.target.value);
              setPage(1);
            }}
          />
          <Input
            aria-label="Bookings to date"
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
        <Card className="p-5">
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        </Card>
      ) : !error && data && data.items.length === 0 ? (
        <EmptyState
          icon={<CalendarRange className="h-6 w-6" />}
          title="No bookings found"
          description="No bookings match the current filters."
        />
      ) : data ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Customer</th>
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
                        {booking.user.full_name}
                      </p>
                      <p className="text-xs text-slate-500">{booking.user.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {booking.service.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {booking.service.category ?? "General"}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {formatDateTime(booking.scheduled_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                      {formatCurrency(booking.price_at_booking)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={booking.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openBooking(booking)}
                      >
                        <Eye className="h-4 w-4" /> View
                      </Button>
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
        title={selected ? `Booking #${selected.id}` : "Booking"}
        description={selected ? selected.service.name : undefined}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setSelected(null)}>
              Close
            </Button>
            <Button
              onClick={() => void updateStatus()}
              loading={updating}
              disabled={!nextStatus || allowedNext.length === 0}
            >
              Update status
            </Button>
          </>
        }
      >
        {selected ? (
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="space-y-4 text-sm">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Customer
                </p>
                <p className="mt-1 font-medium text-slate-900">
                  {selected.user.full_name}
                </p>
                <p className="text-xs text-slate-500">{selected.user.email}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Service
                </p>
                <p className="mt-1 font-medium text-slate-900">
                  {selected.service.name}
                </p>
                <p className="text-xs text-slate-500">
                  {selected.service.category ?? "General"} ·{" "}
                  {selected.service.duration_minutes} min
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Scheduled
                </p>
                <p className="mt-1 font-medium text-slate-900">
                  {formatDateTime(selected.scheduled_at)}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Notes
                </p>
                <p className="mt-1 rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
                  {selected.notes || "No notes provided."}
                </p>
              </div>
            </div>

            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                <span className="text-slate-500">Current status</span>
                <StatusBadge status={selected.status} />
              </div>
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                <span className="text-slate-500">Price at booking</span>
                <span className="font-semibold text-slate-900">
                  {formatCurrency(selected.price_at_booking)}
                </span>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Move to next status
                </p>
                {allowedNext.length === 0 ? (
                  <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                    This booking is in a terminal state and cannot be changed.
                  </p>
                ) : (
                  <Select
                    aria-label="Next booking status"
                    className="mt-2"
                    value={nextStatus}
                    onChange={(event) =>
                      setNextStatus(event.target.value as BookingStatus)
                    }
                    options={allowedNext.map((item) => ({
                      value: item,
                      label: STATUS_LABELS[item],
                    }))}
                  />
                )}
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Status transitions are enforced by the API. Completed and
                cancelled bookings are terminal.
              </div>
              <div className="text-xs text-slate-500">
                Created {formatDateTime(selected.created_at)} · Updated{" "}
                {formatDateTime(selected.updated_at)}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
