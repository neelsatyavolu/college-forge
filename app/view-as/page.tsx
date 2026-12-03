"use client";

import { useEffect, useState } from "react";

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
    <main style={{ maxWidth: 640, margin: "0 auto", padding: "40px 20px", fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ fontSize: 24, margin: "0 0 6px" }}>View as a student</h1>
      <p style={{ margin: "0 0 20px", opacity: 0.7 }}>Opens their hub read-only for up to an hour.</p>
      {error && <p role="alert">{error}</p>}
      {rows && (
        <>
          <input aria-label="Search accounts" placeholder="Search name or email" value={query} onChange={(e) => setQuery(e.target.value)} style={{ width: "100%", padding: "10px 12px", font: "inherit", boxSizing: "border-box" }} />
          <ul style={{ listStyle: "none", padding: 0 }}>
            {shown.map((a) => (
              <li key={a.sub} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: "1px solid rgba(128,128,128,.3)" }}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                  {a.name || "(no name)"}
                  <br />
                  <small style={{ opacity: 0.7 }}>{a.email} · last signed in {new Date(a.lastSignIn).toLocaleDateString()}</small>
                </span>
                <button type="button" onClick={() => view(a.sub)} style={{ padding: "8px 14px", font: "inherit", cursor: "pointer" }}>View</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
