"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useAuth } from "@/context/AuthProvider";
import { useToast } from "@/context/ToastProvider";
import { API_URL, api } from "@/lib/api";
import { getToken } from "@/lib/storage";
import type { NotificationItem, NotificationList } from "@/lib/types";

export interface RealtimeEvent {
  type: string;
  [key: string]: unknown;
}

interface RealtimeContextValue {
  connected: boolean;
  notifications: NotificationItem[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: number) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  sendChat: (body: string, customerId?: number) => boolean;
  sendChatRead: (customerId?: number) => boolean;
  subscribe: (handler: (event: RealtimeEvent) => void) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue | undefined>(
  undefined,
);

function buildWebSocketUrl(token: string): string {
  const url = new URL(API_URL, window.location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = `${url.pathname.replace(/\/$/, "")}/ws`;
  url.search = "";
  url.searchParams.set("token", token);
  return url.toString();
}

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const [connected, setConnected] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const socketRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef(new Set<(event: RealtimeEvent) => void>());

  const refreshNotifications = useCallback(async () => {
    if (!getToken()) return;
    try {
      const { data } = await api.get<NotificationList>("/notifications", {
        params: { limit: 30 },
      });
      setNotifications(data.items);
      setUnreadCount(data.unread_count);
    } catch {
      // The notification badge is best-effort; page-level errors handle API outages.
    }
  }, []);

  const markNotificationRead = useCallback(
    async (id: number) => {
      await api.post(`/notifications/${id}/read`);
      await refreshNotifications();
    },
    [refreshNotifications],
  );

  const markAllNotificationsRead = useCallback(async () => {
    await api.post("/notifications/read-all");
    await refreshNotifications();
  }, [refreshNotifications]);

  const sendChat = useCallback((body: string, customerId?: number) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(
      JSON.stringify({
        type: "chat.send",
        body,
        ...(customerId ? { customer_id: customerId } : {}),
      }),
    );
    return true;
  }, []);

  const sendChatRead = useCallback((customerId?: number) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(
      JSON.stringify({
        type: "chat.read",
        ...(customerId ? { customer_id: customerId } : {}),
      }),
    );
    return true;
  }, []);

  const subscribe = useCallback((handler: (event: RealtimeEvent) => void) => {
    listenersRef.current.add(handler);
    return () => {
      listenersRef.current.delete(handler);
    };
  }, []);

  useEffect(() => {
    if (loading) return;

    const token = getToken();
    if (!user || !token) {
      setConnected(false);
      setNotifications([]);
      setUnreadCount(0);
      return;
    }

    let cancelled = false;
    let retryTimer: number | undefined;
    let attempt = 0;
    let socket: WebSocket | null = null;

    const connect = () => {
      if (cancelled) return;
      try {
        socket = new WebSocket(buildWebSocketUrl(token));
      } catch {
        retryTimer = window.setTimeout(connect, 3000);
        return;
      }
      socketRef.current = socket;

      socket.onopen = () => {
        attempt = 0;
        setConnected(true);
        void refreshNotifications();
      };

      socket.onmessage = (rawEvent) => {
        let event: RealtimeEvent;
        try {
          event = JSON.parse(rawEvent.data as string) as RealtimeEvent;
        } catch {
          return;
        }

        if (event.type === "notification") {
          const notification = event.notification as NotificationItem | undefined;
          if (notification) {
            setNotifications((current) =>
              current.some((item) => item.id === notification.id)
                ? current
                : [notification, ...current].slice(0, 30),
            );
            if (!notification.is_read) {
              setUnreadCount((current) => current + 1);
            }
            toast(notification.title, "info");
          }
        }

        if (event.type === "chat.read" && event.reader_id === user.id) {
          void refreshNotifications();
        }

        listenersRef.current.forEach((handler) => handler(event));
      };

      socket.onclose = (event) => {
        setConnected(false);
        if (socketRef.current === socket) socketRef.current = null;
        if (cancelled || event.code === 4401 || event.code === 4403) return;
        const delay = Math.min(1000 * 2 ** attempt, 10000);
        attempt += 1;
        retryTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    void refreshNotifications();
    connect();

    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      const current = socketRef.current;
      socketRef.current = null;
      current?.close();
      setConnected(false);
    };
  }, [user, loading, refreshNotifications, toast]);

  const value = useMemo(
    () => ({
      connected,
      notifications,
      unreadCount,
      refreshNotifications,
      markNotificationRead,
      markAllNotificationsRead,
      sendChat,
      sendChatRead,
      subscribe,
    }),
    [
      connected,
      notifications,
      unreadCount,
      refreshNotifications,
      markNotificationRead,
      markAllNotificationsRead,
      sendChat,
      sendChatRead,
      subscribe,
    ],
  );

  return (
    <RealtimeContext.Provider value={value}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime(): RealtimeContextValue {
  const context = useContext(RealtimeContext);
  if (!context) {
    throw new Error("useRealtime must be used inside RealtimeProvider");
  }
  return context;
}
