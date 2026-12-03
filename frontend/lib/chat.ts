import type { ChatMessage } from "@/lib/types";

export function mergeChatMessages(
  current: ChatMessage[],
  ...incoming: ChatMessage[]
): ChatMessage[] {
  const messages = new Map(current.map((message) => [message.id, message]));
  incoming.forEach((message) => messages.set(message.id, message));
  return Array.from(messages.values()).sort((a, b) => {
    const byTime = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    return byTime || a.id - b.id;
  });
}
