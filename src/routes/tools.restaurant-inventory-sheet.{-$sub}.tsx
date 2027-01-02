import { tm } from "@/lib/tm";
import { createFileRoute } from "@tanstack/react-router";
import { FormatDownloads } from "@/components/site/FormatDownloads";
import { GuidePage } from "@/components/site/GuidePage";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/* Free Excel format (2 Jan 2027), built by hand in public/downloads. The example below is the one inside the file. */
const FILES: [string, string][] = [["/downloads/restaurant-inventory-sheet.xlsx", "Stock sheet in Excel (.xlsx)"], ["/downloads/restaurant-inventory-sheet.pdf", "Printable count sheet (PDF)"]];
const FAQ = [
  { q: "How do I calculate the stock used in a restaurant?", a: "Opening stock + purchases − closing stock = stock used. If you start with 12 kg of rice, buy 25 kg and count 7 kg at the end, you used 30 kg." },
  { q: "How often should a restaurant count its stock?", a: "Count costly and fresh items such as chicken, paneer and fish every day, and everything else once a week. Count at the same time each time, after closing and before new supplies arrive." },
  { q: "What is a daily stock sheet?", a: "It is the same sheet used for one day: opening stock in the morning, what came in, and what is left at closing. Keep it to your 10 to 15 costliest items so it gets done every day." },
  { q: "How do I work out food cost % from stock?", a: "Divide the cost of the stock used by your food sales before GST for the same days, then multiply by 100. ₹11,310 used against sales of ₹36,000 is 31.4%." },
  { q: "Does the sheet work in Google Sheets?", a: "Yes. Upload the Excel file to Google Drive and open it with Google Sheets. It also opens in LibreOffice." },
];

export const Route = createFileRoute("/tools/restaurant-inventory-sheet/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: "/tools/restaurant-inventory-sheet", title: "Restaurant inventory sheet: free Excel stock format and PDF", description: "Free restaurant inventory sheet in Excel: opening stock, purchases, closing count, use, what to buy and food cost %. Printable PDF too. No sign-up.", type: "Article", modified: "2027-01-02", faq: FAQ }),
  component: StockSheet,
});

function StockSheet() {
  return (
    <GuidePage
      eyebrow="Free format"
      title="Restaurant inventory sheet in Excel"
      checked="2 January 2027"
      answer={<><strong><a href={FILES[0]![0]} download className="text-primary underline underline-offset-4">Download the free restaurant stock sheet in Excel</a>.</strong> Enter your opening stock, supplier bills and closing count. The sheet shows what you used, what it cost, what to buy and your food cost %.</>}
      related={[{ href: "/tools/food-cost-calculator", label: "Food cost calculator: the cost of one dish" }, { href: "/restaurant-management-software", label: "Restaurant management software" }, { href: "/tools/kot-format", label: "KOT format for the kitchen" }]}
    >
      <h2>Download the stock sheet</h2>
      <FormatDownloads files={FILES} />
      <p>The Excel file has 35 common kitchen items already listed, with room for 60. Use it for a day, a week or a month. The PDF is for counting with a pen in the store room.</p>

      <h2>What the sheet works out</h2>
      <table>
        <thead><tr><th scope="col">Item</th><th scope="col">Opening</th><th scope="col">Bought</th><th scope="col">Closing</th><th scope="col">Used</th><th scope="col">Cost</th></tr></thead>
        <tbody>
          <tr><td>Basmati rice</td><td>12 kg</td><td>25 kg at ₹95</td><td>7 kg</td><td>30 kg</td><td>₹2,850</td></tr>
          <tr><td>Chicken</td><td>4 kg</td><td>20 kg at ₹240</td><td>3 kg</td><td>21 kg</td><td>₹5,040</td></tr>
          <tr><td>Paneer</td><td>3 kg</td><td>8 kg at ₹360</td><td>1.5 kg</td><td>9.5 kg</td><td>₹3,420</td></tr>
          <tr><td colSpan={5}><strong>Cost of what was used</strong></td><td><strong>₹11,310</strong></td></tr>
        </tbody>
      </table>
      <p>With food sales of ₹36,000 before GST in the same days, the food cost is 31.4%.</p>

      <h2>How to use it</h2>
      <ol>
        <li><strong>Write the opening stock.</strong> Count what is on the shelf before service starts.</li>
        <li><strong>Enter each supplier bill</strong> on the Purchases sheet: date, item, quantity and price. The stock sheet picks it up.</li>
        <li><strong>Count again at the end</strong> and write the closing stock. Write 0 when nothing is left. A blank means you did not count it.</li>
        <li><strong>Enter your food sales</strong> before GST for the same days to see the food cost %.</li>
        <li><strong>For the next period,</strong> save a copy, move closing into opening and clear the purchases.</li>
      </ol>

      <h2>Items to keep on a restaurant inventory list</h2>
      <ul>
        <li><strong>Dry store:</strong> rice, atta, maida, dal, sugar, salt, oil, tea and coffee.</li>
        <li><strong>Spices:</strong> turmeric, chilli powder, garam masala and cumin.</li>
        <li><strong>Dairy:</strong> milk, curd, butter, cheese, paneer and eggs.</li>
        <li><strong>Vegetables:</strong> onion, tomato, potato, ginger, garlic, green chilli and capsicum.</li>
        <li><strong>Meat and fish:</strong> chicken, mutton and fish.</li>
        <li><strong>Drinks, gas and packing:</strong> water bottles, soft drinks, cylinders, boxes and bags.</li>
      </ul>

      <h2>When the count looks wrong</h2>
      <ul>
        <li><strong>You used more than you sold.</strong> Look for wastage, large portions, staff meals and dishes that left the kitchen without a KOT.</li>
        <li><strong>You used less than nothing.</strong> A supplier bill is missing, or a unit is mixed up, such as grams in place of kilos.</li>
        <li><strong>The cost jumped.</strong> Compare the price per unit with last week&apos;s bills before you blame the kitchen.</li>
      </ul>

      <h2>Frequently asked</h2>
      {FAQ.map((f) => <div key={f.q}><h3>{tm(f.q)}</h3><p>{f.a}</p></div>)}

      <h2>When a sheet stops being enough</h2>
      <p>A sheet depends on someone typing every bill twice. In <a href="/restaurant-management-software">XTSY™ POS</a> the counter enters supplier bills once, the owner approves them, and a stock count shows what was used since the last one.</p>
    </GuidePage>
  );
}
