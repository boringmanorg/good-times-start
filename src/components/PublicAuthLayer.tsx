import type { ReactNode } from "react";
import { AuthProvider } from "@/lib/auth-context";

/** Guest and other non-website public pages keep their existing sign-in context without putting it in the shared entry. */
export default function PublicAuthLayer({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
