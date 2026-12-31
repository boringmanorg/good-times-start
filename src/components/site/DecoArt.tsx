import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/*
 * The website's Art Deco drawings (owner chose "C. Art Deco", 31 Dec 2026): black and gold, a
 * sunburst behind one plain object per kind of outlet. Drawn in code, so they are sharp at every
 * size and add no image download. Every drawing is decoration: hidden from screen readers.
 */
const INK = "#14151F", RAY = "#20222F", GOLD = "#D8AE55", PALE = "#F3DDA0", CREAM = "#F7F1E3", RED = "#A12444";
const line = { fill: "none", stroke: GOLD, strokeWidth: 3, strokeLinejoin: "round", strokeLinecap: "round" } as const;
const thin = { ...line, strokeWidth: 1.8 } as const;

export type ArtKind = "cafe" | "restaurant" | "bakery" | "stall" | "bar" | "hotel" | "hostel" | "outlets" | "bill" | "phone" | "tablet" | "shop";

/* Every object stands on y = 0, centred on x = 0, about 200 wide and up to 220 tall. */
const Cloche = () => (
  <g>
    <path d="M-92 -18A92 92 0 0 1 92 -18Z" fill={GOLD} />
    {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => <path key={i} d={`M0 -110Q${i * 26} -84 ${i * 20.5} -18`} fill="none" stroke={INK} strokeWidth={1.8} />)}
    <path d="M-92 -18A92 92 0 0 1 -44 -99Q-64 -62 -64 -18Z" fill={PALE} opacity={0.55} />
    <rect x={-110} y={-18} width={220} height={8} fill={PALE} /><rect x={-98} y={-9} width={196} height={8} fill={GOLD} />
    <path d="M-17 -113H17L10 -107H-10Z" fill={PALE} /><circle cy={-125} r={11} fill="none" stroke={GOLD} strokeWidth={5} />
  </g>
);
const Cup = () => (
  <g>
    <ellipse cy={-7} rx={88} ry={9} fill={GOLD} /><ellipse cy={-10} rx={62} ry={5} fill={INK} />
    <path d="M56 -92C98 -98 98 -42 40 -40" {...line} strokeWidth={8} />
    <path d="M-62 -108H62C62 -52 42 -14 0 -14S-62 -52 -62 -108Z" fill={GOLD} />
    <path d="M-62 -108H-34C-34 -56 -24 -26 0 -14C-42 -14 -62 -52 -62 -108Z" fill={PALE} opacity={0.55} />
    {[-28, 0, 28].map((x) => <path key={x} d={`M${x} -96Q${x * 0.9} -46 ${x * 0.3} -18`} stroke={INK} strokeWidth={1.8} fill="none" />)}
    <ellipse cy={-108} rx={62} ry={10} fill={PALE} /><ellipse cy={-107} rx={52} ry={6.5} fill="#5A3318" />
    {[-22, 0, 22].map((x, i) => <path key={x} d={`M${x} ${i === 1 ? -130 : -126}c-12 -14 12 -24 0 -38c-8 -10 5 -16 0 ${i === 1 ? -26 : -18}`} {...line} />)}
  </g>
);
const Cake = () => (
  <g>
    <rect x={-104} y={-14} width={208} height={8} fill={PALE} /><path d="M-22 -6H22L30 0H-30Z" fill={GOLD} />
    {([[84, 56, 14], [60, 46, 70], [36, 38, 116]] as const).map(([w, h, y]) => (
      <g key={w}>
        <rect x={-w} y={-y - h} width={w * 2} height={h} fill={INK} stroke={GOLD} strokeWidth={3} />
        <rect x={-w} y={-y - h} width={w * 2} height={12} fill={GOLD} />
        {Array.from({ length: Math.round(w / 12) }, (_, i) => { const s = (w * 2) / Math.round(w / 12); return <path key={i} d={`M${-w + i * s} ${-y - h + 12}q${s / 2} 20 ${s} 0`} fill={GOLD} />; })}
      </g>
    ))}
    <circle cy={-166} r={12} fill={RED} /><path d="M0 -177C2 -192 14 -196 22 -194" {...thin} />
  </g>
);
const Cart = () => (
  <g>
    <path d="M-86 -150V-34M86 -150V-34" {...line} strokeWidth={5} />
    <path d="M-104 -146L-84 -192H84L104 -146Z" fill={INK} stroke={GOLD} strokeWidth={3} />
    {[0, 2, 4].map((i) => <path key={i} d={`M${-104 + i * 41.6} -146L${-84 + i * 33.6} -192h33.6L${-104 + (i + 1) * 41.6} -146Z`} fill={GOLD} />)}
    {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M${-104 + i * 41.6} -146q20.8 26 41.6 0Z`} fill={i % 2 ? CREAM : RED} />)}
    <rect x={-98} y={-88} width={196} height={9} fill={PALE} />
    <rect x={-86} y={-79} width={172} height={48} fill={INK} stroke={GOLD} strokeWidth={3} />
    <path d="M-64 -55L-43 -69L-22 -55L-43 -41ZM-22 -55L0 -69L22 -55L0 -41ZM22 -55L43 -69L64 -55L43 -41Z" {...thin} />
    <path d="M-46 -88A27 27 0 0 1 8 -88Z" fill={GOLD} /><circle cx={-19} cy={-119} r={4.5} fill={PALE} />
    <rect x={30} y={-114} width={11} height={26} rx={3} fill={PALE} /><rect x={48} y={-108} width={11} height={20} rx={3} fill={GOLD} />
    {[-50, 50].map((x) => <g key={x}><circle cx={x} cy={-23} r={22} fill={INK} stroke={GOLD} strokeWidth={4} /><path d={`M${x - 20} -23h40M${x} -43v40M${x - 14} -37l28 28M${x + 14} -37l-28 28`} {...thin} /><circle cx={x} cy={-23} r={5} fill={PALE} /></g>)}
  </g>
);
const Glass = ({ x, s = 1 }: { x: number; s?: number }) => (
  <g transform={`translate(${x} 0) scale(${s})`}>
    <path d="M-34 -150H34C34 -112 18 -92 0 -90C-18 -92 -34 -112 -34 -150Z" fill={INK} stroke={GOLD} strokeWidth={3} />
    <path d="M-31 -132H31C28 -108 15 -95 0 -93C-15 -95 -28 -108 -31 -132Z" fill={GOLD} />
    <rect x={-2} y={-91} width={4} height={82} fill={GOLD} /><path d="M-28 0C-20 -8 -6 -8 0 -13C6 -8 20 -8 28 0Z" fill={GOLD} />
  </g>
);
const Bottle = ({ x, s = 1 }: { x: number; s?: number }) => (
  <g transform={`translate(${x} 0) scale(${s})`}>
    <path d="M-13 -250H13V-196C13 -176 34 -170 34 -146V-1H-34V-146C-34 -170 -13 -176 -13 -196Z" fill={INK} stroke={GOLD} strokeWidth={3} />
    <rect x={-16} y={-262} width={32} height={14} fill={GOLD} /><rect x={-34} y={-116} width={68} height={72} fill={GOLD} />
    <path d="M0 -104L22 -80L0 -56L-22 -80Z" fill={INK} /><path d="M0 -94L13 -80L0 -66L-13 -80Z" fill={PALE} />
  </g>
);
const Bar = () => <g><Glass x={-68} s={0.95} /><Bottle x={4} s={0.84} /><Glass x={72} s={0.78} /></g>;
const Hotel = () => (
  <g>
    {([[96, 96], [66, 150], [36, 192]] as const).map(([w, h]) => <rect key={w} x={-w} y={-h} width={w * 2} height={h} fill={INK} stroke={GOLD} strokeWidth={3} />)}
    <path d="M-20 -192L0 -224L20 -192Z" fill={GOLD} /><path d="M0 -224V-240" {...line} />
    {[-24, 0, 24].map((x) => <path key={x} d={`M${x} -182V-58`} stroke={GOLD} strokeWidth={x ? 1.8 : 5} />)}
    {[-172, -148, -124, -100, -76].map((y) => <g key={y}><rect x={-17} y={y} width={9} height={14} fill={PALE} /><rect x={8} y={y} width={9} height={14} fill={PALE} /></g>)}
    {[-136, -112, -88].map((y) => <g key={y}><rect x={-56} y={y} width={10} height={14} fill={GOLD} /><rect x={46} y={y} width={10} height={14} fill={GOLD} /></g>)}
    {[-82, -56, -30].map((y) => <g key={y}><rect x={-87} y={y} width={12} height={14} fill={GOLD} /><rect x={75} y={y} width={12} height={14} fill={GOLD} /></g>)}
    <path d="M-44 -46H44L36 -58H-36Z" fill={RED} /><path d="M-26 0V-28A26 26 0 0 1 26 -28V0Z" fill={GOLD} /><path d="M0 0V-52" stroke={INK} strokeWidth={2} />
  </g>
);
const Hostel = () => (
  <g>
    <g transform="translate(-38 0)">
      <path d="M-22 -166C-22 -196 22 -196 22 -166" {...line} strokeWidth={6} />
      <path d="M-58 -10V-116C-58 -152 -36 -166 0 -166S58 -152 58 -116V-10Q58 0 48 0H-48Q-58 0 -58 -10Z" fill={GOLD} />
      <path d="M-58 -10V-116C-58 -146 -44 -160 -22 -164C-34 -150 -38 -136 -38 -116V0H-48Q-58 0 -58 -10Z" fill={PALE} opacity={0.55} />
      <path d="M-54 -116C-40 -96 40 -96 54 -116" fill="none" stroke={INK} strokeWidth={3} />
      <rect x={-38} y={-72} width={76} height={54} rx={3} fill={INK} /><path d="M-38 -54H38" {...thin} /><path d="M0 -50L13 -36L0 -22L-13 -36Z" fill={GOLD} />
      <rect x={-7} y={-112} width={14} height={20} fill={RED} />
    </g>
    <g transform="translate(66 0) scale(.58)"><Cup /></g>
  </g>
);
const Shop = ({ x = 0, s = 1, red = false }: { x?: number; s?: number; red?: boolean }) => (
  <g transform={`translate(${x} 0) scale(${s})`}>
    <path d="M-80 -170H80V0H-80Z" fill={INK} stroke={GOLD} strokeWidth={3} /><path d="M-88 -170H88V-180H60V-194H28V-206H-28V-194H-60V-180H-88Z" fill={GOLD} />
    <rect x={-62} y={-160} width={124} height={26} fill={GOLD} /><path d="M-46 -147H46" stroke={INK} strokeWidth={5} strokeDasharray="14 7" />
    {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M${-80 + i * 32} -122h32v12a16 13 0 0 1 -32 0Z`} fill={i % 2 ? CREAM : red ? RED : GOLD} />)}
    <rect x={-64} y={-80} width={70} height={56} fill={GOLD} opacity={0.9} /><path d="M-29 -80V-24M-64 -52H6" stroke={INK} strokeWidth={2} />
    <path d="M22 0V-80H64V0Z" fill={INK} stroke={GOLD} strokeWidth={3} /><circle cx={30} cy={-38} r={3} fill={PALE} /><path d="M43 -72L56 -54L43 -36L30 -54Z" {...thin} />
  </g>
);
const Outlets = () => <g><Shop x={-98} s={0.66} /><Shop x={98} s={0.66} /><Shop s={0.94} red /></g>;
const Bill = () => (
  <g transform="rotate(-4)">
    <path d="M-62 -212H62V-4L51.700 -14L41.300 -4L31 -14L20.700 -4L10.300 -14L0 -4L-10.300 -14L-20.700 -4L-31 -14L-41.300 -4L-51.700 -14L-62 -4Z" fill={CREAM} />
    <path d="M0 -204L13 -190L0 -176L-13 -190Z" fill={GOLD} /><path d="M-46 -166H46M-46 -62H46M-46 -58H46" stroke={INK} strokeWidth={1.6} />
    {[-150, -132, -114, -96, -78].map((y, i) => <path key={y} d={`M-46 ${y}H${8 - (i % 3) * 13}M28 ${y}H46`} stroke={INK} strokeWidth={4} />)}
    <path d="M-46 -40H-14" stroke={INK} strokeWidth={6} /><path d="M12 -40H46" stroke={RED} strokeWidth={7} />
  </g>
);
const Phone = () => (
  <g>
    <rect x={-52} y={-208} width={104} height={204} rx={14} fill={INK} stroke={GOLD} strokeWidth={5} />
    <rect x={-42} y={-196} width={84} height={24} fill={GOLD} /><path d="M-32 -184H4" stroke={INK} strokeWidth={5} />
    {[-154, -134, -114, -94].map((y, i) => <path key={y} d={`M-36 ${y}H${2 - (i % 2) * 12}M20 ${y}H36`} stroke={PALE} strokeWidth={4} />)}
    <path d="M-36 -76H36" stroke={GOLD} strokeWidth={2} /><rect x={-36} y={-58} width={72} height={26} rx={2} fill={RED} /><path d="M-16 -45H16" stroke={CREAM} strokeWidth={5} />
  </g>
);
const Tablet = () => (
  <g>
    <path d="M-40 -2L-26 -34H26L40 -2Z" fill={GOLD} />
    <rect x={-118} y={-184} width={236} height={156} rx={8} fill={INK} stroke={GOLD} strokeWidth={5} /><rect x={-106} y={-172} width={212} height={20} fill={GOLD} />
    {[0, 1, 2].map((r) => [0, 1].map((c) => <rect key={`${r}${c}`} x={-104 + c * 54} y={-142 + r * 34} width={46} height={27} fill={r === 1 && c === 0 ? RED : (r + c) % 2 ? GOLD : RAY} stroke={GOLD} strokeWidth={1.5} />))}
    <rect x={8} y={-142} width={98} height={95} fill={CREAM} />
    {[-130, -116, -102, -88].map((y) => <path key={y} d={`M18 ${y}H58M80 ${y}H96`} stroke={INK} strokeWidth={3} />)}
    <rect x={18} y={-72} width={78} height={16} fill={RED} />
  </g>
);
const ART: Record<ArtKind, () => ReactNode> = { cafe: Cup, restaurant: Cloche, bakery: Cake, stall: Cart, bar: Bar, hotel: Hotel, hostel: Hostel, outlets: Outlets, bill: Bill, phone: Phone, tablet: Tablet, shop: () => <Shop red /> };

