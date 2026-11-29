import { NextRequest } from "next/server";
import { deleteCopilotChatsText, readCopilotChatsText, updateCopilotChats } from "@/lib/store";
import { getWorkspaceId } from "@/lib/workspace-cookie";
import { sameOrigin, sameSite } from "@/lib/same-site";
import { ChatHistoryInputError, decodeChatHistory, deleteChat, saveChat, summaries, type ChatHistoryDoc, type SavedChat } from "@/lib/copilot-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A full saved chat is at most 200 messages of 20,000 characters; this leaves room for JSON and UTF-8. */
const MAX_BODY_BYTES = 6_000_000;

class TooLarge extends Error {}

/** Reads the body, stopping as soon as it passes MAX_BODY_BYTES, so a huge request is never buffered. */
async function readCappedJson(req: NextRequest): Promise<unknown> {
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > MAX_BODY_BYTES) throw new TooLarge();
  if (!req.body) throw new SyntaxError("empty");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new TooLarge();
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/** The stored doc, re-validated: updateDoc hands back the raw parsed JSON. */
const asDoc = (raw: unknown): ChatHistoryDoc => decodeChatHistory(raw == null ? null : JSON.stringify(raw));

function json(body: unknown, status = 200, setCookie?: string): Response {
  const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store" };
  if (setCookie) headers["set-cookie"] = setCookie;
  return new Response(JSON.stringify(body), { status, headers });
}

/** GET: the list of saved conversations, newest first; with ?id=, that conversation's messages. */
export async function GET(req: NextRequest) {
  const { id, setCookie } = await getWorkspaceId(req);
  const doc = decodeChatHistory(await readCopilotChatsText(id));
  const chatId = req.nextUrl.searchParams.get("id");
  if (!chatId) return json({ success: true, data: summaries(doc) }, 200, setCookie);
  const chat = doc.chats.find((c) => c.id === chatId);
  if (!chat) return json({ success: false, error: "That conversation isn't saved anymore." }, 404, setCookie);
  return json({ success: true, data: chat }, 200, setCookie);
}

/** POST {id, messages}: saves a conversation, replacing an earlier save with the same id. */
export async function POST(req: NextRequest) {
  if (!sameSite(req)) return json({ success: false, error: "Not allowed." }, 403);
  const { id, setCookie } = await getWorkspaceId(req);
  let body: unknown;
  try {
    body = await readCappedJson(req);
  } catch (error) {
    if (error instanceof TooLarge) return json({ success: false, error: "This conversation is too long to save." }, 413, setCookie);
    return json({ success: false, error: "Invalid JSON body." }, 400, setCookie);
  }
  try {
    saveChat({ chats: [] }, body, ""); // validate before touching storage
    let chat: SavedChat | undefined;
    await updateCopilotChats<ChatHistoryDoc>(id, (current) => {
      const saved = saveChat(asDoc(current), body, new Date().toISOString());
      chat = saved.chat;
      return saved.doc;
    });
    if (!chat) throw new Error("not saved");
    return json({ success: true, data: { id: chat.id, title: chat.title, updatedAt: chat.updatedAt, count: chat.messages.length } }, 200, setCookie);
  } catch (error) {
    if (error instanceof ChatHistoryInputError) return json({ success: false, error: error.message }, 400, setCookie);
    console.error("[copilot-chats] save failed", error instanceof Error ? error.name : "unknown");
    return json({ success: false, error: "Couldn't save this conversation." }, 500, setCookie);
  }
}

/** DELETE ?id=: removes one conversation; with no id, every saved conversation. */
export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return json({ success: false, error: "Not allowed." }, 403);
  const { id, setCookie } = await getWorkspaceId(req);
  const chatId = req.nextUrl.searchParams.get("id");
  if (!chatId) {
    await deleteCopilotChatsText(id);
    return json({ success: true, data: [] }, 200, setCookie);
  }
  const doc = await updateCopilotChats<ChatHistoryDoc>(id, (current) => deleteChat(asDoc(current), chatId));
  return json({ success: true, data: summaries(doc) }, 200, setCookie);
}
