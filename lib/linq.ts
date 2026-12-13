/**
 * Thin Linq Partner API v3 client (https://api.linqapp.com/api/partner/v3, Bearer token).
 * Endpoints used (docs.linqapp.com/channel/imessage):
 *   POST   /chats                       create chat (first message: NO links allowed)
 *   GET    /chats/{chatId}              chat with handles (participants)
 *   POST   /chats/{chatId}/messages     send into existing chat
 *   POST   /chats/{chatId}/typing       start typing indicator (works in groups too)
 *   POST   /chats/{chatId}/polls        native iMessage poll (>=2 options, no question field, iMessage only)
 */
import { env } from "./env";

export interface ChatHandle {
  id?: string;
  handle: string;
  is_me?: boolean;
  service?: string;
  status?: string;
}
export interface LinqChat {
  id: string;
  is_group: boolean;
  service?: string;
  display_name?: string | null;
  handles?: ChatHandle[];
}
export interface PollEnvelope {
  chat_id: string;
  message_id: string;
  poll: { options: { option_id: string; text: string }[]; total_voters: number };
}
export interface TextPart {
  type: "text";
  value: string;
  mention?: string;
  mention_range?: [number, number];
}

export interface LinqClient {
  sendText(chatId: string, part: string | TextPart): Promise<{ id?: string } | null>;
  startTyping(chatId: string): Promise<void>;
  createPoll(chatId: string, options: string[], idempotencyKey: string): Promise<PollEnvelope>;
  getChat(chatId: string): Promise<LinqChat>;
  createChat(to: string[], text: string): Promise<{ chat?: { id: string } }>;
}

export class LinqError extends Error {
  constructor(public status: number, public body: string) {
    super(`Linq HTTP ${status}: ${body.slice(0, 200)}`);
  }
}

export const URL_IN_TEXT = /\bhttps?:\/\/\S+|\bwww\.\S+/i;

export function createLinqClient(opts: { apiKey?: string; base?: string; from?: string; fetchImpl?: typeof fetch } = {}): LinqClient {
  const apiKey = opts.apiKey ?? env.linqApiKey;
  const base = opts.base ?? env.linqApiBase;
  const from = opts.from ?? env.linqPhone;
  const doFetch = opts.fetchImpl ?? fetch;

  async function call<T>(method: string, path: string, body?: unknown, timeoutMs = 8000): Promise<T> {
    if (!apiKey) throw new Error("LINQ_API_KEY not set");
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await doFetch(`${base}${path}`, {
        method,
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctl.signal,
        cache: "no-store",
      });
      const text = await res.text();
      if (!res.ok) throw new LinqError(res.status, text);
      return (text ? JSON.parse(text) : null) as T;
    } finally {
      clearTimeout(t);
    }
  }

  return {
    sendText: (chatId, part) =>
      call("POST", `/chats/${encodeURIComponent(chatId)}/messages`, {
        message: { parts: [typeof part === "string" ? { type: "text", value: part } : part] },
      }),
    startTyping: async (chatId) => {
      await call("POST", `/chats/${encodeURIComponent(chatId)}/typing`, undefined, 3000).catch(() => undefined);
    },
    createPoll: (chatId, options, idempotencyKey) =>
      call("POST", `/chats/${encodeURIComponent(chatId)}/polls`, {
        poll: { options: options.map((text) => ({ text: text.slice(0, 80) })), idempotency_key: idempotencyKey },
      }),
    getChat: (chatId) => call("GET", `/chats/${encodeURIComponent(chatId)}`),
    createChat: (to, text) => {
      if (URL_IN_TEXT.test(text)) throw new Error("Linq rejects links in the first message of a new chat");
      return call("POST", `/chats`, { from, to, message: { parts: [{ type: "text", value: text }] } });
    },
  };
}
