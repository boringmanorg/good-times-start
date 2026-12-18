import { useEffect, useState, type ReactNode } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { can, needsPin, type Action } from "@/lib/permissions";
import { allowScreen, screenApprovalExpiresAt } from "@/lib/pin-gate";
import { usePolicy } from "@/lib/use-policy";

/** Shows children only after the admin code when the role is set to "On with admin code"; otherwise straight away. */
export function AdminCodeGate({ user, action, label, children }: { user: { role: string; id?: string; restaurantId?: string | null } | null | undefined; action: Action; label: string; children: ReactNode }) {
  usePolicy();
  const permitted = can(user as never, action);
  const required = needsPin(user as never, action);
  const [passed, setPassed] = useState(false);
  useEffect(() => { setPassed(false); }, [user?.role, user?.id, user?.restaurantId, action, permitted, required]);
  const expiresAt = passed && required ? screenApprovalExpiresAt(action) : undefined;
  useEffect(() => {
    if (expiresAt === undefined) return;
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) { setPassed(false); return; }
    const timer = window.setTimeout(() => setPassed(false), remaining);
    return () => window.clearTimeout(timer);
  }, [expiresAt]);
  if (!permitted) return <p className="p-8 text-center text-sm text-muted-foreground">This view isn&apos;t permitted for this login. Ask the owner or a manager.</p>;
  if (!required || passed) return <>{children}</>;
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 p-8 text-center">
      <KeyRound className="size-8 text-primary" aria-hidden />
      <p className="text-sm text-muted-foreground">{label} needs the admin&apos;s 30-second code on this login.</p>
      <Button onClick={() => void allowScreen(user, action, label, user?.restaurantId).then((ok) => { if (ok) setPassed(true); })}>Enter admin code</Button>
    </div>
  );
}
