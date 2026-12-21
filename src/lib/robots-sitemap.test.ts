import { describe, expect, it } from "vitest";
import { websiteRobots } from "@/routes/robots[.]txt";

// Google left the sitemap at "Couldn't fetch" (22 Dec 2026): robots.txt ended with
// "Disallow: /" and never allowed /sitemap.xml, so Googlebot could not read it.
describe("robots.txt lets crawlers read the sitemap", () => {
  const body = websiteRobots("https://www.posbyxtsy.club");
  const googlebot = (body.split("User-agent: Googlebot\n")[1] ?? "").split("\n\n")[0];

  it("allows /sitemap.xml and /robots.txt for every agent block", () => {
    expect(googlebot).toContain("Allow: /sitemap.xml$");
    expect(googlebot).toContain("Allow: /robots.txt$");
    const blocks = body.split("User-agent: ").length - 1;
    expect(body.split("Allow: /sitemap.xml$").length - 1).toBe(blocks);
  });

  it("still names the sitemap on www", () => {
    expect(body).toContain("Sitemap: https://www.posbyxtsy.club/sitemap.xml");
  });
});
