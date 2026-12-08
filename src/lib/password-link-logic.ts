/**
 * One-time password links (owner's rule, 9 Dec 2026): a password is changed only through a link the
 * super admin creates in the console and shares with the person. The link works once and for
 * LINK_MINUTES; only a hash of its secret is kept (on the account, readable by the server only).
 */
export const LINK_MINUTES = 60;
export const LINK_PATH = "/set-password";

export interface SavedLink { h: string; exp: number; r?: string }

/** The secret travels after the "#", which browsers never send to a server or write to its logs. */
export function passwordLinkUrl(origin: string, userId: string, secret: string): string {
  return `${origin.replace(/\/$/, "")}${LINK_PATH}#u=${userId}&t=${secret}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SECRET = /^[A-Za-z0-9_-]{40,64}$/;

export function readPasswordLink(hash: string): { userId: string; secret: string } | null {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const userId = q.get("u") ?? "", secret = q.get("t") ?? "";
  return UUID.test(userId) && SECRET.test(secret) ? { userId, secret } : null;
}

export function savedLinkFrom(value: unknown): SavedLink | null {
  const v = value as Partial<SavedLink> | null | undefined;
  return v && typeof v.h === "string" && typeof v.exp === "number" ? { h: v.h, exp: v.exp, ...(typeof v.r === "string" ? { r: v.r } : {}) } : null;
}

/** Compare without leaking how much matched through timing. */
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** A used link leaves nothing saved, so "used", "replaced by a newer link" and "never made" look the same. */
export function linkState(saved: SavedLink | null, hashOfSecret: string, now: number): "ok" | "expired" | "invalid" {
  if (!saved || !sameText(saved.h, hashOfSecret)) return "invalid";
  return now > saved.exp ? "expired" : "ok";
}

export const LINK_DEAD = "This link has expired or was already used. Ask XTSY for a new one.";
