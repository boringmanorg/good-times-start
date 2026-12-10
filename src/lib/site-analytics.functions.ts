import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { SITE_EVENTS } from "./site-analytics-logic";

/* First-party website analytics. Recording is open (the server checks page and host); reading is super admin only. */

export const recordSiteHit = createServerFn({ method: "POST" })
  .validator((input) => z.object({
    path: z.string().min(1).max(200),
    referrer: z.string().max(500).default(""),
    event: z.enum(SITE_EVENTS),
    meta: z.record(z.string(), z.union([z.string().max(60), z.number()])).optional(),
  }).parse(input))
  .handler(async ({ data }) => {
    const { recordHit } = await import("./site-analytics.server");
    try {
      return { ok: await recordHit(getRequest(), data) };
    } catch {
      return { ok: false };
    }
  });

export const platformSiteReport = createServerFn({ method: "POST" })
  .validator((input) => z.object({ token: z.string().min(20).max(4096), days: z.number().int().min(1).max(90) }).parse(input))
  .handler(async ({ data }) => {
    const { superAdminFromToken } = await import("./platform/logins.server");
    const { readReport } = await import("./site-analytics.server");
    await superAdminFromToken(data.token);
    return readReport(data.days);
  });
