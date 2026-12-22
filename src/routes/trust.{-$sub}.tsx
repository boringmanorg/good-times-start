import { legalHead } from "@/lib/site-head";
import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPage } from "@/components/site/LegalPage";
import { SILENT_PARAMS } from "@/lib/silent-route";

/*
 * Trust and security (owner, 22 Dec 2026). List only what was checked on the live service:
 * no ISO 27001, SOC 2, "GDPR compliant" or "DPDP certified" claims unless XTSY is actually
 * audited for them. Things still being done are listed as in progress, never as done.
 */
export const Route = createFileRoute("/trust/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => legalHead("/trust", "Trust and security — XTSY POS", "How XTSY POS keeps restaurant and guest data safe today, and what is still in progress."),
  component: Trust,
});

function Trust() {
  return (
    <LegalPage title="Trust and security" updated="22 December 2026">
      <p>This page lists what XTSY POS does today to keep a restaurant's records and its guests' details safe. Everything under "In place" was checked on the live service on 22 December 2026. Work that isn't finished is listed separately, so you know exactly where things stand.</p>

      <h2>In place</h2>
      <ul>
        <li><strong>Each outlet's data is kept apart.</strong> Every table in the database has row-level security switched on, so a login can only read and change its own outlet's records, by role.</li>
        <li><strong>Encrypted in transit.</strong> The website, the apps and the cloud talk over HTTPS only, with HSTS, so browsers never fall back to an unencrypted connection.</li>
        <li><strong>Other sites can't frame the apps.</strong> Pages refuse to open inside another website's frame, and the apps don't ask for the camera or microphone.</li>
        <li><strong>No card data.</strong> XTSY POS records how a bill was paid, never card numbers. UPI payments go straight to the outlet's own UPI, not through XTSY.</li>
        <li><strong>Where data is stored.</strong> Our database provider, Supabase, keeps restaurant records in its Singapore region.</li>
        <li><strong>Nightly backups.</strong> Every night the whole database is copied into private storage that only the system can open, and the last 14 days are kept. These copies live with our database provider, so we also keep copies of our own.</li>
        <li><strong>Audit log.</strong> Every change to a bill, menu, purchase or setting is logged with who made it, on which device and when, and kept for 90 days.</li>
        <li><strong>Roles and admin codes.</strong> Waiters, the bill desk and managers each see only their own screens. Discounts, NC bills and cancelling items the kitchen already has can be set to need a 30-second admin code, which the cloud checks.</li>
        <li><strong>Devices are approved.</strong> A new device can't sync until the owner or manager approves it, and a lost device can be blocked.</li>
        <li><strong>Billing keeps going offline.</strong> The bill desk keeps billing when the internet drops and sends every bill to the cloud when it is back. The owner is alerted if a terminal holds bills that haven't reached the cloud.</li>
        <li><strong>WhatsApp offers only with consent.</strong> Offers go only to guests who agreed to them, and a guest can reply STOP at any time.</li>
        <li><strong>GST records.</strong> Bills carry continuous POS numbers, and GST reports and GSTR-1 come from the outlet's own bills.</li>
        <li><strong>Support access is recorded.</strong> When XTSY support opens an outlet's app to help, the sign-in records who opened it and why, and the outlet's audit log shows what support changed.</li>
      </ul>

      <h2>In progress</h2>
      <ul>
        <li><strong>DPDP Act, 2023.</strong> India's Digital Personal Data Protection Rules apply in full from May 2027. Before then we are naming a grievance officer, adding a data-processing agreement for outlets and a written process for deleting data on request.</li>
        <li><strong>Longer log retention.</strong> The audit log is kept for 90 days today; we plan to keep security logs for 180 days.</li>
        <li><strong>Backups at a second provider.</strong> Nightly backups are in place; we are adding a copy kept outside our database provider.</li>
      </ul>

      <h2>What we don't claim</h2>
      <p>XTSY POS has not been audited for ISO 27001 or SOC 2, and we don't call it "GDPR compliant" or "DPDP certified". We'll say so here if that changes.</p>

      <h2>Questions or a concern</h2>
      <p>Write to <a href="mailto:admin@xtsy.one">admin@xtsy.one</a>. To report a security problem, put "Security" in the subject; we acknowledge within 7 days. How we handle personal data is in our <Link to="/privacy/{-$sub}">privacy policy</Link>.</p>
      <p>XTSY POS is made by XTSY Ventures Private Limited, a DPIIT-recognised startup headquartered in Coimbatore, Tamil Nadu.</p>
    </LegalPage>
  );
}
