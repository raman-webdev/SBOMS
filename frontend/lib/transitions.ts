import type { BookingStatus, Role } from "@/lib/types";

export const BOOKING_STATUSES: BookingStatus[] = [
  "PENDING",
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
];

export const STATUS_LABELS: Record<BookingStatus, string> = {
  PENDING: "Pending",
  CONFIRMED: "Confirmed",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const NEXT_STATUSES: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

export function homeForRole(role: Role | undefined): string {
  const normalized = role?.toUpperCase?.() ?? "";
  return normalized === "ADMIN" ? "/admin" : "/dashboard";
}

export function canCustomerCancel(status: BookingStatus): boolean {
  return status === "PENDING" || status === "CONFIRMED";
}
