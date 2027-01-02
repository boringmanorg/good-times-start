import { tm } from "@/lib/tm";
import { createFileRoute } from "@tanstack/react-router";
import { GuidePage } from "@/components/site/GuidePage";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/*
 * Buyer's guide (2 Jan 2027). Prices are sellers' asking prices on IndiaMART (pages as of 5 and 29 November 2026)
 * and Flipkart; read them again before changing a figure. XTSY POS sells no hardware, and the page says so.
 */
const FAQ = [
  { q: "What is the price of a billing machine for a restaurant?", a: "Sellers on IndiaMART asked about ₹5,000 to ₹17,000 for small button or handheld machines, ₹15,000 to ₹34,000 for Android machines with a printer, and ₹32,000 to ₹85,000 for touch-screen counters, in November 2026." },
  { q: "Which billing machine is best for a small hotel or restaurant?", a: "If you have tables, choose something that prints KOTs for the kitchen and keeps running bills. A phone or tablet with a small thermal printer usually does this for less than a button machine. For a tea stall with 20 items, a basic machine is enough." },
  { q: "Can I use my phone as a billing machine?", a: "Yes. A billing app on the phone with a 58 mm Bluetooth printer makes the same paper bill. Printers of this kind were listed from about ₹1,600 on Flipkart. Some apps can also send the bill on WhatsApp, so you can start without a printer." },
  { q: "What is a KOT machine?", a: "It is a thermal printer in the kitchen that prints the kitchen order ticket (KOT) when an order is taken. It is an ordinary thermal printer; the billing software decides what goes to it." },
  { q: "Is a billing machine the same as a card swipe machine?", a: "No. A card machine from a bank or payment company takes card and UPI payments. A billing machine makes the bill. Some Android machines do both, so ask before you buy." },
  { q: "Should I buy 58 mm or 80 mm paper?", a: "58 mm (2 inch) suits short bills and portable printers. 80 mm (3 inch) is easier to read and better for a busy counter and for KOTs." },
];

export const Route = createFileRoute("/guides/restaurant-billing-machine/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: "/guides/restaurant-billing-machine", title: "Billing machine for restaurant and hotel: types and price", description: "Billing machine prices for restaurants and hotels in India: button machines, Android machines and touch counters, and when a phone with a printer is enough.", type: "Article", modified: "2027-01-02", faq: FAQ }),
  component: MachineGuide,
});

