import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Download, Share } from "lucide-react";
import { GuidePage } from "@/components/site/GuidePage";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";
import { QR_CARD_SIZES, qrCardFileName, type QrCardSize } from "@/lib/qr-card";
import { drawQrCard } from "@/lib/qr-card-image";
import { cardLinkProblem, shareText } from "@/lib/tools-logic";

/* Free tool: a designer QR card for any restaurant's menu or order link. Drawn in the browser; nothing is sent anywhere. */
const FAQ = [
  {
    q: "How do I make a QR code for my restaurant menu?",
    a: "Paste the link to your menu (a Google Drive PDF, your website, your Instagram or a QR ordering page), type the restaurant's name and address, pick a size and download the card. Print it on thick paper or a sticker sheet.",
  },
  {
    q: "What size should a table QR code be?",
    a: "On a table, a code at least 4 to 5 cm wide scans easily from a seated guest's phone. The A6 table card and the 3 × 3 inch sticker both print it larger than that; use A4 at the entrance or window.",
  },
  {
    q: "Is this QR code free and does it expire?",
    a: "Yes, it is free and it never expires: the code holds your link directly, so it keeps working as long as the link does. There is no sign-up and nothing is stored.",
  },
];

export const Route = createFileRoute("/tools/qr-code-menu-card-maker/{-$sub}")({
  params: SILENT_PARAMS,
  head: () =>
    pageHead({
      path: "/tools/qr-code-menu-card-maker",
      title: "Free QR menu card maker for restaurants (print-ready)",
      description:
        "Turn your menu or order link into a print-ready QR card with your restaurant's name and address: sticker, A6 table card, A5, A4 poster or WhatsApp size. Free.",
      type: "WebApplication",
      modified: "2026-12-11",
      faq: FAQ,
    }),
  component: QrCardTool,
});

const field = "w-full rounded-lg border border-[#958a78] bg-white px-2.5 py-2 text-sm";

