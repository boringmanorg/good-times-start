// Server only: the service-role connection to the POS database. It bypasses row security, so use it
// only after checking who is asking. Load it inside handlers or from other *.server.ts files.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { CLOUD_SECRET_NAME, CLOUD_URL, cloudFetch } from "./cloud-config";

/** The secret key of the POS database; throws a plain message when the secret is missing. */
export function cloudSecretKey(): string {
  const key = process.env[CLOUD_SECRET_NAME];
  if (!key) throw new Error("The cloud isn't configured: its service key is missing.");
  return key;
}

function connect() {
  const key = cloudSecretKey();
  return createClient<Database>(CLOUD_URL, key, {
    global: { fetch: cloudFetch(key) },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

let admin: ReturnType<typeof connect> | undefined;

export const supabaseAdmin = new Proxy({} as ReturnType<typeof connect>, {
  get(_, prop, receiver) {
    if (!admin) admin = connect();
    return Reflect.get(admin, prop, receiver);
  },
});
