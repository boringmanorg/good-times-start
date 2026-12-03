/**
 * The staff apps' cloud connection: the project's generated client. App code imports
 * `supabase` from here, not from @/integrations/supabase/client, so the connection can be
 * swapped in one place.
 */
export { supabase } from "@/integrations/supabase/client";
