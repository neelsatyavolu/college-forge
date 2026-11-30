/**
 * Saved Copilot conversations, so a student can reopen an old chat and carry on. Stored in its own blob key
 * (store.ts copilotChatsKey), never in the workspace document, so share links, exports and AI context leave it out.
 */
export const MAX_CHATS = 50;
export const MAX_MESSAGES = 200;
export const MAX_MESSAGE_LEN = 20_000;
export const TITLE_LEN = 80;

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type SavedChat = { id: string; title: string; createdAt: string; updatedAt: string; messages: ChatMessage[] };
export type ChatHistoryDoc = { chats: SavedChat[] };
export type ChatSummary = { id: string; title: string; updatedAt: string; count: number };

export class ChatHistoryInputError extends Error {}

const ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

function cleanMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatMessage[] = [];
  for (const m of raw) {
    if (!m || typeof m !== "object") continue;
    const { role, content } = m as { role?: unknown; content?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof content !== "string" || !content.trim()) continue;
    out.push({ role, content: content.slice(0, MAX_MESSAGE_LEN) });
  }
  return out.slice(-MAX_MESSAGES);
}

/** The first thing the student asked, on one line. */
export function titleFor(messages: ChatMessage[]): string {
  const first = messages.find((m) => m.role === "user")?.content || "Conversation";
  const line = first.replace(/\s+/g, " ").trim();
  return line.length > TITLE_LEN ? line.slice(0, TITLE_LEN - 1).trimEnd() + "…" : line;
}

/** A stored doc, or an empty one when nothing (or something unreadable) is stored. */
export function decodeChatHistory(text: string | null): ChatHistoryDoc {
  if (!text) return { chats: [] };
  try {
    const parsed = JSON.parse(text) as { chats?: unknown };
    if (!Array.isArray(parsed.chats)) return { chats: [] };
    const chats = parsed.chats.flatMap((c): SavedChat[] => {
      if (!c || typeof c !== "object") return [];
      const { id, title, createdAt, updatedAt, messages } = c as Record<string, unknown>;
      const msgs = cleanMessages(messages);
      if (typeof id !== "string" || !ID_RE.test(id) || !msgs.length) return [];
      const at = typeof updatedAt === "string" ? updatedAt : "";
      return [{ id, title: typeof title === "string" && title ? title.slice(0, TITLE_LEN) : titleFor(msgs), createdAt: typeof createdAt === "string" ? createdAt : at, updatedAt: at, messages: msgs }];
    });
    return { chats: chats.slice(0, MAX_CHATS) };
  } catch {
    return { chats: [] };
  }
}

/** Saves one conversation (new or continued), newest first; the oldest drop off past MAX_CHATS. */
export function saveChat(doc: ChatHistoryDoc, input: unknown, now: string): { doc: ChatHistoryDoc; chat: SavedChat } {
  const { id, messages } = (input && typeof input === "object" ? input : {}) as { id?: unknown; messages?: unknown };
  if (typeof id !== "string" || !ID_RE.test(id)) throw new ChatHistoryInputError("Invalid conversation id.");
  const msgs = cleanMessages(messages);
  if (!msgs.length) throw new ChatHistoryInputError("Nothing to save.");
  const old = doc.chats.find((c) => c.id === id);
  const chat: SavedChat = { id, title: old?.title || titleFor(msgs), createdAt: old?.createdAt || now, updatedAt: now, messages: msgs };
  return { doc: { chats: [chat, ...doc.chats.filter((c) => c.id !== id)].slice(0, MAX_CHATS) }, chat };
}

export function deleteChat(doc: ChatHistoryDoc, id: string): ChatHistoryDoc {
  return { chats: doc.chats.filter((c) => c.id !== id) };
}

const TOOL_MESSAGES = 40;
const TOOL_MESSAGE_LEN = 2_000;

/**
 * The get_past_chats tool's answer: the list (optionally only chats mentioning `search`), or one chat's
 * latest messages, trimmed so a long chat can't fill the model's context.
 */
export function pastChatsResult(doc: ChatHistoryDoc, opts: { id?: string; search?: string }): unknown {
  if (opts.id) {
    const chat = doc.chats.find((c) => c.id === opts.id);
    if (!chat) return { error: `No saved chat with id ${opts.id}. Call get_past_chats without an id to list them.` };
    const shown = chat.messages.slice(-TOOL_MESSAGES);
    return {
      id: chat.id, title: chat.title, updatedAt: chat.updatedAt,
      ...(shown.length < chat.messages.length ? { note: `Showing the last ${shown.length} of ${chat.messages.length} messages.` } : {}),
      messages: shown.map((m) => ({ role: m.role, content: m.content.length > TOOL_MESSAGE_LEN ? m.content.slice(0, TOOL_MESSAGE_LEN) + "…" : m.content })),
    };
  }
  const q = (opts.search || "").trim().toLowerCase();
  const chats = q ? doc.chats.filter((c) => c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q))) : doc.chats;
  return { chats: summaries({ chats }), ...(chats.length ? {} : { note: q ? `No saved chat mentions "${opts.search}".` : "No saved chats yet." }) };
}

export function summaries(doc: ChatHistoryDoc): ChatSummary[] {
  return doc.chats.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, count: c.messages.length }));
}
