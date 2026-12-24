import { ArrowUpRight } from "lucide-react";
import type { BlogLink } from "@/lib/blog-links";

/** One outside article: its headline, who published it and when, and our one line. Opens in a new tab. */
export function BlogCard({ blog, as: Heading = "h3" }: { blog: BlogLink; as?: "h3" | "h4" }) {
  return (
    <a href={blog.url} target="_blank" rel="noopener" className="group flex h-full flex-col rounded-3xl bg-white p-6 text-[#1F2230] ring-1 ring-[#1F2230]/10 transition-shadow hover:shadow-[0_24px_48px_-28px_rgba(31,34,48,0.5)]">
      <span className="text-xs font-bold text-primary">{blog.kind} · {blog.source} · {blog.date}</span>
      <Heading className="mt-2 font-sans text-lg font-extrabold normal-case leading-snug group-hover:text-primary">{blog.title}</Heading>
      <span className="mt-2 block text-sm text-muted-foreground">{blog.line}</span>
      <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-bold">Read the article<ArrowUpRight className="size-4" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></span>
    </a>
  );
}
