import { createFileRoute } from "@tanstack/react-router";
import { GuidePage } from "@/components/site/GuidePage";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/* Pillar guide (SEO/AEO plan): GST on restaurant bills. Facts checked 10 Dec 2026 against the sources listed. */
const FAQ = [
  { q: "What is the GST rate on a restaurant bill in India?", a: "Most restaurants charge 5% GST (2.5% CGST + 2.5% SGST) and cannot claim input tax credit. Restaurants inside 'specified premises' (hotels where a room was charged above ₹7,500 a night in the previous financial year, or that declared themselves so) charge 18% with input tax credit." },
  { q: "Is GST on a restaurant bill different for AC and non-AC restaurants?", a: "No. AC and non-AC standalone restaurants, takeaway and their own delivery are all 5% without input tax credit." },
  { q: "Who pays GST on Swiggy and Zomato orders?", a: "Since 1 January 2022 the platform (the e-commerce operator) pays the GST on restaurant orders placed through it and issues the invoice. The restaurant still counts those sales in its aggregate turnover." },
  { q: "Can a small restaurant use the GST composition scheme?", a: "Yes, if its turnover in the previous financial year was up to ₹1.5 crore (₹75 lakh in eight states including Meghalaya). It pays 5% of turnover, issues a bill of supply, and cannot charge GST to guests or claim input tax credit." },
];

export const Route = createFileRoute("/guides/gst-on-restaurant-bills/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: "/guides/gst-on-restaurant-bills", title: "GST on restaurant bills in India: 5% or 18%? (2026 guide)", description: "Which GST rate a restaurant charges, CGST and SGST on the bill, Swiggy and Zomato orders, composition scheme limits, with worked examples.", type: "Article", modified: "2026-12-10", faq: FAQ }),
  component: GstGuide,
});

