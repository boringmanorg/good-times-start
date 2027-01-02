import { Download } from "lucide-react";

/** The download buttons on a free format's page. Plain links to files in public/downloads, so they work without scripts. */
export function FormatDownloads({ files }: { files: [href: string, label: string][] }) {
  return (
    <p className="not-prose flex flex-wrap gap-2">
      {files.map(([href, label]) => (
        <a key={href} href={href} download className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#A12444] bg-white px-4 py-2 font-semibold !no-underline"><Download className="size-4" />{label}</a>
      ))}
    </p>
  );
}
