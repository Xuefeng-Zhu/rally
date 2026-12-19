import { randomUUID } from "node:crypto";
import type { InboundMessage } from "./agent";
import { env } from "./env";

// A WhatsApp chat ID is only unique inside its own channel.
export const WA = "wa:";
export const WINDOW_MS = 24 * 60 * 60 * 1000;

interface WhatsAppEvent {
  type?: string;
  id?: string;
  data?: {
    customer?: string;
    customer_kind?: string;
    chat_id?: string;
    message?: { chat_id?: string; direction?: string; created_at?: string; parts?: { type: string; body?: string }[] };
  };
}

export function parseWhatsApp(evt: WhatsAppEvent | null): InboundMessage | null {
  const data = evt?.data;
  const m = data?.message;
  if (evt?.type !== "message.received" || typeof evt.id !== "string" || !evt.id ||
      m?.direction !== "inbound" || typeof m.chat_id !== "string" || !m.chat_id ||
      (data?.chat_id && data.chat_id !== m.chat_id) || typeof data?.customer !== "string" ||
      !data.customer || !Array.isArray(m.parts)) return null;
  const text = m.parts.filter(p => p?.type === "text" && typeof p.body === "string").map(p => p.body).join("\n").trim();
  if (!text) return null;
  // message.from is the business line. A customer can also have a private username ID.
  const sender = data.customer_kind !== "username_identifier" && /^\+?\d{6,15}$/.test(data.customer)
    ? "+" + data.customer.replace(/^\+/, "") : "wa-user:" + data.customer;
  return {
    eventId: WA + evt.id, chatId: WA + m.chat_id, sender, text, service: "WhatsApp",
    isGroup: false, mentionedMe: false, sentAt: Date.parse(m.created_at ?? "") || undefined,
  };
}

export async function sendWhatsApp(chat: string, text: string, key: string = randomUUID()) {
  if (!env.waKey || !chat.startsWith(WA) || !chat.slice(WA.length)) throw new Error("WhatsApp unavailable");
  const id = encodeURIComponent(chat.slice(WA.length));
  const url = `https://whatsapp.messages.api.linqapp.com/v1/chats/${id}/messages`;
  const request = {
    method: "POST", headers: {
      Authorization: `Bearer ${env.waKey}`, "Content-Type": "application/json", "Idempotency-Key": key,
    },
    body: JSON.stringify({ parts: [{ type: "text", body: text }] }),
  };
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { ...request, signal: AbortSignal.timeout(4500) }).catch(() => null);
    if (res?.ok) return;
    if (attempt || (res && res.status < 500)) throw new Error(`WhatsApp send failed (${res?.status ?? "network"})`);
  }
}
