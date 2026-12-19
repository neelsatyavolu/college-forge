import { readDoc, writeDoc } from "./doc-store";

/**
 * A deleted workspace keeps one record: its owner document (`workspace-owner/<id>.json`, the same key
 * lib/session.ts uses for ownership) rewritten to `{ deletedAt }`, with no account in it. That one record
 * - turns away an anonymous `cf_workspace` cookie with this id (any owner record means "not anonymous"),
 * - stops the workspace document from being created again (lib/store.ts checks it only on creation), and
 * - makes background writers that started before the deletion (portal checks, research token refresh,
 *   copilot saves) skip their write.
 * It is written before anything is deleted, so cleanup never races a writer that checks it.
 */

export class WorkspaceDeletedError extends Error {
  constructor() {
    super("This Forge account was deleted.");
  }
}

const ID = /^[A-Za-z0-9_-]{4,80}$/;
export const ownerKey = (workspaceId: string) => {
  if (!ID.test(workspaceId)) throw new Error("Invalid id");
  return `workspace-owner/${workspaceId}.json`;
};

export type OwnerRecord = { sub?: string; movedTo?: string; deletedAt?: number };

export async function markWorkspaceDeleted(workspaceId: string, now = Date.now()): Promise<void> {
  await writeDoc(ownerKey(workspaceId), { deletedAt: now } satisfies OwnerRecord);
}

export async function isWorkspaceDeleted(workspaceId: string): Promise<boolean> {
  if (!ID.test(workspaceId)) return false;
  return typeof (await readDoc<OwnerRecord>(ownerKey(workspaceId)))?.deletedAt === "number";
}

/** For writers that save on their own (not through the workspace document): throws once the workspace is deleted. */
export async function refuseIfDeleted(workspaceId: string): Promise<void> {
  if (await isWorkspaceDeleted(workspaceId)) throw new WorkspaceDeletedError();
}

/** Whether any owner record exists (an account's, a sign-in claim, or a tombstone): such an id is never anonymous. */
export async function isClaimed(workspaceId: string): Promise<boolean> {
  if (!ID.test(workspaceId)) return true;
  return (await readDoc<OwnerRecord>(ownerKey(workspaceId))) !== null;
}
