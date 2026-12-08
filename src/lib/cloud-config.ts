/*
 * Where the POS keeps its data: the restaurant company's own Supabase project (moved off Lovable Cloud
 * on 9 Dec 2026 so running the POS uses no Lovable credits). Both values are public by design: the
 * publishable key only opens what row security allows. The secret key is never here; the server reads
 * it from EXTERNAL_SUPABASE_SERVICE_ROLE_KEY.
 */
/**
 * The one switch. false: the POS still runs on Lovable Cloud. true: it runs on the own project below.
 * Turn it on only after (1) email sign-in is enabled on the own project, (2) the data copy says
 * ALL TABLES MATCH with the counters closed, and publish straight after: bills synced to the old
 * database after the copy are not in the new one.
 */
export const OWN_PROJECT_LIVE = false;

const OWN_URL = "https://wxwqandzadyzpnfqrimv.supabase.co";
const OWN_PUBLISHABLE_KEY = "sb_publishable_Cgqc_5Gl6TeI1EnRn0e6Hg_gUFBHdZ3";
const lovableEnv = (name: string, server: string): string =>
  (import.meta.env[name] as string | undefined) || (typeof process !== "undefined" ? process.env[server] : undefined) || "";

export const CLOUD_URL = OWN_PROJECT_LIVE ? OWN_URL : lovableEnv("VITE_SUPABASE_URL", "SUPABASE_URL");
export const CLOUD_PUBLISHABLE_KEY = OWN_PROJECT_LIVE ? OWN_PUBLISHABLE_KEY : lovableEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_PUBLISHABLE_KEY");
/** Server only: the name of the secret holding the service key of whichever database is live. */
export const CLOUD_SECRET_NAME = OWN_PROJECT_LIVE ? "EXTERNAL_SUPABASE_SERVICE_ROLE_KEY" : "SUPABASE_SERVICE_ROLE_KEY";

/** Opaque sb_ keys are not JWTs: they travel as `apikey`, never as a bearer token. */
export function cloudFetch(key: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined);
    if (init?.headers) new Headers(init.headers).forEach((value, name) => headers.set(name, value));
    if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
    headers.set("apikey", key);
    return fetch(input, { ...init, headers });
  };
}
