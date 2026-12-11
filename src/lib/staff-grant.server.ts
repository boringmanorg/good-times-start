// Server only: signs a login's roles with STAFF_GRANT_KEY. Devices check the signature with the
// public half in staff-grant.ts.
import { p256 } from "@noble/curves/nist.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { grantText, type GrantRoles, type StaffGrant } from "./staff-grant";

export function signGrantWith(secret: string, userId: string, roles: GrantRoles, at: number): StaffGrant {
  const key = sha256(new TextEncoder().encode(secret));
  const p = grantText(userId, roles, at);
  const sig = p256.sign(new TextEncoder().encode(p), key);
  return { p, s: Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("") };
}

export function signGrant(userId: string, roles: GrantRoles): StaffGrant {
  const secret = process.env["STAFF_GRANT_KEY"];
  if (!secret) throw new Error("Role signing isn't configured.");
  return signGrantWith(secret, userId, roles, Date.now());
}

export function grantPublicKey(secret: string): string {
  return Array.from(p256.getPublicKey(sha256(new TextEncoder().encode(secret))), (b) => b.toString(16).padStart(2, "0")).join("");
}