function GstGuide() {
  return (
    <GuidePage
      eyebrow="Guide · GST"
      title="GST on restaurant bills"
      checked="10 December 2026"
      answer={<>Most restaurants in India charge <strong>5% GST</strong> on food (2.5% CGST + 2.5% SGST) and <strong>cannot claim input tax credit</strong>. A restaurant inside a hotel that counts as <strong>“specified premises”</strong> charges <strong>18% with input tax credit</strong>. Orders placed on Swiggy or Zomato are taxed by the platform, not the restaurant.</>}
      related={[{ href: "/tools/restaurant-bill-maker", label: "Free restaurant bill maker with GST" }, { href: "/tools/food-cost-calculator", label: "Food cost calculator: price a dish with and without 5% GST" }, { href: "/restaurant-pos", label: "Restaurant POS: GST bills and GSTR-1 export" }]}
      sources={[
        { href: "https://taxguru.in/goods-and-service-tax/faqs-restaurant-service-supplied-specified-premises.html", label: "FAQs on restaurant service at specified premises (Notifications 11/2017-CTR and 05/2025-CTR)" },
        { href: "https://www.gstcouncil.gov.in/sites/default/files/2024-06/circular-167-2021-gst.pdf", label: "CBIC Circular 167/23/2021-GST: restaurant service through e-commerce operators" },
        { href: "https://busy.in/gst/taxability-of-restaurants-under-gst-composition-scheme/", label: "Composition scheme for restaurants: rate, limits and returns" },
      ]}
    >
      <h2>Which rate does my restaurant charge?</h2>
      <table>
        <thead><tr><th>Where the food is served</th><th>GST</th><th>Input tax credit</th></tr></thead>
        <tbody>
          <tr><td>Standalone restaurant, café, QSR or cloud kitchen (AC or non-AC), dine-in, takeaway or own delivery</td><td>5%</td><td>No</td></tr>
          <tr><td>Restaurant in a hotel that is <em>not</em> specified premises</td><td>5%</td><td>No</td></tr>
          <tr><td>Restaurant in a hotel that <em>is</em> specified premises</td><td>18%</td><td>Yes</td></tr>
          <tr><td>Order placed through Swiggy, Zomato or another food app</td><td>5%, paid by the app</td><td>Not the restaurant's to claim</td></tr>
        </tbody>
      </table>
      <p>The 5% and 18% rates come from entries 7(ii) and 7(vi) of Notification No. 11/2017-Central Tax (Rate).</p>

      <h2>What “specified premises” means from April 2025</h2>
      <p>From 1 April 2025 a hotel is specified premises for a financial year if, in the previous financial year, it charged more than ₹7,500 a night for any room (per unit per day). That status follows automatically. A hotel can also choose to declare its premises as specified, between 1 January and 31 March, for the next financial year. This is Notification No. 05/2025-Central Tax (Rate).</p>
      <p>A standalone restaurant cannot declare itself specified premises just to charge 18% and claim input tax credit. It stays at 5% without credit.</p>

      <h2>How GST shows on the bill</h2>
      <p>Within your own state, 5% is split into 2.5% CGST and 2.5% SGST (UTGST in a union territory). Two worked examples for a ₹1,000 order at a standalone restaurant:</p>
      <table>
        <thead><tr><th></th><th>Menu prices before GST</th><th>Menu prices include GST</th></tr></thead>
        <tbody>
          <tr><td>Food value (taxable)</td><td>₹1,000.00</td><td>₹952.38</td></tr>
          <tr><td>CGST 2.5%</td><td>₹25.00</td><td>₹23.81</td></tr>
          <tr><td>SGST 2.5%</td><td>₹25.00</td><td>₹23.81</td></tr>
          <tr><td><strong>Guest pays</strong></td><td><strong>₹1,050.00</strong></td><td><strong>₹1,000.00</strong></td></tr>
        </tbody>
      </table>
      <p>When menu prices include GST, the taxable value is the price divided by 1.05. Your food cost and margins should be worked on that figure, not on the menu price.</p>

      <h2>Swiggy and Zomato orders</h2>
      <p>Since 1 January 2022, the food app pays the GST on restaurant orders placed through it, as if it were the supplier, and it issues the invoice to the guest. This is section 9(5) of the CGST Act, explained in CBIC Circular 167/23/2021-GST. The restaurant does not charge GST on those orders again. It still counts their value in its aggregate turnover, which matters for registration and composition limits.</p>

      <h2>The composition scheme for small restaurants</h2>
      <ul>
        <li><strong>Who:</strong> restaurants whose aggregate turnover in the previous financial year was up to ₹1.5 crore. The limit is ₹75 lakh in Arunachal Pradesh, Manipur, Meghalaya, Mizoram, Nagaland, Sikkim, Tripura and Uttarakhand.</li>
        <li><strong>Tax:</strong> 5% of turnover (2.5% CGST + 2.5% SGST), paid by the restaurant. No input tax credit.</li>
        <li><strong>On the bill:</strong> a <em>bill of supply</em>, not a tax invoice, with the line “composition taxable person, not eligible to collect tax on supplies”. GST is not added to the guest's bill.</li>
        <li><strong>Returns:</strong> CMP-08 every quarter and GSTR-4 once a year.</li>
        <li><strong>Not for:</strong> outlets that sell alcohol. Ask your CA before choosing it if you sell through food apps; advice differs on this.</li>
      </ul>

      <h2>What to keep for your CA</h2>
      <ul>
        <li>Every bill with its number, date, taxable value, CGST and SGST.</li>
        <li>Cancelled and complimentary bills, with the reason.</li>
        <li>A monthly sales summary split by GST rate, and your GSTR-1 data.</li>
        <li>Food-app payout statements, kept apart from your own sales.</li>
      </ul>
      <p>XTSY POS prints your GSTIN and the CGST/SGST split on every bill, and exports GSTR-1 data for your accountant.</p>
    </GuidePage>
  );
}
