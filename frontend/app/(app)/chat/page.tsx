"use client";

import { MessageSquare } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { ChatPanel } from "@/components/chat/ChatPanel";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { ErrorState, Skeleton } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuth } from "@/context/AuthProvider";
import { useRealtime, type RealtimeEvent } from "@/context/RealtimeProvider";
import { useToast } from "@/context/ToastProvider";
import { api, getErrorMessage } from "@/lib/api";
import { mergeChatMessages } from "@/lib/chat";
import type { ChatMessage, ConversationDetail } from "@/lib/types";

export default function CustomerChatPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const {
    connected,
    sendChat,
    sendChatRead,
    subscribe,
    refreshNotifications,
  } = useRealtime();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (user?.role === "ADMIN") {
      router.replace("/admin/chat");
    }
  }, [user, router]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get<ConversationDetail>("/chat/conversation");
      setMessages((current) => mergeChatMessages(current, ...data.messages));
      await refreshNotifications();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [refreshNotifications]);

  useEffect(() => {
    if (user?.role === "CUSTOMER") void load();
  }, [user, load]);

  useEffect(() => {
    if (!user) return;
    return subscribe((event: RealtimeEvent) => {
      if (event.type === "chat.message") {
        const message = event.message as ChatMessage | undefined;
        if (!message) return;
        setMessages((current) => mergeChatMessages(current, message));
        if (message.sender_id !== user.id) {
          if (!sendChatRead()) {
            void api.post("/chat/read").then(() => refreshNotifications()).catch(() => undefined);
          }
        }
      }
      if (event.type === "error") {
        toast(
          typeof event.detail === "string" ? event.detail : "Message failed",
          "error",
        );
      }
    });
  }, [user, subscribe, sendChatRead, refreshNotifications, toast]);

  const handleSend = useCallback(
    async (body: string) => {
      setSending(true);
      try {
        if (sendChat(body)) return true;
        const { data } = await api.post<ChatMessage>("/chat/messages", { body });
        setMessages((current) => mergeChatMessages(current, data));
        return true;
      } catch (err) {
        toast(getErrorMessage(err), "error");
        return false;
      } finally {
        setSending(false);
      }
    },
    [sendChat, toast],
  );

  if (user?.role === "ADMIN") return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support chat"
        description="Message the SBOMS team and get updates in real time."
        action={
          <Badge tone={connected ? "green" : "slate"}>
            {connected ? "Live connection" : "Reconnecting…"}
          </Badge>
        }
      />

      {error ? <ErrorState message={error} onRetry={load} /> : null}

      <Card className="overflow-hidden">
        <div className="flex h-[calc(100vh-13rem)] min-h-[480px] flex-col">
          {loading ? (
            <div className="space-y-3 p-6">
              <Skeleton className="ml-auto h-16 w-64" />
              <Skeleton className="h-16 w-72" />
              <Skeleton className="ml-auto h-12 w-48" />
            </div>
          ) : user ? (
            <ChatPanel
              messages={messages}
              currentUserId={user.id}
              onSend={handleSend}
              sending={sending}
              emptyTitle="How can we help?"
              emptyDescription="Send a message and an administrator will reply here. You can also ask about any existing booking."
            />
          ) : (
            <div className="flex flex-1 items-center justify-center">
              <MessageSquare className="h-8 w-8 text-slate-300" />
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
