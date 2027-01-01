import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { dayLabel, rupees, type Board } from "@/lib/front-desk/board";
import {
  nextSteps,
  PAID_BY,
  paymentProblem,
  type DeskAction,
  type PaidBy,
  type Send,
} from "@/lib/front-desk/desk";
import type { GuestLine } from "@/lib/front-desk/live";
import { roomText, STATE } from "@/lib/front-desk/look";
import { cn } from "@/lib/utils";

export const PMS_BOARD = "https://pms.zimmerstack.com/app/booking/board";

/** One booking, and the three things Reception does with it. Without `send` they are done in ZimmerStack. */
export function StayPanel({
  board,
  guest,
  today,
  send,
  close,
}: {
  board: Board;
  guest: GuestLine | null;
  today: string;
  send: Send | null;
  close: () => void;
}) {
  return (
    <Dialog open={!!guest} onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-w-md">
        {guest ? (
          <Stay
            key={guest.booking}
            board={board}
            guest={guest}
            today={today}
            send={send}
            close={close}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Stay({
  board,
  guest: g,
  today,
  send,
  close,
}: {
  board: Board;
  guest: GuestLine;
  today: string;
  send: Send | null;
  close: () => void;
}) {
  const [collecting, setCollecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const steps = nextSteps(g, today);
  const act = async (a: DeskAction, done: string) => {
    if (!send || busy) return;
    setBusy(true);
    try {
      await send(a);
      toast.success(done);
      close();
    } catch (e) {
      // ZimmerStack's own reason, so Reception knows nothing was recorded and why.
      toast.error("Not done in ZimmerStack", {
        description: (e as Error).message,
        duration: 15_000,
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <DialogTitle className="pr-6 text-xl">{g.guest}</DialogTitle>
      <DialogDescription className="flex items-center gap-2 text-sm">
        <span className={cn("size-2 rounded-full", STATE[g.state].dot)} />
        {STATE[g.state].label}, booked through {g.via}
      </DialogDescription>
      <dl className="space-y-2 text-sm">
        {(
          [
            ["Room", roomText(board, g.rooms)],
            ["Stay", `${dayLabel(g.arrives)} to ${dayLabel(g.leaves)}`],
            ["Nights", String(g.nights)],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-6">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="text-right font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex items-center justify-between rounded-xl bg-secondary px-4 py-3">
        <span className="text-sm text-muted-foreground">Balance</span>
        <span
          className={cn(
            "text-xl font-bold tabular-nums",
            g.balance > 0 ? "text-gold" : "text-success",
          )}
        >
          {g.balance > 0 ? rupees(g.balance) : "Paid"}
        </span>
      </div>
      {!steps.length ? null : !send ? (
        <Button asChild className="h-11 w-full">
          <a href={PMS_BOARD} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="size-4" />
            {steps[0] === "check_in"
              ? "Check in"
              : steps[0] === "collect"
                ? "Collect payment"
                : "Check out"}{" "}
            in ZimmerStack
          </a>
        </Button>
      ) : collecting ? (
        <Collect
          guest={g}
          busy={busy}
          back={() => setCollecting(false)}
          pay={(amount, paidBy, transactionId) =>
            void act(
              { kind: "collect", booking: g.booking, amount, paidBy, transactionId },
              `${rupees(amount)} collected from ${g.guest}`,
            )
          }
        />
      ) : (
        <div className="flex flex-col gap-2">
          {steps.map((s, i) => (
            <Button
              key={s}
              variant={i ? "secondary" : "default"}
              className="h-11 w-full"
              disabled={busy}
              onClick={() =>
                s === "collect"
                  ? setCollecting(true)
                  : void act(
                      { kind: s, booking: g.booking },
                      s === "check_in" ? `${g.guest} checked in` : `${g.guest} checked out`,
                    )
              }
            >
              {s === "collect"
                ? `Collect ${rupees(g.balance)}`
                : s === "check_in"
                  ? "Check in"
                  : "Check out"}
            </Button>
          ))}
          {g.state === "in" && g.balance > 0 ? (
            <p className="text-center text-xs text-muted-foreground">
              Check-out opens once the balance is paid.
            </p>
          ) : null}
        </div>
      )}
    </>
  );
}

function Collect({
  guest: g,
  busy,
  back,
  pay,
}: {
  guest: GuestLine;
  busy: boolean;
  back: () => void;
  pay: (amount: number, by: PaidBy, id: string) => void;
}) {
  const [amount, setAmount] = useState(String(g.balance));
  const [by, setBy] = useState<PaidBy>("cash");
  const [id, setId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const field =
    "mt-1 h-11 w-full rounded-lg border border-input bg-card px-3 text-base font-semibold";
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const wrong = paymentProblem(g.balance, Number(amount), by, id);
        setProblem(wrong);
        if (!wrong) pay(Number(amount), by, by === "cash" ? "" : id.trim());
      }}
    >
      <label className="block text-sm text-muted-foreground">
        Amount received (₹)
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className={cn(field, "text-foreground")}
        />
      </label>
      <Segmented<PaidBy>
        ariaLabel="Paid by"
        stretch
        value={by}
        onChange={setBy}
        options={(Object.keys(PAID_BY) as PaidBy[]).map((value) => ({
          value,
          label: PAID_BY[value],
        }))}
      />
      {by !== "cash" ? (
        <label className="block text-sm text-muted-foreground">
          Transaction ID
          <input
            value={id}
            maxLength={64}
            autoComplete="off"
            onChange={(e) => setId(e.target.value)}
            className={cn(field, "text-foreground")}
          />
        </label>
      ) : null}
      {problem ? (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {problem}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" className="h-11" disabled={busy} onClick={back}>
          Back
        </Button>
        <Button type="submit" className="h-11 flex-1" disabled={busy}>
          {busy ? "Saving in ZimmerStack…" : "Save payment"}
        </Button>
      </div>
    </form>
  );
}
