import { dayLabel, dayLists, placeText, rupees, type Board, type Place } from "./board";

/**
 * The two printed sheets (owner, 1 Jan 2027): Housekeeping Check Out List and Today's Arrival List.
 * The calendar is for the screen only. One description of each sheet feeds both the page that prints (sheetHtml) and
 * the PDF that downloads (sheet-pdf.ts), so the two can't differ. Clean sheets: no notes.
 */
export type SheetKind = "housekeeping" | "arrivals";
export const SHEET_TITLES: Record<SheetKind, string> = {
  housekeeping: "Housekeeping Check Out List",
  arrivals: "Today's Arrival List",
};
/** A list printed ahead for another day doesn't say "today". */
export const sheetTitle = (kind: SheetKind, board: Board, day: string) =>
  kind === "arrivals" && day !== board.day ? "Arrival List" : SHEET_TITLES[kind];
export const sheetFile = (kind: SheetKind, day: string) =>
  `${SHEET_TITLES[kind].replace(/'/g, "")} ${day}`;

export type Cell =
  | string
  | {
      bold?: string;
      /** After the bold words, smaller. */ small?: string;
      text?: string;
      tick?: true;
      span?: number;
      center?: boolean;
    };
export interface SheetTable {
  heading: string;
  head: string[];
  widths: number[];
  rows: Cell[][];
  shade: boolean[];
  /** Written by hand: taller empty rows. */ blank?: boolean;
  none?: string;
  totalRow?: boolean;
}
/** Columns whose heading stands in the middle. */
export const MIDDLE = ["No.", "Damage", "Nights"];
/** At the foot of every sheet. */
export const SIGNATURE = "XTSY\u2122 POS";
export const SIGNATURE_SITE = "posbyxtsy.club";
const TICK: Cell = { tick: true };
const guests = (n: number) => (n ? `[${n} ${n === 1 ? "guest" : "guests"}]` : "");
const named = (g: { guest: string; heads: number }): Cell => ({
  bold: g.guest,
  ...(g.heads ? { small: guests(g.heads) } : {}),
});
/** Everyone on a list, for its heading; nothing while one of them isn't known. */
const all = (rows: { heads: number }[]) =>
  rows.length && rows.every((r) => r.heads)
    ? ` ${guests(rows.reduce((n, r) => n + r.heads, 0))}`
    : "";
const lines = (ps: Place[]) => ps.map(placeText).join("\n");

/** Cells in points; every table is 523 wide (A4 less its margins). */
export function listTables(kind: SheetKind, board: Board, day: string): SheetTable[] {
  const l = dayLists(board, day);
  const today = day === board.day ? " today" : "";
  if (kind === "arrivals") {
    const rows: Cell[][] = l.arrivals.map((a) => [
      named(a),
      { bold: lines(a.places) },
      { text: String(a.nights), center: true },
      dayLabel(a.leaves),
      a.via,
      a.came ? { bold: a.came } : "", // empty to write in by hand
      // Nothing owed by a guest who is in, or who booked through a site, means paid (owner, 2 Jan 2027).
      a.balance
        ? { bold: rupees(a.balance) }
        : a.state !== "due" || a.via !== "Direct"
          ? "Paid"
          : "Nil",
    ]);
    if (rows.length) rows.push([{ bold: "Total", span: 6 }, { bold: rupees(l.total) }]);
    return [
      {
        heading: `Checking in${today}${all(l.arrivals)}`,
        head: ["Guest", "Room and bed", "Nights", "Check-out", "Source", "Checked in", "Balance"],
        widths: [104, 108, 42, 66, 74, 70, 59],
        rows,
        shade: rows.map((_, i) => i % 2 === 1 && i < rows.length - 1),
        none: `No check-ins${today}.`,
        totalRow: rows.length > 0,
      },
    ];
  }
  let room = "",
    band = true;
  const shade: boolean[] = [];
  const out = l.out.map((r): Cell[] => {
    const again = r.place.room === room && !!room;
    if (!again) band = !band;
    room = r.place.room;
    shade.push(band);
    return [
      { text: String(r.no), center: true },
      { bold: again ? "" : r.place.name },
      r.place.beds,
      named(r),
      r.left ? { bold: r.left } : "", // empty to write in by hand
      TICK,
    ];
  });
  // Two guests to a line, read down the left half and then the right: a full house still fits one page.
  const half = Math.ceil(l.inHouse.length / 2);
  const guest = (i: number): Cell[] => {
    const g = l.inHouse[i];
    return g ? [placeText(g.place), named(g), dayLabel(g.leaves)] : ["", "", ""];
  };
  const house = Array.from({ length: half }, (_, i) => [...guest(i), ...guest(half + i)]);
  return [
    {
      heading: `Going out${today}, 10 AM${all(l.out)}`,
      head: ["No.", "Room", "Bed", "Guest", "Check out time", "Damage"],
      widths: [30, 72, 128, 143, 92, 58],
      rows: out,
      shade,
      none: `No check-outs${today}.`,
    },
    {
      heading: `In-house guests, staying on${all(l.inHouse)}`,
      head: ["Room and bed", "Guest", "Until", "Room and bed", "Guest", "Until"],
      widths: [96, 108, 58, 95, 108, 58],
      rows: house,
      shade: house.map((_, i) => i % 2 === 1),
      none: "No other guests in house.",
    },
    // Nobody changes rooms on most days: no empty section then.
    ...(l.changes.length
      ? [
          {
            heading: `Room change${today}`,
            head: ["No.", "Guest", "From", "To", "Time moved", "Damage"],
            widths: [30, 123, 115, 115, 82, 58],
            rows: l.changes.map((c): Cell[] => [
              { text: String(c.no), center: true },
              named(c),
              lines(c.from),
              lines(c.to),
              c.moved ? { bold: c.moved } : "",
              TICK,
            ]),
            shade: l.changes.map(() => false),
          },
        ]
      : []),
    {
      heading: "Damages by guests, if any",
      head: ["No.", "Room and bed", "Guest", "What is damaged"],
      widths: [30, 119, 124, 250],
      rows: [
        ["", "", "", ""],
        ["", "", "", ""],
      ],
      shade: [false, false],
      blank: true,
    },
  ];
}

