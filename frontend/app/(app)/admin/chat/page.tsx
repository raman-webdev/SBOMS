"use client";

import { MessageSquare, Users } from "lucide-react";
import { useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { ChatPanel } from "@/components/chat/ChatPanel";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState, FullPageLoader, Skeleton } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuth } from "@/context/AuthProvider";
import { useRealtime, type RealtimeEvent } from "@/context/RealtimeProvider";
import { useToast } from "@/context/ToastProvider";
import { api, getErrorMessage } from "@/lib/api";
import { mergeChatMessages } from "@/lib/chat";
import { formatTime, initials } from "@/lib/format";
import type {
  ChatMessage,
  Conversation,
  ConversationDetail,
} from "@/lib/types";

function AdminChatContent() {
  const { user } = useAuth();
  const { toast } = useToast();
  const {
    connected,
    sendChat,
    sendChatRead,
    subscribe,
    refreshNotifications,
  } = useRealtime();
  const searchParams = useSearchParams();
  const requestedParam = searchParams.get("customer");
  const requestedId = requestedParam ? Number(requestedParam) : null;
  const requestedRef = useRef<number | null>(null);
  const appliedRequestRef = useRef<number | null>(null);
  const selectedRef = useRef<number | null>(null);
  const threadRequestRef = useRef(0);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [listError, setListError] = useState("");
  const [threadError, setThreadError] = useState("");

  useEffect(() => {
    requestedRef.current =
      requestedId && Number.isFinite(requestedId) && requestedId > 0
        ? requestedId
        : null;
    appliedRequestRef.current = null;
  }, [requestedId]);

  useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);

  const loadConversations = useCallback(async () => {
    try {
      const { data } = await api.get<Conversation[]>("/admin/chat/conversations");
      setConversations(data);
      setListError("");
      setSelectedId((current) => {
        if (current && data.some((item) => item.customer.id === current)) {
          return current;
        }
        return data[0]?.customer.id ?? null;
      });
    } catch (err) {
      setListError(getErrorMessage(err));
    } finally {
      setLoadingList(false);
    }
  }, []);

  const loadThread = useCallback(
    async (customerId: number) => {
      const requestId = threadRequestRef.current + 1;
      threadRequestRef.current = requestId;
      setLoadingThread(true);
      setThreadError("");
      try {
        const { data } = await api.get<ConversationDetail>(
          `/admin/chat/conversations/${customerId}`,
        );
        if (threadRequestRef.current !== requestId) return;
        setMessages((current) => mergeChatMessages(current, ...data.messages));
        setConversations((current) =>
          current.map((item) =>
            item.customer.id === customerId
              ? { ...item, unread_count: 0 }
              : item,
          ),
        );
        await refreshNotifications();
      } catch (err) {
        if (threadRequestRef.current === requestId) {
          setThreadError(getErrorMessage(err));
        }
      } finally {
        if (threadRequestRef.current === requestId) {
          setLoadingThread(false);
        }
      }
    },
    [refreshNotifications],
  );

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (selectedId) void loadThread(selectedId);
  }, [selectedId, loadThread]);

  useEffect(() => {
    const requested = requestedRef.current;
    if (
      requested &&
      appliedRequestRef.current !== requested &&
      conversations.some((item) => item.customer.id === requested)
    ) {
      appliedRequestRef.current = requested;
      setSelectedId(requested);
    }
  }, [conversations]);

  useEffect(() => {
    if (!user) return;
    return subscribe((event: RealtimeEvent) => {
      if (event.type === "chat.message") {
        const message = event.message as ChatMessage | undefined;
        const customerId = event.customer_id as number | undefined;
        if (!message || !customerId) return;
        if (customerId === selectedRef.current) {
          setMessages((current) => mergeChatMessages(current, message));
          if (message.sender_id !== user.id) {
            sendChatRead(customerId);
          }
        }
        void loadConversations();
      }
      if (event.type === "error") {
        toast(
          typeof event.detail === "string" ? event.detail : "Message failed",
          "error",
        );
      }
    });
  }, [user, subscribe, sendChatRead, loadConversations, toast]);

  const handleSend = useCallback(
    async (body: string) => {
      if (!selectedId) return false;
      setSending(true);
      try {
        if (sendChat(body, selectedId)) return true;
        const { data } = await api.post<ChatMessage>(
          `/admin/chat/conversations/${selectedId}/messages`,
          { body },
        );
        setMessages((current) => mergeChatMessages(current, data));
        return true;
      } catch (err) {
        toast(getErrorMessage(err), "error");
        return false;
      } finally {
        setSending(false);
      }
    },
    [selectedId, sendChat, toast],
  );

  const selected = conversations.find(
    (item) => item.customer.id === selectedId,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support inbox"
        description="Reply to customer questions with live updates."
        action={
          <Badge tone={connected ? "green" : "slate"}>
            {connected ? "Live connection" : "Reconnecting…"}
          </Badge>
        }
      />

      <Card className="overflow-hidden">
        <div className="grid h-[calc(100vh-13rem)] min-h-[560px] grid-rows-[minmax(0,13rem)_minmax(0,1fr)] lg:grid-cols-[320px_1fr] lg:grid-rows-1">
          <aside className="flex min-h-0 flex-col border-b border-slate-200 bg-white lg:border-b-0 lg:border-r">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Customers
                </h2>
              </div>
              <span className="text-xs text-slate-400">
                {conversations.length}
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {loadingList ? (
                <div className="space-y-2 p-3">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              ) : listError ? (
                <div className="p-3">
                  <ErrorState message={listError} onRetry={loadConversations} />
                </div>
              ) : conversations.length === 0 ? (
                <div className="p-3">
                  <EmptyState
                    icon={<MessageSquare className="h-6 w-6" />}
                    title="No customers yet"
                    description="Customer conversations will appear here."
                  />
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {conversations.map((conversation) => {
                    const active = conversation.customer.id === selectedId;
                    return (
                      <li key={conversation.id}>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedId(conversation.customer.id)
                          }
                          className={`flex w-full items-start gap-3 px-3 py-3 text-left transition ${
                            active
                              ? "bg-brand-50/70"
                              : "bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
                            {initials(conversation.customer.full_name)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-sm font-medium text-slate-900">
                                {conversation.customer.full_name}
                              </p>
                              {conversation.last_message ? (
                                <span className="shrink-0 text-[10px] text-slate-400">
                                  {formatTime(conversation.last_message.created_at)}
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <p className="truncate text-xs text-slate-500">
                                {conversation.last_message
                                  ? `${
                                      conversation.last_message.sender_id ===
                                      conversation.customer.id
                                        ? ""
                                        : "You: "
                                    }${conversation.last_message.body}`
                                  : "No messages yet"}
                              </p>
                              {conversation.unread_count > 0 ? (
                                <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">
                                  {conversation.unread_count}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </aside>

          <section className="flex min-h-0 flex-col bg-white">
            {selected ? (
              <>
                <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700 ring-1 ring-brand-200">
                    {initials(selected.customer.full_name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {selected.customer.full_name}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {selected.customer.email}
                    </p>
                  </div>
                </div>
                <div className="min-h-0 flex-1">
                  {loadingThread ? (
                    <div className="space-y-3 p-6">
                      <Skeleton className="h-16 w-64" />
                      <Skeleton className="ml-auto h-16 w-72" />
                      <Skeleton className="h-12 w-48" />
                    </div>
                  ) : threadError ? (
                    <div className="p-4">
                      <ErrorState
                        message={threadError}
                        onRetry={() => loadThread(selected.customer.id)}
                      />
                    </div>
                  ) : user ? (
                    <ChatPanel
                      messages={messages}
                      currentUserId={user.id}
                      onSend={handleSend}
                      sending={sending}
                      emptyTitle="No messages yet"
                      emptyDescription={`Send a message to ${selected.customer.full_name} to get the conversation started.`}
                    />
                  ) : null}
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-6">
                <EmptyState
                  icon={<MessageSquare className="h-6 w-6" />}
                  title="Select a conversation"
                  description="Choose a customer to view and reply to their messages."
                />
              </div>
            )}
          </section>
        </div>
      </Card>
    </div>
  );
}

export default function AdminChatPage() {
  return (
    <Suspense fallback={<FullPageLoader label="Loading support inbox…" />}>
      <AdminChatContent />
    </Suspense>
  );
}
