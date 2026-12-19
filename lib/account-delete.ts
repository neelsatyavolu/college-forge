import { deleteFeedRecord } from "./calendar-feed";
import { deleteLetters } from "./decision-letters";
import { deleteAllDuoTrust } from "./duo-trust";
import { deleteGptzero } from "./gptzero-login";
import { deleteInbox, findInbox, type InboxFound } from "./inbox";
import { deleteAllDevices } from "./notify/devices";
import { deleteNotifyState } from "./notify/send";
import { revokeAllGrants } from "./oauth";
import { deletePangram } from "./pangram-login";
import { leaveAllStudents, removeAllParents } from "./parents";
import { deleteAllLogins } from "./portal-logins";
import { deleteAllSetup } from "./portal-setup";
import { dropReleaseChecks } from "./release-checks";
import { deleteAccountRecords, findAnonymousClaims, getAccount, ownerOf } from "./session";
import { deleteRecovery, deleteShare, getRecovery, getShare } from "./share-store";
import { deleteWorkspaceData, peekWorkspace, type Workspace } from "./store";
import { deleteAutocheckIndex } from "./tracker-service";
import { isWorkspaceDeleted, markWorkspaceDeleted } from "./workspace-tombstone";

/**
 * Deletes a Forge account and everything Forge keeps for it (App Store guideline 5.1.1(v)). The Xanom sign-in
 * account is a separate identity service and stays.
 *
 * The target is the signed session only, never anything the caller sends. The caller does send what its page
 * shows (the account's email and the workspace's draftStorageKey), and a mismatch is refused: a tab left open
 * on another account can't delete the one signed in now. Every step is idempotent and failures throw, so a
 * retry after a partial failure finishes the job. Order matters:
 *  0. reads only: the account checks and every scan across accounts, so a failed read changes nothing;
 *  1. the workspace is marked deleted first (lib/workspace-tombstone.ts), so nothing recreates it or re-saves
 *     its secrets while the rest runs;
 *  2. access other people hold (followers, share links, recovery code, calendar feed) ends;
 *  3. the account's own data goes, and its place on other students' lists when it follows them;
 *  4. sign-ins (OAuth grants) and the account record go last, so the iPhone app can still retry until then.
 */

export class AccountDeleteError extends Error {}

/** What the page that asked shows: the signed-in email and the workspace it loaded. */
export type DeleteExpectation = { email: string; draftStorageKey: string };

const MISMATCH = "This page is showing a different account than the one signed in now. Reload and try again.";

export async function deleteAccount(session: { sub: string; workspaceId: string; email: string }, expect: DeleteExpectation): Promise<void> {
  const { sub, workspaceId } = session;
  const [account, owner] = await Promise.all([getAccount(sub), ownerOf(workspaceId)]);
  // Signed sessions always carry the account's own workspace; anything else is refused rather than guessed at.
  if ((owner && owner !== sub) || (account && account.workspaceId !== workspaceId)) {
    throw new AccountDeleteError("This sign-in doesn't match the account. Sign out, sign in again, then retry.");
  }
  const [ws, resuming] = await Promise.all([peekWorkspace(workspaceId), isWorkspaceDeleted(workspaceId)]);
  if (expect.email.trim().toLowerCase() !== (session.email ?? "").trim().toLowerCase()) throw new AccountDeleteError(MISMATCH);
  // A deletion that stopped part way is finished from a page that couldn't load the workspace (it's marked
  // deleted), so the workspace check applies only to a first attempt.
  if (ws && !resuming && expect.draftStorageKey !== ws.draftStorageKey) throw new AccountDeleteError(MISMATCH);
  // Discovery: every scan that reads across accounts happens before anything changes, so a read that fails
  // stops the deletion with nothing done.
  const [claims, inbox] = await Promise.all([findAnonymousClaims(sub), findInbox(workspaceId)]);
  await markWorkspaceDeleted(workspaceId);
  await endOutsideAccess(workspaceId, ws);
  await leaveAllStudents(sub);
  await deleteIntegrations(workspaceId, inbox);
  await deleteWorkspaceData(workspaceId);
  // Only after everything else worked: until then the iPhone app's sign-in can still retry.
  await revokeAllGrants(sub);
  await deleteAccountRecords(sub, claims);
}

async function endOutsideAccess(workspaceId: string, ws: Workspace | null): Promise<void> {
  await removeAllParents(workspaceId);
  if (!ws) return;
  // A token on this workspace's own list is this workspace's (tokens are random); the record check is a second guard.
  for (const { token } of ws.shares) {
    const record = await getShare(token);
    if (!record || record.workspaceId === workspaceId) await deleteShare(token);
  }
  if (ws.recoveryCode) {
    const record = await getRecovery(ws.recoveryCode);
    if (!record || record.workspaceId === workspaceId) await deleteRecovery(ws.recoveryCode);
  }
  if (ws.calendarFeed) await deleteFeedRecord(ws.calendarFeed.token);
}

/** Saved portal logins and their helpers, AI-detector sign-ins, decision letters, email forwarding, push and sweeps. */
async function deleteIntegrations(workspaceId: string, inbox: InboxFound): Promise<void> {
  await deleteAllLogins(workspaceId);
  await deleteAllDuoTrust(workspaceId);
  await deleteAllSetup(workspaceId);
  await deleteGptzero(workspaceId);
  await deletePangram(workspaceId);
  await deleteLetters(workspaceId);
  await deleteInbox(workspaceId, inbox);
  await deleteAutocheckIndex(workspaceId);
  await dropReleaseChecks(workspaceId);
  await deleteAllDevices(workspaceId);
  await deleteNotifyState(workspaceId);
}
