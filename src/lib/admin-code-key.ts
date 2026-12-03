import { useEffect, useSyncExternalStore } from "react";
import { isAdminCodeKey, type AdminCodeKey } from "./admin-code";
import { supabase } from "./supabase-app";

/*
 * The admin-code secret lives only in the cloud (owner/manager read it through admin_code_key).
 * Staff devices never hold it: their codes are checked online. Owner/manager devices keep a copy
 * so the key button still shows the code during an outage.
 */
const cacheKey = (rid: string) => `xtsy-admin-key:${rid}`;
let current: { rid: string; key: AdminCodeKey | null } | null = null;
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };

function readCache(rid: string): AdminCodeKey | null {
  try { const v = JSON.parse(localStorage.getItem(cacheKey(rid)) ?? "null"); return isAdminCodeKey(v) ? v : null; } catch { return null; }
}
export function setAdminCodeKey(rid: string, key: unknown) {
  const k = isAdminCodeKey(key) ? key : null;
  try { if (k) localStorage.setItem(cacheKey(rid), JSON.stringify(k)); else localStorage.removeItem(cacheKey(rid)); } catch { /* storage full or blocked */ }
  current = { rid, key: k };
  emit();
}
export function forgetAdminCodeKeys() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("xtsy-admin-key:")) localStorage.removeItem(k); } catch { /* ignore */ }
  current = null; emit();
}

export async function refreshAdminCodeKey(rid: string) {
  const { data, error } = await supabase.rpc("admin_code_key", { _restaurant: rid });
  if (!error) setAdminCodeKey(rid, data);
}

/** Owner/manager: the key that makes the live code. Everyone else: always null. */
export function useAdminCodeKey(rid: string | null | undefined, admin: boolean): AdminCodeKey | null {
  const snap = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => current, () => null);
  useEffect(() => {
    if (!rid) return;
    if (!admin) { forgetAdminCodeKeys(); return; }
    if (current?.rid !== rid) { current = { rid, key: readCache(rid) }; emit(); }
    void refreshAdminCodeKey(rid);
    const onFocus = () => void refreshAdminCodeKey(rid);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [rid, admin]);
  return admin && rid && snap?.rid === rid ? snap.key : null;
}

export async function changeAdminCodeKey(rid: string, on: boolean): Promise<AdminCodeKey | null> {
  const { data, error } = await supabase.rpc("set_admin_code_key", { _restaurant: rid, _on: on });
  if (error) throw new Error(error.message);
  setAdminCodeKey(rid, data);
  return isAdminCodeKey(data) ? data : null;
}
