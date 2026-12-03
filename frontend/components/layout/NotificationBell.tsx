"use client";

import { Bell, CheckCheck, Inbox } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { useRealtime } from "@/context/RealtimeProvider";
import { useToast } from "@/context/ToastProvider";
import { formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/lib/api";
import type { NotificationItem } from "@/lib/types";

export function NotificationBell() {
  const router = useRouter();
  const { toast } = useToast();
  const {
    connected,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useRealtime();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  const handleNotificationClick = async (notification: NotificationItem) => {
    try {
      if (!notification.is_read) {
        await markNotificationRead(notification.id);
      }
      setOpen(false);
      const link = notification.data?.link;
      if (typeof link === "string") router.push(link);
    } catch (error) {
      toast(getErrorMessage(error), "error");
    }
  };

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead();
    } catch (error) {
      toast(getErrorMessage(error), "error");
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="relative rounded-lg p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
        aria-label="Notifications"
        aria-expanded={open}
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Notifications
              </h3>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                  connected ? "text-emerald-600" : "text-slate-400"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    connected ? "bg-emerald-500" : "bg-slate-300"
                  }`}
                />
                {connected ? "Live" : "Offline"}
              </span>
            </div>
            <button
              type="button"
              onClick={handleMarkAll}
              disabled={unreadCount === 0}
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 transition hover:text-brand-800 disabled:cursor-not-allowed disabled:text-slate-300"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="flex flex-col items-center px-4 py-10 text-center">
                <Inbox className="mb-2 h-7 w-7 text-slate-300" />
                <p className="text-sm font-medium text-slate-700">
                  No notifications yet
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Booking updates and support replies appear here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {notifications.slice(0, 8).map((notification) => (
                  <li key={notification.id}>
                    <button
                      type="button"
                      onClick={() => void handleNotificationClick(notification)}
                      className={`w-full px-4 py-3 text-left transition hover:bg-slate-50 ${
                        notification.is_read ? "bg-white" : "bg-brand-50/50"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <span
                          className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                            notification.is_read
                              ? "bg-transparent"
                              : "bg-brand-500"
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {notification.title}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-slate-500">
                            {notification.body}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-400">
                            {formatDateTime(notification.created_at)}
                          </p>
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
