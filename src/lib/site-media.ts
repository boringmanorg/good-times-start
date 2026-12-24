// Website media bundled by Vite: each file gets a content-hashed /assets/ URL, which the
// hosting edge caches long-term on its own (a changed recording gets a new URL).
const videos = import.meta.glob("../assets/media/videos/*.{mp4,jpg}", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const posters = import.meta.glob("../assets/media/videos/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const site = import.meta.glob("../assets/media/site/*.jpg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

const pick = (map: Record<string, string>, dir: string, file: string) => map[`../assets/media/${dir}/${file}`] ?? "";
export const demoVideoUrl = (id: string) => pick(videos, "videos", `${id}.mp4`);
export const demoPosterUrl = (id: string) => pick(videos, "videos", `${id}.jpg`);
/** The still shown on the page: WebP, about a third of the JPEG (the JPEG stays for structured data). */
export const demoStillUrl = (id: string, small = false) => pick(posters, "videos", `${id}${small ? "-sm" : ""}.webp`);
export const siteImageUrl = (name: string) => pick(site, "site", name);