/** Which drawing each website page carries. A page not listed has none. */
const PAGE_ART: Record<string, ArtKind> = {
  "/cafe-pos": "cafe", "/pos/small-restaurant": "restaurant", "/pos/bakery": "bakery", "/pos/street-food": "stall", "/pos/bar": "bar",
  "/pos/hotel-restaurant": "hotel", "/pos/hostel-cafe": "hostel", "/pos/multi-outlet": "outlets",
  "/restaurant-billing-software": "bill", "/restaurant-billing-app": "phone", "/restaurant-management-software": "tablet", "/integration-free-restaurant-pos": "shop",
};
export const artForPath = (path: string): ArtKind | undefined => PAGE_ART[path];

const pt = (cx: number, cy: number, r: number, a: number) => `${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
function Rays({ cx, cy, r, n = 24 }: { cx: number; cy: number; r: number; n?: number }) {
  const d = Array.from({ length: n }, (_, i) => { const a = Math.PI + (i * Math.PI) / n; return `M${cx} ${cy}L${pt(cx, cy, r, a)}L${pt(cx, cy, r, a + Math.PI / n / 2)}Z`; }).join("");
  // The burst fades out before the drawing's edge, so it never ends in a hard line. Same id = same gradient.
  const id = `deco-rays-${cx}`;
  return <><defs><radialGradient id={id} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={r}><stop offset="0.3" stopColor="#262939" /><stop offset="1" stopColor={INK} /></radialGradient></defs><path d={d} fill={`url(#${id})`} /></>;
}
const arch = (cx: number, by: number, r: number) => `M${cx - r} ${by}A${r} ${r} 0 0 1 ${cx + r} ${by}`;