function MachineGuide() {
  return (
    <GuidePage
      eyebrow="Buyer's guide"
      title="Billing machine for a restaurant or hotel: types and price"
      checked="2 January 2027"
      byline="By the XTSY POS team. We make billing software and sell no machines"
      note="Prices are what sellers asked on the pages above: IndiaMART in November 2026, and Flipkart listings seen by 2 January 2027. They change often, and some leave out GST, delivery or software. Ask the seller for the full price in writing."
      answer={<>A restaurant billing machine costs from about <strong>₹5,000</strong> for a basic button machine to <strong>₹85,000</strong> for a touch-screen counter. Before you buy one, check whether <strong>a phone or tablet you already own, with a small thermal printer,</strong> would do the job. Those printers start at about ₹1,600.</>}
      related={[{ href: "/restaurant-billing-app", label: "Restaurant billing app for phone, tablet and PC" }, { href: "/guides/restaurant-billing-software-price-india", label: "Restaurant billing software prices in India" }, { href: "/guides/what-is-a-kot", label: "What is a KOT?" }]}
      sources={[
        { href: "https://m.indiamart.com/impcat/billing-machines.html", label: "IndiaMART: billing machines, sellers' prices (29 November 2026)" },
        { href: "https://m.indiamart.com/impcat/electronic-billing-machine.html", label: "IndiaMART: electronic billing machines, sellers' prices (5 November 2026)" },
        { href: "https://www.flipkart.com/poccket-bt-58-thermal-receipt-printer/p/itmf56f0bf0570b3", label: "Flipkart: 58 mm Bluetooth thermal printers" },
      ]}
    >
      <h2>Billing machine price by type</h2>
      <div className="overflow-x-auto" role="region" aria-label="Billing machine prices" tabIndex={0}>
        <table className="min-w-[620px]">
          <thead><tr><th scope="col">Type</th><th scope="col">Asking price</th><th scope="col">Good for</th><th scope="col">Watch out for</th></tr></thead>
          <tbody>
            <tr><th scope="row">Button or handheld machine</th><td className="whitespace-nowrap">₹5,000 to ₹17,000</td><td>Tea stalls, juice shops, parcel counters with a short menu</td><td>Small screen, menu changes are slow, few reports, often no KOT</td></tr>
            <tr><th scope="row">Android machine with printer</th><td className="whitespace-nowrap">₹15,000 to ₹34,000</td><td>Small cafés and food trucks that want one device</td><td>May be tied to one company&apos;s app; ask what you pay after the first year</td></tr>
            <tr><th scope="row">Touch-screen counter</th><td className="whitespace-nowrap">₹32,000 to ₹85,000</td><td>Busy counters with many tables</td><td>Software, printer and cash drawer may cost extra</td></tr>
            <tr><th scope="row">Your own phone, tablet or PC with a thermal printer</th><td className="whitespace-nowrap">Printer from about ₹1,600</td><td>Most small restaurants, cafés and hotels</td><td>You also need billing software; check that it supports your printer</td></tr>
          </tbody>
        </table>
      </div>

      <h2>Which one should you buy?</h2>
      <ul>
        <li><strong>Fewer than 30 items and no tables:</strong> a basic button machine, or a phone.</li>
        <li><strong>Tables, or a separate kitchen:</strong> you need KOTs and running bills. Choose the software first, then the cheapest device it runs on.</li>
        <li><strong>Waiters who take orders at the table:</strong> let them use their own phones. Extra machines cost more and get dropped.</li>
        <li><strong>A rush at the counter:</strong> a tablet or PC with an 80 mm printer is faster to read and tap than a handheld.</li>
      </ul>

      <h2>Seven questions to ask the seller</h2>
      <ol>
        <li>Is the software included, and what does it cost from the second year?</li>
        <li>Can I change the menu and prices myself?</li>
        <li>Does it print a KOT, and can the kitchen have its own printer?</li>
        <li>Does it keep billing when the internet is down?</li>
        <li>Does the bill show my GSTIN, FSSAI number, CGST and SGST?</li>
        <li>Can I take my sales data out in Excel if I leave?</li>
        <li>Who repairs it in my town, and how many days does it take?</li>
      </ol>

      <h2>Use a phone as your billing machine</h2>
      <ol>
        <li>Install a restaurant billing app on your phone or tablet.</li>
        <li>Pair a 58 mm Bluetooth printer, or connect an 80 mm printer by USB to a computer.</li>
        <li>Enter your menu and GST details, and print one test bill.</li>
        <li>Keep a spare paper roll and a charger at the counter.</li>
      </ol>
      <p>XTSY™ POS works this way. It runs on Android, iPhone, Windows and Mac, prints on 58 mm and 80 mm thermal printers over USB or Bluetooth, and can send the bill on WhatsApp when there is no printer. Not ready for software? The free <a href="/tools/restaurant-bill-maker">bill generator</a> makes one bill at a time.</p>

      <h2>When a machine is the better choice</h2>
      <p>Buy a machine if nobody at your counter is comfortable with a phone app, if your menu hardly changes, or if you want something that does only one thing. For a stall that sells ten items, the simplest machine may outlast every app.</p>

      <h2>Questions</h2>
      {FAQ.map((f) => <div key={f.q}><h3>{tm(f.q)}</h3><p>{f.a}</p></div>)}
    </GuidePage>
  );
}
