/**
 * Server only. One-time password links (password-link-logic.ts). The super admin creates one for
 * a restaurant login; the person who opens it sets their own password. Only a hash of the link's
 * secret is kept, in the account's app_metadata (writable by the service role alone), and it is
 * removed the moment the link is used, so a link works once.
 */
import { supabaseAdmin } from "@/lib/cloud-admin.server";
import { passwordProblem } from "@/lib/staff-login-logic";
import { LINK_DEAD, LINK_MINUTES, linkState, savedLinkFrom } from "@/lib/password-link-logic";
import { loginForLink, logLoginChange } from "./logins.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const auth = () => (supabaseAdmin as unknown as { auth: { admin: any } }).auth.admin;

async function hashOf(userId: string, secret: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${userId}:${secret}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function newSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function createPasswordLink(by: string, restaurantId: string, userId: string): Promise<{ userId: string; secret: string; email: string; expiresAt: number }> {
  const email = await loginForLink(restaurantId, userId);
  const secret = newSecret();
  const expiresAt = Date.now() + LINK_MINUTES * 60_000;
  const { error } = await auth().updateUserById(userId, { app_metadata: { pw_link: { h: await hashOf(userId, secret), exp: expiresAt, r: restaurantId } } });
  if (error) throw new Error("Couldn't create the link. Try again.");
  await logLoginChange(restaurantId, by, { action: "changed", email, password: "link_created" });
  return { userId, secret, email, expiresAt };
}

async function openLink(userId: string, secret: string): Promise<{ email: string; restaurantId: string | null }> {
  const { data } = await auth().getUserById(userId);
  const user = data?.user as { email?: string; app_metadata?: Record<string, unknown> } | undefined;
  const saved = savedLinkFrom(user?.app_metadata?.["pw_link"]);
  if (!user || linkState(saved, await hashOf(userId, secret), Date.now()) !== "ok") throw new Error(LINK_DEAD);
  return { email: user.email ?? "", restaurantId: saved?.r ?? null };
}

/** Whose password the link sets, so the page can say so before anything is typed. */
export async function passwordLinkInfo(userId: string, secret: string): Promise<{ email: string }> {
  return { email: (await openLink(userId, secret)).email };
}

export async function usePasswordLink(userId: string, secret: string, password: string): Promise<{ email: string }> {
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  const { email, restaurantId } = await openLink(userId, secret);
  // The link is spent in the same update that sets the password.
  const { error } = await auth().updateUserById(userId, { password, app_metadata: { pw_link: null } });
  if (error) throw new Error(/weak|pwned|leaked/i.test(String(error.message)) ? "That password is too easy to guess. Choose another." : "Couldn't save the password. Try again.");
  if (restaurantId) await logLoginChange(restaurantId, userId, { action: "changed", email, password: "set_by_link" });
  return { email };
}
