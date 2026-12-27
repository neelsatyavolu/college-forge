import { NextRequest } from "next/server";
import { PAY_MAJOR_NOTE, PAY_NOTE, PAY_OVERALL_NOTE, payRanking } from "@/lib/federal-data";
import { FORGE, MAJOR_KEYS } from "@/lib/forge-list";
import { rankingLogo } from "@/lib/forge-logos";

export const runtime = "nodejs";

/** GET ?major=cs: the Pay list (Official rankings): colleges by published federal pay, overall or in one major. Public data. */
export async function GET(req: NextRequest) {
  const major = req.nextUrl.searchParams.get("major");
  if (major && !MAJOR_KEYS.includes(major)) return Response.json({ error: "Unknown major." }, { status: 400 });
  return Response.json(
    { major: major || null, note: major ? `${PAY_NOTE} ${PAY_MAJOR_NOTE}` : PAY_OVERALL_NOTE, release: FORGE.meta.release["Field-of-Study"].release, majors: FORGE.meta.majors.map(({ key, label }) => ({ key, label })), rows: payRanking(major).map((r) => ({ ...r, logo: rankingLogo(r.id, r.name) })) },
    { headers: { "cache-control": "public, max-age=3600, s-maxage=86400" } },
  );
}
