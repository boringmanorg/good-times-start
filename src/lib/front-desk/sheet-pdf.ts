import type { jsPDF } from "jspdf";
import regular from "@/assets/fonts/sheet.ttf?url";
import bold from "@/assets/fonts/sheet-Bold.ttf?url";
import { dayLabel, type Board } from "./board";
import { calendarLines, listTables, sheetTitle, type Cell, type SheetKind } from "./sheets";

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
const text = (c: Cell) => (typeof c === "string" ? c : c.tick ? "" : (c.bold ?? c.text ?? ""));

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
  const head = () => {
    doc.setFont("sheet", "bold");
    if (img) doc.addImage(`data:image/png;base64,${img}`, "PNG", 36, 28, 146, 47.8);
    else {
      doc.setFontSize(15).setTextColor(...RED);
      doc.text(board.hotel, 36, 56);
    }
    doc.setTextColor(...INK).setFontSize(15);
    doc.text(sheetTitle(kind, board, day), 559, 48, { align: "right" });
    doc.setFont("sheet", "normal").setFontSize(10.5);
    doc.text(dayLabel(day, "long"), 559, 66, { align: "right" });
    doc
      .setDrawColor(...RED)
      .setLineWidth(2)
      .line(36, 86, 559, 86);
  };
  if (kind === "calendar") {
    head();
    calendar(doc, board, day);
    return doc.output("blob");
  }
  let y = 100;
  for (const t of listTables(kind, board, day)) {
    const need = 24 + 26 * Math.min(4, t.rows.length + 1);
    if (y + need > 800) {
      doc.addPage();
      y = 100;
    }
    doc
      .setFont("sheet", "bold")
      .setFontSize(13)
      .setTextColor(...RED);
    doc.text(t.heading, 42, y + 12);
    if (!t.rows.length) {
      doc.setFont("sheet", "normal").setFontSize(10.5).setTextColor(17, 17, 17);
      doc.text(t.none ?? "None.", 42, y + 34);
      y += 50;
      continue;
    }
    autoTable(doc, {
      startY: y + 20,
      margin: { left: 36, right: 36, top: 100, bottom: 40 },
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
        fontSize: 10.5,
        textColor: 17,
        lineColor: LINE,
        lineWidth: 0.6,
        cellPadding: { top: 6, bottom: 6, left: 8, right: 6 },
        valign: "middle",
        minCellHeight: t.blank ? 28 : 25,
      },
      headStyles: {
        font: "sheet",
        fontStyle: "bold",
        fillColor: INK,
        textColor: 255,
        minCellHeight: 22,
      },
      columnStyles: Object.fromEntries(t.widths.map((w, i) => [i, { cellWidth: w }])),
      didParseCell: (d) => {
        if (
          d.section === "head" &&
          ["No.", "Cleaned", "Damage", "Nights"].includes(t.head[d.column.index] ?? "")
        ) {
          d.cell.styles.halign = "center";
          d.cell.styles.cellPadding = { top: 6, bottom: 6, left: 2, right: 2 };
        }
        if (d.section === "body" && t.shade[d.row.index]) d.cell.styles.fillColor = CREAM;
      },
      didDrawCell: (d) => {
        const c = d.section === "body" ? t.rows[d.row.index]?.[d.column.index] : undefined;
        if (typeof c === "object" && c.tick)
          doc
            .setDrawColor(17, 17, 17)
            .setLineWidth(1)
            .rect(d.cell.x + d.cell.width / 2 - 6, d.cell.y + d.cell.height / 2 - 6, 12, 12);
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    head();
    doc.setFont("sheet", "normal").setFontSize(8);
    doc.text(`Page ${p} of ${pages}`, 559, 822, { align: "right" });
  }
  return doc.output("blob");
}

/** Seven nights on one page; the lines shrink to fit a bigger property. */
function calendar(doc: jsPDF, board: Board, day: string) {
  const { nights, lines } = calendarLines(board, day);
  const x0 = 142,
    w = (559 - x0) / nights.length,
    top = 98,
    h = Math.min(15, (790 - top - 18) / lines.length),
    size = Math.min(7.5, h * 0.56);
  const mid = (y: number) => y + h / 2 + size * 0.36;
  doc
    .setFillColor(...INK)
    .rect(36, top, 523, 18, "F")
    .setFont("sheet", "bold")
    .setFontSize(8)
    .setTextColor(255, 255, 255);
  doc.text("Room", 41, top + 12);
  nights.forEach((n, i) =>
    doc.text(dayLabel(n), x0 + w * (i + 0.5), top + 12, { align: "center" }),
  );
  const clip = (s: string, room: number) => {
    let t = s;
    while (t && doc.getTextWidth(t) > room) t = t.slice(0, -1);
    return t;
  };
  lines.forEach((l, k) => {
    const y = top + 18 + k * h;
    doc.setFontSize(size);
    if (l.kind === "type") {
      doc
        .setFillColor(...CREAM)
        .rect(36, y, 523, h, "F")
        .setFont("sheet", "bold")
        .setTextColor(...RED);
      doc.text(clip(l.label, x0 - 45), 41, mid(y));
      doc.setTextColor(...INK);
      l.free!.forEach((f, i) =>
        doc.text(`${f ?? "–"} free`, x0 + w * (i + 0.5), mid(y), { align: "center" }),
      );
    } else {
      doc.setFont("sheet", "bold").setTextColor(17, 17, 17);
      doc.text(l.label, 41, mid(y));
      doc
        .setFont("sheet", "normal")
        .setDrawColor(...LINE)
        .setLineWidth(0.3);
      nights.forEach((_, i) => doc.line(x0 + w * i, y, x0 + w * i, y + h));
      if (l.closed) {
        doc
          .setFillColor(237, 237, 237)
          .rect(x0 + w * l.closed.start, y + 0.8, w * (l.closed.end - l.closed.start), h - 1.6, "F")
          .setTextColor(110, 110, 110);
        doc.text("Closed", x0 + w * l.closed.start + 4, mid(y));
      }
      for (const b of l.bars!) {
        const bx = x0 + w * b.start + 0.6,
          bw = w * (b.end - b.start) - 1.2;
        if (b.state === "in") doc.setFillColor(...INK).setTextColor(255, 255, 255);
        else if (b.state === "due") doc.setFillColor(240, 217, 222).setTextColor(92, 15, 34);
        else doc.setFillColor(226, 226, 226).setTextColor(85, 85, 85);
        doc.roundedRect(bx, y + 1, bw, h - 2, 2, 2, "F");
        doc.text(clip(b.text, bw - 5), bx + 3, mid(y));
      }
    }
    doc
      .setDrawColor(...LINE)
      .setLineWidth(0.3)
      .line(36, y + h, 559, y + h);
  });
  const end = top + 18 + lines.length * h;
  let kx = 41;
  const ky = end + 14;
  doc.setFontSize(8);
  for (const [name, c] of [
    ["Checked in", INK],
    ["Booked", [240, 217, 222]],
    ["Checked out or closed", [226, 226, 226]],
  ] as [string, [number, number, number]][]) {
    doc
      .setFillColor(...c)
      .roundedRect(kx, ky - 6, 18, 8, 2, 2, "F")
      .setTextColor(...INK);
    doc.text(name, kx + 23, ky + 0.5);
    kx += 23 + doc.getTextWidth(name) + 18;
  }
}
