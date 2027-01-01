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
  string | { bold?: string; text?: string; tick?: true; span?: number; center?: boolean };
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
const TICK: Cell = { tick: true };
const lines = (ps: Place[]) => ps.map(placeText).join("\n");

/** Cells in points; every table is 523 wide (A4 less its margins). */
export function listTables(kind: SheetKind, board: Board, day: string): SheetTable[] {
  const l = dayLists(board, day);
  const today = day === board.day ? " today" : "";
  if (kind === "arrivals") {
    const rows: Cell[][] = l.arrivals.map((a) => [
      { bold: a.guest },
      { bold: lines(a.places) },
      { text: String(a.nights), center: true },
      dayLabel(a.leaves),
      a.balance ? { bold: rupees(a.balance) } : "Nil",
    ]);
    if (rows.length) rows.push([{ bold: "Total", span: 4 }, { bold: rupees(l.total) }]);
    return [
      {
        heading: `Checking in${today}`,
        head: ["Guest", "Room and bed", "Nights", "Check-out", "Balance"],
        widths: [148, 163, 52, 82, 78],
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
      { bold: r.guest },
      TICK,
      TICK,
    ];
  });
  return [
    {
      heading: `Going out${today}, 10 AM`,
      head: ["No.", "Room", "Bed", "Guest", "Cleaned", "Damage"],
      widths: [34, 84, 149, 126, 65, 65],
      rows: out,
      shade,
      none: `No check-outs${today}.`,
    },
    {
      heading: `Room change${today}`,
      head: ["No.", "Guest", "From", "To", "Cleaned", "Damage"],
      widths: [34, 119, 120, 120, 65, 65],
      rows: l.changes.map((c) => [
        { text: String(c.no), center: true },
        { bold: c.guest },
        lines(c.from),
        lines(c.to),
        TICK,
        TICK,
      ]),
      shade: l.changes.map(() => false),
      none: `No room change${today}.`,
    },
    {
      heading: "Damages by guests, if any",
      head: ["No.", "Room and bed", "Guest", "What is damaged"],
      widths: [34, 119, 120, 250],
      rows: [
        ["", "", "", ""],
        ["", "", "", ""],
        ["", "", "", ""],
      ],
      shade: [false, false, false],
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
body{margin:0;padding:18px;background:#fff;color:#111;font:13.5px/1.35 Manrope,"Segoe UI",Arial,sans-serif;max-width:760px;margin:0 auto}
@media print{body{padding:0;max-width:none}}
header{display:flex;justify-content:space-between;align-items:center;border-bottom:2.5px solid ${RED};padding-bottom:9px}
header img{height:58px}header b{font-size:20px;color:${RED}}header div{text-align:right;color:${INK}}h1{font-size:20px;margin:0 0 3px}
h2{font-size:16px;color:${RED};margin:16px 0 7px}table{width:100%;border-collapse:collapse;table-layout:fixed;page-break-inside:auto}tr{page-break-inside:avoid}
th{background:${INK};color:#fff;text-align:left;padding:7px 9px}td{border:1px solid ${LINE};padding:6px 9px;vertical-align:middle;overflow-wrap:break-word;white-space:pre-line}
.s td{background:${CREAM}}.c{text-align:center}.t{display:inline-block;width:16px;height:16px;border:1.6px solid #111;vertical-align:middle}.w td{height:33px}.tot td{border-top:2px solid ${INK}}`;

function cellHtml(c: Cell): string {
  if (typeof c === "string") return `<td>${esc(c)}</td>`;
  const inner = c.tick
    ? '<span class="t"></span>'
    : c.bold !== undefined
      ? `<b>${esc(c.bold)}</b>`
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
  return `<h2>${esc(t.heading)}</h2><table><colgroup>${t.widths.map((w) => `<col style="width:${(w / 5.23).toFixed(2)}%">`).join("")}</colgroup><thead><tr>${t.head.map((h) => `<th${["No.", "Cleaned", "Damage", "Nights"].includes(h) ? ' class="c"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`;
}
/** A whole page, ready to show in a frame and print. `logo` is a data or http address, or "". */
export function sheetHtml(kind: SheetKind, board: Board, day: string, logo: string): string {
  const title = sheetTitle(kind, board, day);
  const body = listTables(kind, board, day).map(tableHtml).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(sheetFile(kind, day))}</title><style>${CSS}</style></head><body><header>${logo ? `<img src="${esc(logo)}" alt="${esc(board.hotel)}">` : `<b>${esc(board.hotel)}</b>`}<div><h1>${esc(title)}</h1>${esc(dayLabel(day, "long"))}</div></header>${body}</body></html>`;
}
