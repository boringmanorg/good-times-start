import { useEffect, useState, type ReactNode } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { needsPin, type Action } from "@/lib/permissions";
import { allowScreen } from "@/lib/pin-gate";
import { usePolicy } from "@/lib/use-policy";

/** Shows children only after the admin code when the role is set to "On with admin code"; otherwise straight away. */
export function AdminCodeGate({ user, action, label, children }: { user: { role: string; id?: string; restaurantId?: string | null } | null | undefined; action: Action; label: string; children: ReactNode }) {
  usePolicy();
  const required = needsPin(user as never, action);
  const [passed, setPassed] = useState(false);
  useEffect(() => { setPassed(false); }, [user?.role, user?.id, required]);
  if (!required || passed) return <>{children}</>;
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 p-8 text-center">
      <KeyRound className="size-8 text-primary" aria-hidden />
      <p className="text-sm text-muted-foreground">{label} needs the admin&apos;s 30-second code on this login.</p>
      <Button onClick={() => void allowScreen(user, action, label, user?.restaurantId).then((ok) => { if (ok) setPassed(true); })}>Enter admin code</Button>
    </div>
  );
}