/** One outlet's drawing in its own sunburst: cards and page openings. */
export function DecoPicture({ kind, className }: { kind: ArtKind; className?: string }) {
  const Art = ART[kind];
  return (
    <svg viewBox="0 0 480 330" aria-hidden="true" focusable="false" className={cn("block h-auto w-full", className)}>
      <Rays cx={240} cy={286} r={284} n={20} />
      <path d={arch(240, 286, 196)} {...line} /><path d={arch(240, 286, 186)} {...thin} strokeWidth={1.2} />
      <g transform="translate(240 286) scale(.8)"><Art /></g>
      <rect y={286} width={480} height={3} fill={GOLD} /><rect y={294} width={480} height={1.2} fill={GOLD} />
      <path d={Array.from({ length: 13 }, (_, i) => `M${i * 40 - 20} 306l20 14l20 -14`).join("")} fill="none" stroke={GOLD} strokeWidth={1.6} opacity={0.4} />
    </svg>
  );
}

/** The home page's wide counter: the cloche between glasses, a cup, the till and the bill. */
export function DecoCounter({ className }: { className?: string }) {
  const cx = 720, by = 356;
  return (
    <svg viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false" className={cn("block w-full", className)}>
      <Rays cx={cx} cy={by} r={700} n={28} />
      {[330, 318].map((r, i) => <path key={r} d={arch(cx, by, r)} {...line} strokeWidth={i ? 1.2 : 3} />)}
      <g transform={`translate(${cx} ${by}) scale(1.45)`}><Cloche /></g>
      <g transform={`translate(${cx - 215} ${by}) scale(.95)`}><Glass x={0} /></g>
      <g transform={`translate(${cx + 212} ${by}) scale(.88)`}><Bottle x={0} /></g>
      <g transform={`translate(${cx + 284} ${by})`}><Glass x={0} s={0.8} /></g>
      <g transform={`translate(${cx - 440} ${by}) scale(1.05)`}><Tablet /></g>
      <g transform={`translate(${cx + 442} ${by}) scale(.92)`}><Cup /></g>
      <g transform={`translate(${cx - 640} ${by}) scale(.9)`}><Cake /></g>
      <g transform={`translate(${cx + 624} ${by}) scale(.95)`}><Bill /></g>
      <rect y={by} width={1440} height={4} fill={GOLD} /><rect y={by + 10} width={1440} height={1.5} fill={GOLD} />
      <path d={Array.from({ length: 24 }, (_, i) => `M${i * 64 - 48} ${by + 24}l32 24l32 -24M${i * 64 - 48} ${by + 36}l32 24l32 -24`).join("")} fill="none" stroke={GOLD} strokeWidth={2} opacity={0.4} />
    </svg>
  );
}

/** A small stepped ornament under page titles. */
export function DecoRule({ className }: { className?: string }) {
  return <svg viewBox="0 0 160 14" width={160} height={14} aria-hidden="true" focusable="false" className={className}><path d="M0 7H62M98 7H160" stroke={GOLD} strokeWidth={2} /><path d="M80 0L87 7L80 14L73 7Z" fill={GOLD} /><path d="M66 3L70 7L66 11M94 3L90 7L94 11" fill="none" stroke={GOLD} strokeWidth={2} /></svg>;
}
