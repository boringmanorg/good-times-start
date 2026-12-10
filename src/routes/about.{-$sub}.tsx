import { createFileRoute } from "@tanstack/react-router";
import { GuidePage } from "@/components/site/GuidePage";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/* About XTSY POS (SEO/AEO plan): who makes it, where it runs, how to reach the team. Only facts the owner has stated. */
export const Route = createFileRoute("/about/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: "/about", title: "About XTSY POS: restaurant billing built inside a restaurant", description: "XTSY POS is made by XTSY Ventures Private Limited, a DPIIT-recognised startup from Coimbatore, and runs every day at TAB Bistro by XTSY in New Shillong.", type: "AboutPage", modified: "2026-12-10" }),
  component: About,
});

function About() {
  return (
    <GuidePage
      eyebrow="About"
      title="About XTSY POS"
      checked="10 December 2026"
      answer={<>XTSY POS is restaurant billing software made by <strong>XTSY Ventures Private Limited</strong>, a DPIIT-recognised startup headquartered in Coimbatore, Tamil Nadu. It was built inside a working restaurant, <strong>TAB Bistro by XTSY</strong> in New Shillong, Meghalaya, where it runs every service.</>}
      related={[{ href: "/restaurant-pos", label: "Restaurant POS: features, demos and plans" }, { href: "/guides/gst-on-restaurant-bills", label: "Guide: GST on restaurant bills" }, { href: "/tools/food-cost-calculator", label: "Free food cost calculator" }]}
    >
      <h2>What we make</h2>
      <p>Restaurant POS covers the counter (POS Billdesk), the floor (Waiter Pro) and the owner (POS Manager): table and counter billing, kitchen order tickets, GST bills, UPI, card and cash, supplier purchases, guest QR ordering and daily reports. Billing keeps working when the internet drops and syncs when it returns.</p>

      <h2>How we build it</h2>
      <ul>
        <li><strong>In service first.</strong> Each screen is used at TAB Bistro's counter before it is offered to another restaurant.</li>
        <li><strong>Stated plainly.</strong> The website lists what is live today; anything being tested is labelled so.</li>
        <li><strong>Set up for you.</strong> The XTSY team prepares each outlet's menu, tables, logins and devices with the owner.</li>
      </ul>

      <h2>Plans</h2>
      <p>Two plans per outlet: Basic and Pro, paid monthly, or yearly with two months free. Current prices are on the <a href="/#plans">plans section</a>.</p>

      <h2>Contact</h2>
      <p>Policies and admin: <a href="mailto:admin@xtsy.one">admin@xtsy.one</a>. To choose a plan, use the Choose button on the plans section, which opens WhatsApp to the XTSY team.</p>
    </GuidePage>
  );
}
