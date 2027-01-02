import type { ReactNode } from "react";
import type { Mark } from "@/lib/front-desk/house";

/** The fan's colours stand on ink, so each is a step lighter than on the cream page. */
const RAY: Record<Mark, string> = {
  in: "#d8ae55",
  leaving: "#d9506f",
  coming: "#7da9dc",
  free: "#34384c",
  closed: "#20222f",
};
const WORD: Record<Mark, string> = {
  in: "occupied",
  leaving: "leaving today",
  coming: "arriving today",
  free: "free",
  closed: "closed",
};
const ORDER: Mark[] = ["in", "leaving", "coming", "free", "closed"];

/** The hotel as one fan: a ray for every private room and bed, in the colour of how it stands. */
export function BedFan({ marks, taken, size }: { marks: Mark[]; taken: number; size: number }) {
  const rays = [...marks].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const step = Math.PI / Math.max(1, rays.length);
  const gap = Math.min(0.012, step * 0.18);
  const at = (r: number, a: number) =>
    `${(200 - r * Math.cos(a)).toFixed(1)} ${(196 - r * Math.sin(a)).toFixed(1)}`;
  const counts = ORDER.map((m) => [m, marks.filter((x) => x === m).length] as const)
    .filter(([, n]) => n)
    .map(([m, n]) => `${n} ${WORD[m]}`)
    .join(", ");
  return (
    <svg
      viewBox="0 0 400 204"
      role="img"
      aria-label={`${taken} of ${size} taken: ${counts}`}
      className="block w-full max-w-[24rem]"
    >
      {rays.map((m, i) => {
        const a = i * step + gap,
          b = (i + 1) * step - gap;
        return (
          <path
            key={i}
            d={`M${at(98, a)}L${at(184, a)}A184 184 0 0 1 ${at(184, b)}L${at(98, b)}A98 98 0 0 0 ${at(98, a)}Z`}
            fill={RAY[m]}
          />
        );
      })}
      <path d="M8 196A192 192 0 0 1 392 196" fill="none" stroke="#d8ae55" strokeWidth="1.5" />
      <path d="M110 196A90 90 0 0 1 290 196" fill="none" stroke="#d8ae55" strokeWidth="1.5" />
      <path d="M0 196H400M0 201H400" stroke="#d8ae55" strokeWidth="1.5" />
      <text
        x="200"
        y="162"
        textAnchor="middle"
        fill="#f7f1e3"
        fontSize="58"
        fontWeight="600"
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        {taken}
      </text>
      <text x="200" y="185" textAnchor="middle" fill="#cfc8b8" fontSize="17">
        of {size} occupied
      </text>
    </svg>
  );
}

/** The ink board over the Front Desk: the day, how fresh it is, and what the chosen view adds. */
export function DeskBanner({
  title,
  status,
  action,
  children,
  art,
}: {
  title: string;
  status: ReactNode;
  action: ReactNode;
  children?: ReactNode;
  art?: ReactNode;
}) {
  return (
    <header className="dark bg-background px-4 pt-5 text-foreground lg:px-6">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="min-w-0 flex-1 basis-[22rem] pb-5">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h1
                className="text-[2rem] leading-[1.1] text-[#f3dda0] sm:text-[2.75rem]"
                aria-label={`Front Desk, ${title}`}
              >
                {title}
              </h1>
              {status}
            </div>
            <div className="shrink-0 pt-1">{action}</div>
          </div>
          {children}
        </div>
        {art ? (
          <div className="mx-auto w-full max-w-[18rem] shrink-0 sm:max-w-[24rem] sm:w-[24rem]">
            {art}
          </div>
        ) : null}
      </div>
    </header>
  );
}
