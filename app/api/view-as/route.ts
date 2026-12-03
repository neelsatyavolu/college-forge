import { NextRequest } from "next/server";
import { listDocs, readDoc } from "@/lib/doc-store";
import { getAccount, type Account } from "@/lib/session";
import { sameOrigin, sameSite } from "@/lib/same-site";
import { VIEW_COOKIE, VIEW_MARKER_COOKIE, VIEW_MAX_AGE_S, isViewer, signView, viewMarker, viewTarget } from "@/lib/view-as";
import { getSession } from "@/lib/workspace-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200, cookies: string[] = []) => {
  const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(JSON.stringify(data), { status, headers });
};
/** Anyone else gets the same answer as a route that doesn't exist. */
const hidden = () => json({ success: false, error: "Not found." }, 404);

function cookie(name: string, value: string, maxAge: number, httpOnly: boolean): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax${httpOnly ? "; HttpOnly" : ""}${secure}`;
}
const cleared = () => [cookie(VIEW_COOKIE, "", 0, true), cookie(VIEW_MARKER_COOKIE, "", 0, false)];

const brief = (a: Account) => ({ sub: a.sub, name: a.name, email: a.email, lastSignIn: a.lastSignIn });

export async function GET(req: NextRequest) {
  const s = getSession(req);
  if (!s || !isViewer(s.sub)) return hidden();
  try {
    const keys = await listDocs("accounts/");
    const accounts = (await Promise.all(keys.map((k) => readDoc<Account>(k)))).filter((a): a is Account => Boolean(a) && a!.sub !== s.sub);
    const target = viewTarget(req.cookies.get(VIEW_COOKIE)?.value, s);
    const viewing = accounts.find((a) => a.sub === target);
    return json({ success: true, viewing: viewing ? brief(viewing) : null, accounts: accounts.sort((a, b) => b.lastSignIn - a.lastSignIn).map(brief) });
  } catch (error) {
    console.error("[view-as] list failed", error instanceof Error ? error.name : "unknown");
    return json({ success: false, error: "Couldn't load accounts. Try again." }, 500);
  }
}

export async function POST(req: NextRequest) {
  const s = getSession(req);
  if (!s || !isViewer(s.sub)) return hidden();
  if (!sameSite(req)) return json({ success: false, error: "Refused." }, 403);
  const body = (await req.json().catch(() => null)) as { sub?: unknown } | null;
  const sub = typeof body?.sub === "string" && /^[A-Za-z0-9_-]{4,80}$/.test(body.sub) ? body.sub : null;
  const account = sub ? await getAccount(sub) : null;
  if (!account) return json({ success: false, error: "Unknown account." }, 404);
  console.info(`[view-as] start ws=${account.workspaceId.slice(0, 8)}`);
  const token = signView(s.sub, account.sub);
  return json({ success: true }, 200, [cookie(VIEW_COOKIE, token, VIEW_MAX_AGE_S, true), cookie(VIEW_MARKER_COOKIE, viewMarker(token), VIEW_MAX_AGE_S, false)]);
}

export async function DELETE(req: NextRequest) {
  if (!sameOrigin(req)) return json({ success: false, error: "Refused." }, 403);
  return json({ success: true }, 200, cleared());
}
