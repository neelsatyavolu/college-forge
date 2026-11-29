import { NextRequest } from "next/server";
import { deleteCopilotChatsText, readCopilotChatsText, writeCopilotChatsText } from "@/lib/store";
import { getWorkspaceId } from "@/lib/workspace-cookie";
import { sameOrigin, sameSite } from "@/lib/same-site";
import { ChatHistoryInputError, decodeChatHistory, deleteChat, saveChat, summaries } from "@/lib/copilot-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    body = await req.json();
  } catch {
    return json({ success: false, error: "Invalid JSON body." }, 400, setCookie);
  }
  try {
    const existing = decodeChatHistory(await readCopilotChatsText(id));
    const { doc, chat } = saveChat(existing, body, new Date().toISOString());
    await writeCopilotChatsText(id, JSON.stringify(doc));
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
  const doc = deleteChat(decodeChatHistory(await readCopilotChatsText(id)), chatId);
  await writeCopilotChatsText(id, JSON.stringify(doc));
  return json({ success: true, data: summaries(doc) }, 200, setCookie);
}
