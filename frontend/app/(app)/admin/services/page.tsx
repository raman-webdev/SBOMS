"use client";

import { Pencil, Plus, Power, Search, Trash2, Wrench } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { ServiceFormModal } from "@/components/admin/ServiceFormModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  EmptyState,
  ErrorState,
  Skeleton,
} from "@/components/ui/Feedback";
import { Input, Select } from "@/components/ui/FormFields";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/context/ToastProvider";
import { api, getErrorMessage } from "@/lib/api";
import { formatCurrency, formatDateTime, formatDuration } from "@/lib/format";
import type { Page, Service } from "@/lib/types";

const ACTIVE_OPTIONS = [
  { value: "", label: "All services" },
  { value: "true", label: "Active only" },
  { value: "false", label: "Inactive only" },
];

const PAGE_SIZE = 100;

export default function AdminServicesPage() {
  const { toast } = useToast();
  const [data, setData] = useState<Page<Service> | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<Service | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: response } = await api.get<Page<Service>>("/services", {
        params: {
          q: debouncedSearch || undefined,
          is_active:
            activeFilter === "" ? undefined : activeFilter === "true",
          page: 1,
          page_size: PAGE_SIZE,
          sort_by: "created_at",
          order: "desc",
        },
      });
      setData(response);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, activeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (service: Service) => {
    setEditing(service);
    setFormOpen(true);
  };

  const toggleActive = async (service: Service) => {
    setActionLoading(true);
    try {
      await api.patch(`/services/${service.id}`, {
        is_active: !service.is_active,
      });
      toast(service.is_active ? "Service deactivated." : "Service activated.");
      await load();
    } catch (err) {
      toast(getErrorMessage(err), "error");
    } finally {
      setActionLoading(false);
    }
  };

  const deactivate = async () => {
    if (!deactivateTarget) return;
    setActionLoading(true);
    try {
      await api.delete(`/services/${deactivateTarget.id}`);
      toast("Service deactivated and hidden from customers.");
      setDeactivateTarget(null);
      await load();
    } catch (err) {
      toast(getErrorMessage(err), "error");
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service management"
        description="Create, update and control the availability of bookable services."
        action={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New service
          </Button>
        }
      />

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              aria-label="Search services"
              placeholder="Search by name, description or category…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            aria-label="Filter by availability"
            value={activeFilter}
            onChange={(event) => setActiveFilter(event.target.value)}
            options={ACTIVE_OPTIONS}
          />
        </div>
      </Card>

      {error ? <ErrorState message={error} onRetry={load} /> : null}

      {loading ? (
        <Card className="p-5">
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-14 w-full" />
            ))}
          </div>
        </Card>
      ) : !error && data && data.items.length === 0 ? (
        <EmptyState
          icon={<Wrench className="h-6 w-6" />}
          title="No services found"
          description="Create your first service or adjust the filters."
          action={<Button onClick={openCreate}>Create service</Button>}
        />
      ) : data ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Service</th>
                  <th className="px-4 py-3 font-semibold">Price</th>
                  <th className="px-4 py-3 font-semibold">Duration</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Updated</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((service) => (
                  <tr key={service.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{service.name}</p>
                      <p className="text-xs text-slate-500">
                        {service.category ?? "General"}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                      {formatCurrency(service.price)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {formatDuration(service.duration_minutes)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={service.is_active ? "green" : "red"}>
                        {service.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {formatDateTime(service.updated_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEdit(service)}
                        >
                          <Pencil className="h-4 w-4" /> Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void toggleActive(service)}
                          disabled={actionLoading}
                        >
                          <Power className="h-4 w-4" />
                          {service.is_active ? "Deactivate" : "Activate"}
                        </Button>
                        {service.is_active ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            onClick={() => setDeactivateTarget(service)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
            {data.total} service{data.total === 1 ? "" : "s"} total · Inactive
            services are hidden from customer listings.
          </div>
        </Card>
      ) : null}

      <ServiceFormModal
        open={formOpen}
        service={editing}
        onClose={() => setFormOpen(false)}
        onSaved={load}
      />

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title="Deactivate this service?"
        description={
          deactivateTarget
            ? `${deactivateTarget.name} will no longer be visible or bookable by customers. Existing bookings are kept.`
            : ""
        }
        confirmLabel="Deactivate service"
        loading={actionLoading}
        onConfirm={deactivate}
        onClose={() => setDeactivateTarget(null)}
      />
    </div>
  );
}
