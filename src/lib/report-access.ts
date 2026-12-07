import type { Action } from "./permissions";

/** Operational receipts do not require authority to view aggregate sales. */
export function reportAction(tab: string): Action {
  return tab === "bills" ? "bill.create" : "reports.summary";
}