/**
 * The staff apps' cloud connection. App code imports `supabase` from here, never from
 * @/integrations/supabase/client (that generated client still points at Lovable Cloud, which the
 * POS no longer uses). The connection is made on first use, so importing this file costs nothing.
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { brokeredPreviewStorage } from "@/integrations/supabase/previewAuthStorage";
import { CLOUD_PUBLISHABLE_KEY, CLOUD_URL, cloudFetch } from "./cloud-config";

function connect() {
  return createClient<Database>(CLOUD_URL, CLOUD_PUBLISHABLE_KEY, {
    global: { fetch: cloudFetch(CLOUD_PUBLISHABLE_KEY) },
    auth: { storage: brokeredPreviewStorage(), persistSession: true, autoRefreshToken: true },
  });
}

let client: ReturnType<typeof connect> | undefined;

export const supabase = new Proxy({} as ReturnType<typeof connect>, {
  get(_, prop, receiver) {
    if (!client) client = connect();
    return Reflect.get(client, prop, receiver);
  },
});
