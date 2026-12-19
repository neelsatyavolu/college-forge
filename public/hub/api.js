// Shared fetch helpers for the hub (Babel-loaded as a plain script).
window.cfApi = {
  async getWorkspace() {
    const res = await fetch("/api/workspace", { credentials: "same-origin" });
    if (!res.ok) throw new Error("Failed to load workspace");
    return res.json();
  },

  async patch(patch) {
    const res = await fetch("/api/workspace", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) {
      // A 409 carries the latest workspace so the editor can show it and keep the draft.
      throw Object.assign(new Error((j && j.error) || "Save failed"), { status: res.status, data: j && j.data });
    }
    return j.data;
  },

  async postAction(action, body) {
    const res = await fetch("/api/workspace", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, ...body }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) {
      throw new Error((j && j.error) || "Request failed");
    }
    return j;
  },

  /** Imported Maia scattergrams (private to this workspace), or null when none. */
  async getScattergrams() {
    const res = await fetch("/api/workspace/scattergrams", { credentials: "same-origin", cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) throw new Error((j && j.error) || "Couldn't load scattergrams.");
    return j.data;
  },

  /** A list school's personalized numbers for its detail page: major fit, academic fit, logo (lib/school-detail.ts). */
  async schoolInsights(slug) {
    const res = await fetch("/api/workspace/school?slug=" + encodeURIComponent(slug), { credentials: "same-origin", cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) throw new Error((j && j.error) || "Couldn't load your fit for this school.");
    return j.data;
  },

  /** Which scattergram platform is connected and until when, or null. Never the sign-in itself. */
  async getScatterConnection() {
    const res = await fetch("/api/workspace/scattergrams/connect", { credentials: "same-origin", cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) throw new Error((j && j.error) || "Couldn't check the connection.");
    return j.data;
  },

  async disconnectScatter() {
    const res = await fetch("/api/workspace/scattergrams/connect", { method: "DELETE", credentials: "same-origin" });
    if (!res.ok) throw new Error("Disconnect failed");
  },

  /** One college from the connected platform. Resolves with the server's JSON, including errors and candidates. */
  async lookupScattergram(slug, opts = {}) {
    const res = await fetch("/api/workspace/scattergrams/lookup", {
      method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug, ...(opts.refresh ? { refresh: true } : {}), ...(opts.scid ? { scid: opts.scid } : {}) }),
    });
    const j = await res.json().catch(() => null);
    return j || { success: false, error: `Couldn't reach College Forge (${res.status}). Try again.` };
  },

  async deleteScattergrams() {
    const res = await fetch("/api/workspace/scattergrams", { method: "DELETE", credentials: "same-origin" });
    if (!res.ok) throw new Error("Delete failed");
  },

  async me() {
    const res = await fetch("/api/me", { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) throw new Error("Couldn't reach Forge");
    return res.json();
  },

  /** Applications tracker: GET the list, or POST one action ({ action, ... }). */
  async applications(body) {
    const res = await fetch("/api/applications", body ? {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    } : { credentials: "same-origin", cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (res.status === 401) { window.location.reload(); throw new Error("Please sign in again."); }
    if (!res.ok || j.success === false) throw new Error((j && j.error) || "That didn't save. Try again.");
    return j;
  },

  /**
   * Verify with Duo: sends a push and resolves with the check's answer. The server streams lines of JSON;
   * `onCode` gets Duo Verified Push's code (typed into Duo Mobile) as soon as the push is out.
   */
  async verifyDuo(id, onCode) {
    const res = await fetch("/api/applications", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "verify-duo", id }),
    });
    if (res.status === 401) { window.location.reload(); throw new Error("Please sign in again."); }
    if (!res.ok || !res.body) {
      const j = await res.json().catch(() => ({}));
      throw new Error((j && j.error) || "Verifying with Duo failed. Try again.");
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let final = null;
    const take = (line) => {
      if (!line.trim()) return;
      let v;
      try { v = JSON.parse(line); } catch (e) { return; }
      if (v && typeof v.duoCode === "string") { if (onCode) onCode(v.duoCode); }
      else if (v && typeof v.success === "boolean") final = v;
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl = buffer.indexOf("\n");
      while (nl >= 0) { take(buffer.slice(0, nl)); buffer = buffer.slice(nl + 1); nl = buffer.indexOf("\n"); }
    }
    take(buffer);
    if (!final || final.success === false) throw new Error((final && final.error) || "Verifying with Duo failed. Try again.");
    return final;
  },

  async catalog() {
    if (!this._catalog) {
      this._catalog = fetch("/api/applications/catalog").then((r) => {
        if (!r.ok) throw new Error("Couldn't load the school list");
        return r.json();
      }).catch((e) => { this._catalog = null; throw e; });
    }
    return this._catalog;
  },

  async connections(revokeId) {
    const res = await fetch("/api/connections", revokeId ? {
      method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: revokeId }),
    } : { credentials: "same-origin", cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) throw new Error("Couldn't load connected assistants.");
    return j.data || [];
  },

  async signOut() {
    const res = await fetch("/api/xanom/logout", { method: "POST", credentials: "same-origin" });
    if (!res.ok) throw new Error("Couldn't sign out. Try again.");
  },

  /**
   * Deletes the Forge account and all its Forge data (app/api/me DELETE). The server signs this browser out.
   * `expect` is what this page shows ({ email, draftStorageKey }); the server refuses if another account signed in since.
   */
  async deleteAccount(expect) {
    const res = await fetch("/api/me", {
      method: "DELETE", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: "DELETE", expect }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) throw new Error(j.error || "Couldn't delete your account. Try again.");
  },

  exportUrl(format) {
    return "/api/workspace/export?format=" + encodeURIComponent(format);
  },
};
