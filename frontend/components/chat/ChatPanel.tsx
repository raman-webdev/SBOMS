"use client";

import { MessageSquare, SendHorizontal } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import { Button } from "@/components/ui/Button";
import { formatTime } from "@/lib/format";
import type { ChatMessage } from "@/lib/types";

export function ChatPanel({
  messages,
  currentUserId,
  onSend,
  sending,
  emptyTitle = "Start the conversation",
  emptyDescription = "Send a message and our team will reply here.",
}: {
  messages: ChatMessage[];
  currentUserId: number;
  onSend: (body: string) => Promise<boolean>;
  sending: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const [body, setBody] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    const container = scrollRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages.length]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = body.trim();
    if (!value || sending) return;
    const sent = await onSend(value);
    if (sent) setBody("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        ref={scrollRef}
        className="flex-1 space-y-4 overflow-y-auto bg-slate-50/60 px-4 py-5 sm:px-6"
      >
        {messages.length === 0 ? (
          <div className="flex h-full min-h-48 flex-col items-center justify-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand-600 ring-1 ring-slate-200">
              <MessageSquare className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900">{emptyTitle}</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">
              {emptyDescription}
            </p>
          </div>
        ) : (
          messages.map((message) => {
            const own = message.sender_id === currentUserId;
            return (
              <div
                key={message.id}
                className={`flex ${own ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[75%] ${
                    own ? "items-end" : "items-start"
                  } flex flex-col`}
                >
                  {!own ? (
                    <p className="mb-1 px-1 text-[11px] font-medium text-slate-500">
                      {message.sender.full_name}
                    </p>
                  ) : null}
                  <div
                    className={`whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-6 ${
                      own
                        ? "rounded-br-md bg-brand-600 text-white"
                        : "rounded-bl-md border border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    {message.body}
                  </div>
                  <p className="mt-1 px-1 text-[10px] text-slate-400">
                    {formatTime(message.created_at)}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="flex items-end gap-2 border-t border-slate-200 bg-white p-3 sm:p-4"
      >
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={handleKeyDown}
          rows={2}
          maxLength={2000}
          placeholder="Write a message…"
          className="min-h-[44px] flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <Button
          type="submit"
          disabled={!body.trim() || sending}
          loading={sending}
          className="h-11"
        >
          <SendHorizontal className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </Button>
      </form>
    </div>
  );
}
