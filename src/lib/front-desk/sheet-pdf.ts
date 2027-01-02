import type { jsPDF } from "jspdf";
import regular from "@/assets/fonts/sheet.ttf?url";
import bold from "@/assets/fonts/sheet-Bold.ttf?url";
import { dayLabel, type Board } from "./board";
import {
  listTables,
  MIDDLE,
  sheetTitle,
  SIGNATURE,
  SIGNATURE_SITE,
  type Cell,
  type SheetKind,
} from "./sheets";

/** The sheets as real PDF files, with the rupee sign (jsPDF's own fonts have none). */
const INK: [number, number, number] = [43, 49, 72],
  RED: [number, number, number] = [163, 33, 63],
  CREAM: [number, number, number] = [247, 242, 232],
  LINE: [number, number, number] = [207, 199, 184];

async function base64(url: string): Promise<string> {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
const SIZE = 9,
  SMALL = 7.5;
const text = (c: Cell) =>
  typeof c === "string"
    ? c
    : c.tick
      ? ""
      : `${c.bold ?? c.text ?? ""}${c.small ? ` ${c.small}` : ""}`;

export async function sheetPdf(
  kind: SheetKind,
  board: Board,
  day: string,
  logo: string,
): Promise<Blob> {
  const [{ jsPDF }, { default: autoTable }, r, b, img] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    base64(regular),
    base64(bold),
    logo ? base64(logo) : "",
  ]);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.addFileToVFS("s.ttf", r);
  doc.addFont("s.ttf", "sheet", "normal");
  doc.addFileToVFS("sb.ttf", b);
  doc.addFont("sb.ttf", "sheet", "bold");
  /** A name's lines, where the last one ends, and whether its guests need a line of their own. */
  const fit = (c: { bold?: string; small?: string }, width: number) => {
    const room = width - 10;
    doc.setFont("sheet", "normal").setFontSize(SMALL);
    const wide = doc.getTextWidth(c.small ?? "");
    doc.setFont("sheet", "bold").setFontSize(SIZE);
    const name = doc.splitTextToSize(c.bold ?? "", room) as string[];
    const end = doc.getTextWidth(name.at(-1) ?? "") + 4;
    return { name, end, own: end + wide > room };
  };
  const head = () => {
    doc.setFont("sheet", "bold");
    if (img) doc.addImage(`data:image/png;base64,${img}`, "PNG", 36, 24, 116, 38);
    else {
      doc.setFontSize(15).setTextColor(...RED);
      doc.text(board.hotel, 36, 48);
    }
    doc.setTextColor(...INK).setFontSize(15);
    doc.text(sheetTitle(kind, board, day), 559, 40, { align: "right" });
    doc.setFont("sheet", "normal").setFontSize(10.5);
    doc.text(dayLabel(day, "long"), 559, 56, { align: "right" });
    doc
      .setDrawColor(...RED)
      .setLineWidth(2)
      .line(36, 68, 559, 68);
  };
  let y = 74;
  for (const t of listTables(kind, board, day)) {
    const need = 20 + 19 * Math.min(4, t.rows.length + 1);
    if (y + need > 806) {
      doc.addPage();
      y = 74;
    }
    doc
      .setFont("sheet", "bold")
      .setFontSize(11.5)
      .setTextColor(...RED);
    doc.text(t.heading, 36, y + 11);
    if (!t.rows.length) {
      doc.setFont("sheet", "normal").setFontSize(10.5).setTextColor(17, 17, 17);
      doc.text(t.none ?? "None.", 36, y + 25);
      y += 34;
      continue;
    }
    autoTable(doc, {
      startY: y + 16,
      margin: { left: 36, right: 36, top: 76, bottom: 34 },
      theme: "grid",
      head: [t.head],
      rowPageBreak: "avoid",
      body: t.rows.map((row) =>
        row.map((c) => ({
          content: text(c),
          colSpan: typeof c === "object" ? (c.span ?? 1) : 1,
          styles:
            typeof c === "object"
              ? {
                  fontStyle: c.bold !== undefined ? ("bold" as const) : ("normal" as const),
                  halign: c.center ? ("center" as const) : ("left" as const),
                }
              : {},
        })),
      ),
      styles: {
        font: "sheet",
        fontSize: SIZE,
        textColor: 17,
        lineColor: LINE,
        lineWidth: 0.6,
        cellPadding: { top: 2.5, bottom: 2.5, left: 6, right: 4 },
        valign: "middle",
        minCellHeight: t.blank ? 21 : 17,
      },
      headStyles: {
        font: "sheet",
        fontStyle: "bold",
        fillColor: INK,
        textColor: 255,
        minCellHeight: 17,
      },
      columnStyles: Object.fromEntries(t.widths.map((w, i) => [i, { cellWidth: w }])),
      didParseCell: (d) => {
        if (d.section === "head" && MIDDLE.includes(t.head[d.column.index] ?? "")) {
          d.cell.styles.halign = "center";
          d.cell.styles.cellPadding = { top: 3, bottom: 3, left: 2, right: 2 };
        }
        if (d.section === "body" && t.shade[d.row.index]) d.cell.styles.fillColor = CREAM;
        const c = d.section === "body" ? t.rows[d.row.index]?.[d.column.index] : undefined;
        if (typeof c === "object" && c.small) {
          const { name, own } = fit(c, t.widths[d.column.index] ?? 0);
          d.cell.text = Array.from({ length: name.length + Number(own) }, () => " ");
        }
      },
      // A name with its guests in smaller print: `fit` measures the lines, we write them.
      willDrawCell: (d) => {
        const c = d.section === "body" ? t.rows[d.row.index]?.[d.column.index] : undefined;
        if (typeof c === "object" && c.small) d.cell.text = [];
      },
      didDrawCell: (d) => {
        const c = d.section === "body" ? t.rows[d.row.index]?.[d.column.index] : undefined;
        if (typeof c === "object" && c.small && c.bold !== undefined) {
          const { name, end, own } = fit(c, d.cell.width);
          const step = SIZE * 1.15;
          doc.setTextColor(17, 17, 17).setFont("sheet", "bold").setFontSize(SIZE);
          let at =
            d.cell.y + (d.cell.height - step * (name.length + Number(own))) / 2 + SIZE * 0.93;
          for (const line of name) {
            doc.text(line, d.cell.x + 6, at);
            at += step;
          }
          doc.setFont("sheet", "normal").setFontSize(SMALL);
          doc.text(c.small, d.cell.x + 6 + (own ? 0 : end), own ? at : at - step);
        }
        if (typeof c === "object" && c.tick)
          doc
            .setDrawColor(17, 17, 17)
            .setLineWidth(1)
            .rect(d.cell.x + d.cell.width / 2 - 5, d.cell.y + d.cell.height / 2 - 5, 10, 10);
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    head();
    doc
      .setFont("sheet", "bold")
      .setFontSize(8.5)
      .setTextColor(...INK);
    doc.text(SIGNATURE, 36, 826);
    doc.setFont("sheet", "normal").setFontSize(8);
    doc.text(SIGNATURE_SITE, 297.5, 826, { align: "center" });
    doc.text(`Page ${p} of ${pages}`, 559, 826, { align: "right" });
  }
  return doc.output("blob");
}
