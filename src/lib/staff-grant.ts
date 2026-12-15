/**
 * The cloud signs each login's roles ("grant"). The device keeps the grant beside the remembered
 * sign-in and takes roles ONLY from a grant whose signature checks out, so a role edited in the
 * browser's storage is rejected. The signing key never leaves the server; this file holds only the
 * public half, which can check a signature but not make one.
 *
 * A valid grant does not expire with time or a lost connection (owner, 15 Dec 2026). Admin
 * termination is discovered by the online membership re-check, which explicitly ends access.
 */
import { p256 } from "@noble/curves/nist.js";

/** Public half of STAFF_GRANT_KEY (P-256, compressed). Changing the secret means changing this. */
export const GRANT_PUBLIC_KEY = "02d52ed4848b6d3355222160bb583f10fd47563e35b5e4cd53b3e2eb05e7a01d7f";
const ROLES = ["owner", "manager", "cashier", "captain", "kitchen"];

/** `p` is the exact text that was signed; `s` its signature (hex). */
export type StaffGrant = { p: string; s: string };
export type GrantRoles = Record<string, string>;

const hexToBytes = (hex: string): Uint8Array | null => {
  if (!/^(?:[0-9a-f]{2})+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
};

export function grantText(userId: string, roles: GrantRoles, at: number): string {
  return JSON.stringify({ u: userId, t: at, m: roles });
}

/** Pure (tested): the roles a grant gives `userId`, or null when forged, someone else's or from the future. */
export function rolesFromGrant(grant: unknown, userId: string, now: number, publicKey = GRANT_PUBLIC_KEY): GrantRoles | null {
  const g = grant as StaffGrant | null;
  if (!g || typeof g.p !== "string" || typeof g.s !== "string" || g.p.length > 20_000) return null;
  const sig = hexToBytes(g.s);
  const key = hexToBytes(publicKey);
  if (!sig || sig.length !== 64 || !key) return null;
  try {
    if (!p256.verify(sig, new TextEncoder().encode(g.p), key)) return null;
  } catch { return null; }
  let body: { u?: unknown; t?: unknown; m?: unknown };
  try { body = JSON.parse(g.p) as typeof body; } catch { return null; }
  if (body.u !== userId || typeof body.t !== "number") return null;
  // A grant stamped well ahead of this device's clock was not issued for this moment.
  if (body.t > now + 5 * 60_000) return null;
  if (!body.m || typeof body.m !== "object") return null;
  const roles: GrantRoles = {};
  for (const [rid, role] of Object.entries(body.m as Record<string, unknown>)) {
    if (typeof role === "string" && ROLES.includes(role)) roles[rid] = role;
  }
  return roles;
}
