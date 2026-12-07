# Complete the remaining monitoring fixes

## Already fixed
Cashiers can open Reports → Bills with Sales Summary switched off or requiring a code. Sales totals remain gated, and the tab selector stays accessible. Twenty regression tests and isolated cashier browser checks passed; no restaurant records were changed.

## Feature-screen permissions
The saved migrations confirm that gift-card, audit-log and marketing policies call a function whose execution was revoked from staff. Live verification is currently blocked because Cloud database queries fail.

Once Cloud is accessible:
- Read the deployed function privileges and affected policies before changing anything.
- Restore policy execution through a narrowly authorized helper that permits members to check only their own account's feature eligibility; keep the original unrestricted function server-only.
- Preserve all existing plan and owner/manager restrictions, including gift-card redemption access for authorized counter staff.
- Test eligible members, nonmembers, disabled plans and anonymous callers without live business-record writes.

## Waiter-requested protected bill printing
The current waiter request omits its temporary print approval. Even attaching it would not suffice: the counter's signed-in user differs from the approval owner. Do not remove the approval check or broadly accept another person's token.

- Persist the waiter's print approval on the durable explicit print command.
- Validate the requester's role, current printing policy, approval age and bill identity when the server accepts the command.
- During the designated counter's authenticated claim, transfer or issue a narrowly scoped approval bound to that specific job, bill, restaurant and receiving counter user. Check the receiving counter's printing policy too; refuse Off.
- Confirm the approved bill number has been accepted by Cloud before sending protected first-print output to the printer. Preserve idempotent numbering and retry identity; a failed verification must not produce paper with a number that Cloud will later discard.
- Preserve the existing no-replay rule for ambiguous claimed/dispatched jobs and keep ordinary order synchronization from triggering printing.
- Verify in disposable tests: waiter-to-cashier handoff, expired/wrong-user/wrong-bill approvals, non-designated counter refusal, retry after interrupted acceptance and unchanged numbers after sync.

## Technical details
Use managed additive migrations for the policy helper and print-queue authorization changes, then update the existing durable outbox, claim path and numbering flow together. Do not edit applied migrations or generated Cloud configuration. Reuse existing record versioning and numbering request identities.

## Completion
Read back deployed safeguards, run the three-terminal workflow and isolated cashier/waiter browser checks, then resolve only these two monitoring findings. Physical printer verification needs access to the counter hardware. No changes to historical bills, payments, numbering or wider sales-privacy access.