"use client";

import { useEffect, useState } from "react";
import { THEME_BOOTSTRAP } from "@/lib/theme-bootstrap";
import { ForgeBrand } from "../brand";

type Row = { sub: string; name: string; email: string; lastSignIn: number };

/** Pick an account to open read-only. The API answers "Not found" to anyone who isn't allowed to view. */
export default function ViewAsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    fetch("/api/view-as", { credentials: "same-origin" })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(r.status === 404 ? "Page not found." : body.error);
        setRows(body.accounts);
      })
      .catch((e: Error) => setError(e.message || "Couldn't load accounts."));
  }, []);

  const view = async (sub: string) => {
    setError("");
    const r = await fetch("/api/view-as", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub }) });
    if (r.ok) window.location.assign("/hub/index.html");
    else setError("Couldn't open that account. Try again.");
  };

  const q = query.trim().toLowerCase();
  const shown = (rows ?? []).filter((a) => !q || `${a.name} ${a.email}`.toLowerCase().includes(q));
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/styles.css" />
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/hub/shell.css" />
      <main style={{ maxWidth: 640, margin: "0 auto", padding: "28px 20px 48px" }}>
        <ForgeBrand href="/hub/index.html" label="Forge home" />
        <h1 style={{ margin: "36px 0 4px", fontSize: 28, fontWeight: 600, letterSpacing: "-.025em" }}>View as a student</h1>
        <p style={{ margin: "0 0 20px", color: "var(--mute)" }}>Opens their hub read-only for up to an hour.</p>
        {error && <p role="alert" className="fg-alert is-bad">{error}</p>}
        {!rows && !error && <p role="status" style={{ color: "var(--mute)" }}>Loading accounts…</p>}
        {rows && (
          <>
            <input type="search" aria-label="Search accounts" placeholder="Search name or email" value={query} onChange={(e) => setQuery(e.target.value)} style={{ width: "100%" }} />
            {!shown.length && <p role="status" style={{ marginTop: 20, color: "var(--mute)" }}>No account matches that search.</p>}
            <ul style={{ listStyle: "none", margin: "12px 0 0", padding: 0 }}>
              {shown.map((a) => (
                <li key={a.sub} className="fg-row">
                  <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                    <strong>{a.name || "No name"}</strong>
                    <br />
                    <small style={{ color: "var(--mute)", fontSize: 13 }}>{a.email} · last signed in {new Date(a.lastSignIn).toLocaleDateString()}</small>
                  </span>
                  <button type="button" className="fg-btn fg-btn--sm" onClick={() => view(a.sub)}>View</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </>
  );
}