const esc = (v: string) => v.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const INK = "#2B3148",
  RED = "#A3213F",
  CREAM = "#F7F2E8",
  LINE = "#CFC7B8";
const CSS = `@page{size:A4 portrait;margin:10mm 12mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;padding:14px;background:#fff;color:#111;font:12.5px/1.25 Manrope,"Segoe UI",Arial,sans-serif;max-width:760px;margin:0 auto}
@media print{body{padding:0;max-width:none}}
header{display:flex;justify-content:space-between;align-items:center;border-bottom:2.5px solid ${RED};padding-bottom:6px}
header img{height:42px}header b{font-size:20px;color:${RED}}header div{text-align:right;color:${INK}}h1{font-size:18px;margin:0 0 1px}
h2{font-size:14px;color:${RED};margin:10px 0 4px}table{width:100%;border-collapse:collapse;table-layout:fixed;page-break-inside:auto}tr{page-break-inside:avoid}
th{background:${INK};color:#fff;text-align:left;padding:4px 7px}td{border:1px solid ${LINE};padding:3px 7px;vertical-align:middle;overflow-wrap:break-word;white-space:pre-line}
.s td{background:${CREAM}}.c{text-align:center}.t{display:inline-block;width:13px;height:13px;border:1.6px solid #111;vertical-align:middle}.w td{height:25px}.tot td{border-top:2px solid ${INK}}
small{font-size:.82em;white-space:nowrap}h2{break-after:avoid}footer{margin-top:12px;padding-top:5px;border-top:1px solid ${LINE};display:flex;justify-content:space-between;color:${INK};font-size:11px}`;

function cellHtml(c: Cell): string {
  if (typeof c === "string") return `<td>${esc(c)}</td>`;
  const inner = c.tick
    ? '<span class="t"></span>'
    : c.bold !== undefined
      ? `<b>${esc(c.bold)}</b>${c.small ? ` <small>${esc(c.small)}</small>` : ""}`
      : esc(c.text ?? "");
  return `<td${c.span ? ` colspan="${c.span}"` : ""}${c.tick || c.center ? ' class="c"' : ""}>${inner}</td>`;
}
function tableHtml(t: SheetTable): string {
  if (!t.rows.length) return `<h2>${esc(t.heading)}</h2><p>${esc(t.none ?? "None.")}</p>`;
  const body = t.rows
    .map(
      (r, i) =>
        `<tr class="${t.shade[i] ? "s" : ""}${t.blank ? " w" : ""}${t.totalRow && i === t.rows.length - 1 ? " tot" : ""}">${r.map(cellHtml).join("")}</tr>`,
    )
    .join("");
  return `<h2>${esc(t.heading)}</h2><table><colgroup>${t.widths.map((w) => `<col style="width:${(w / 5.23).toFixed(2)}%">`).join("")}</colgroup><thead><tr>${t.head.map((h) => `<th${MIDDLE.includes(h) ? ' class="c"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`;
}
/** A whole page, ready to show in a frame and print. `logo` is a data or http address, or "". */
export function sheetHtml(kind: SheetKind, board: Board, day: string, logo: string): string {
  const title = sheetTitle(kind, board, day);
  const body = listTables(kind, board, day).map(tableHtml).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(sheetFile(kind, day))}</title><style>${CSS}</style></head><body><header>${logo ? `<img src="${esc(logo)}" alt="${esc(board.hotel)}">` : `<b>${esc(board.hotel)}</b>`}<div><h1>${esc(title)}</h1>${esc(dayLabel(day, "long"))}</div></header>${body}<footer><b>${SIGNATURE}</b><span>${SIGNATURE_SITE}</span></footer></body></html>`;
}