function QrCardTool() {
  const [link, setLink] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [headline, setHeadline] = useState("Scan for the menu");
  const [label, setLabel] = useState("");
  const [size, setSize] = useState<QrCardSize>("tent");
  const [preview, setPreview] = useState("");
  const problem = cardLinkProblem(link);
  const ready = !problem && name.trim().length > 0;
  const text = {
    name: name.trim(),
    address: address.trim(),
    headline: headline.trim() || "Scan for the menu",
    label: label.trim(),
    subline: "Scan with your phone camera · No app needed",
    footer: "Free QR card from XTSY POS · posbyxtsy.club",
  };

  useEffect(() => {
    if (!ready) {
      setPreview("");
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      void drawQrCard(link.trim(), size, text)
        .then((u) => {
          if (live) setPreview(u);
        })
        .catch(() => undefined);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- redraw when any input changes
  }, [ready, link, name, address, headline, label, size]);

  const download = () => {
    if (!preview) return;
    const a = document.createElement("a");
    a.href = preview;
    a.download = qrCardFileName(name, label, size);
    a.click();
  };
  const share = async () => {
    const url = "https://www.posbyxtsy.club/tools/qr-code-menu-card-maker";
    try {
      if (navigator.share)
        await navigator.share({
          title: "Free QR menu card maker",
          text: shareText("qr-card"),
          url,
        });
      else
        window.open(
          `https://wa.me/?text=${encodeURIComponent(`${shareText("qr-card")} ${url}`)}`,
          "_blank",
          "noopener",
        );
    } catch {
      /* closed the share sheet */
    }
  };

  return (
    <GuidePage
      eyebrow="Free tool"
      title="QR menu card maker"
      checked="11 December 2026"
      answer={
        <>
          <strong>
            Paste your menu or order link, type your restaurant's name and address, pick a size and
            download.
          </strong>{" "}
          You get a print-ready card, not a bare code: your name and address on top, the QR in a
          framed tile, an optional table or room name and a short scan line. Everything is drawn in
          your browser; nothing is uploaded.
        </>
      }
      related={[
        {
          href: "/restaurant-pos",
          label: "Restaurant POS: QR ordering that sends orders to the kitchen (Pro)",
        },
        { href: "/tools/food-cost-calculator", label: "Free food cost calculator" },
      ]}
    >
      <section
        aria-label="QR card maker"
        className="not-prose grid gap-5 rounded-2xl border border-[#1F2230]/10 bg-white p-4 text-[#1F2230] sm:p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]"
      >
        <div className="space-y-3">
          <label className="block text-sm font-semibold">
            Link the QR opens
            <input
              className={`${field} mt-1`}
              inputMode="url"
              placeholder="https://… your menu, website or order page"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
            {link && problem ? (
              <span className="mt-1 block text-xs font-normal text-[#A12444]">{problem}</span>
            ) : null}
          </label>
          <label className="block text-sm font-semibold">
            Restaurant name
            <input
              className={`${field} mt-1`}
              maxLength={60}
              placeholder="e.g. Green Leaf Café"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="block text-sm font-semibold">
            Address (printed under the name)
            <input
              className={`${field} mt-1`}
              maxLength={120}
              placeholder="Street, area, city"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              Headline
              <input
                className={`${field} mt-1`}
                maxLength={30}
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
              />
            </label>
            <label className="block text-sm font-semibold">
              Table or room (optional)
              <input
                className={`${field} mt-1`}
                maxLength={16}
                placeholder="Table 4"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
          </div>
          <fieldset>
            <legend className="text-sm font-semibold">Size</legend>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              {QR_CARD_SIZES.map((s) => (
                <label
                  key={s.id}
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2 text-sm ${size === s.id ? "border-[#A12444] bg-[#A12444]/5" : "border-[#1F2230]/15"}`}
                >
                  <input
                    type="radio"
                    name="size"
                    className="mt-1"
                    checked={size === s.id}
                    onChange={() => setSize(s.id)}
                  />
                  <span>
                    <span className="font-semibold">{s.label}</span>
                    <span className="block text-xs text-[#1F2230]/60">{s.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="flex flex-col items-center gap-3">
          {preview ? (
            <img
              src={preview}
              alt={`QR card for ${name}`}
              className="w-full max-w-72 rounded-lg border border-[#1F2230]/10 shadow-sm"
            />
          ) : (
            <div className="grid aspect-[3/4] w-full max-w-72 place-items-center rounded-lg border border-dashed border-[#1F2230]/25 p-4 text-center text-sm text-[#1F2230]/60">
              Add a link and your restaurant's name to see the card
            </div>
          )}
          <button
            type="button"
            disabled={!preview}
            onClick={download}
            className="inline-flex min-h-11 w-full max-w-72 items-center justify-center gap-2 rounded-full bg-[#A12444] px-4 text-sm font-semibold text-white disabled:opacity-40"
          >
            <Download className="size-4" />
            Download PNG
          </button>
          <button
            type="button"
            onClick={() => void share()}
            className="inline-flex min-h-11 w-full max-w-72 items-center justify-center gap-2 rounded-full border border-[#1F2230]/20 px-4 text-sm font-semibold"
          >
            <Share className="size-4" />
            Share this free tool
          </button>
          <p className="text-center text-xs text-[#1F2230]/60">
            Print sizes are at 300 dpi. Test-scan before printing many.
          </p>
        </div>
      </section>
      <h2>Tips for a QR card guests actually scan</h2>
      <ul>
        <li>
          Put the code where a seated guest's phone reaches it easily: a table card or sticker, not
          the wall behind the table.
        </li>
        <li>
          Say what happens when they scan ("Scan for the menu", "Scan to order"). A bare code gets
          fewer scans.
        </li>
        <li>
          Use a link you control. If your menu PDF changes, replace the file behind the same link
          instead of printing new cards.
        </li>
        <li>
          With XTSY POS Pro, the QR opens your own ordering page: guests order and the kitchen gets
          the KOT, with no commission to XTSY.
        </li>
      </ul>
    </GuidePage>
  );
}
