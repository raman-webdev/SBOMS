"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormFields";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/context/ToastProvider";
import { api, getErrorMessage, getFieldErrors } from "@/lib/api";
import type { Service } from "@/lib/types";

interface FormState {
  name: string;
  description: string;
  category: string;
  price: string;
  duration_minutes: string;
  is_active: string;
}

const EMPTY: FormState = {
  name: "",
  description: "",
  category: "",
  price: "",
  duration_minutes: "60",
  is_active: "true",
};

export function ServiceFormModal({
  open,
  service,
  onClose,
  onSaved,
}: {
  open: boolean;
  service: Service | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Partial<FormState>>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (service) {
      setForm({
        name: service.name,
        description: service.description ?? "",
        category: service.category ?? "",
        price: service.price,
        duration_minutes: String(service.duration_minutes),
        is_active: String(service.is_active),
      });
    } else {
      setForm(EMPTY);
    }
    setErrors({});
    setFormError("");
  }, [open, service]);

  const update = (field: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: Partial<FormState> = {};
    if (form.name.trim().length < 2) {
      nextErrors.name = "Name must be at least 2 characters.";
    }
    const price = Number(form.price);
    if (!form.price || Number.isNaN(price) || price < 0) {
      nextErrors.price = "Enter a valid non-negative price.";
    }
    const duration = Number(form.duration_minutes);
    if (
      !form.duration_minutes ||
      Number.isNaN(duration) ||
      duration <= 0 ||
      !Number.isInteger(duration)
    ) {
      nextErrors.duration_minutes = "Duration must be a positive whole number.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      category: form.category.trim() || null,
      price: price.toFixed(2),
      duration_minutes: duration,
      is_active: form.is_active === "true",
    };

    setSaving(true);
    setFormError("");
    try {
      if (service) {
        await api.patch(`/services/${service.id}`, payload);
        toast("Service updated.");
      } else {
        await api.post("/services", payload);
        toast("Service created.");
      }
      onSaved();
      onClose();
    } catch (error) {
      setFormError(getErrorMessage(error));
      const fieldErrors = getFieldErrors(error);
      if (Object.keys(fieldErrors).length > 0) {
        setErrors((current) => ({ ...current, ...fieldErrors }));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={service ? "Edit service" : "New service"}
      description={
        service
          ? "Update pricing, availability or details. Changes are visible immediately."
          : "Add a service for customers to browse and book."
      }
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="service-form" loading={saving}>
            {service ? "Save changes" : "Create service"}
          </Button>
        </>
      }
    >
      <form id="service-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {formError}
          </div>
        ) : null}
        <Input
          label="Service name"
          value={form.name}
          onChange={(event) => update("name", event.target.value)}
          error={errors.name}
          placeholder="Deep home cleaning"
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Category"
            value={form.category}
            onChange={(event) => update("category", event.target.value)}
            placeholder="Cleaning"
          />
          <Select
            label="Availability"
            value={form.is_active}
            onChange={(event) => update("is_active", event.target.value)}
            options={[
              { value: "true", label: "Active — bookable" },
              { value: "false", label: "Inactive — hidden" },
            ]}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Price (USD)"
            type="number"
            min="0"
            step="0.01"
            value={form.price}
            onChange={(event) => update("price", event.target.value)}
            error={errors.price}
            placeholder="120.00"
          />
          <Input
            label="Duration (minutes)"
            type="number"
            min="1"
            step="1"
            value={form.duration_minutes}
            onChange={(event) => update("duration_minutes", event.target.value)}
            error={errors.duration_minutes}
          />
        </div>
        <Textarea
          label="Description"
          value={form.description}
          onChange={(event) => update("description", event.target.value)}
          placeholder="What is included in this service?"
        />
      </form>
    </Modal>
  );
}
