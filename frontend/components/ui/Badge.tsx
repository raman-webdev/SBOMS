import type { ReactNode } from "react";

import { STATUS_LABELS } from "@/lib/transitions";
import type { BookingStatus } from "@/lib/types";

type Tone =
  | "slate"
  | "brand"
  | "green"
  | "amber"
  | "blue"
  | "purple"
  | "red";

const TONES: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  brand: "bg-brand-50 text-brand-700 ring-brand-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  blue: "bg-sky-50 text-sky-700 ring-sky-200",
  purple: "bg-violet-50 text-violet-700 ring-violet-200",
  red: "bg-red-50 text-red-700 ring-red-200",
};

export function Badge({
  tone = "slate",
  children,
  className = "",
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export const STATUS_TONES: Record<BookingStatus, Tone> = {
  PENDING: "amber",
  CONFIRMED: "blue",
  IN_PROGRESS: "purple",
  COMPLETED: "green",
  CANCELLED: "red",
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}
