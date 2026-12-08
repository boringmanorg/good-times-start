import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/* One-time password links. Creating one is super admin only (console token); opening and using
   one is public, and proves itself with the link's secret. */

const secret = z.string().regex(/^[A-Za-z0-9_-]{40,64}$/);

export const createPasswordLinkFn = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ token: z.string().min(20).max(4096), restaurantId: z.string().uuid(), userId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { superAdminFromToken } = await import("./platform/logins.server");
    const { createPasswordLink } = await import("./platform/password-link.server");
    return createPasswordLink(await superAdminFromToken(data.token), data.restaurantId, data.userId);
  });

export const passwordLinkInfoFn = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ userId: z.string().uuid(), secret }).parse(input))
  .handler(async ({ data }) => {
    const { passwordLinkInfo } = await import("./platform/password-link.server");
    return passwordLinkInfo(data.userId, data.secret);
  });

export const usePasswordLinkFn = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ userId: z.string().uuid(), secret, password: z.string().min(8).max(72) }).parse(input))
  .handler(async ({ data }) => {
    const { usePasswordLink } = await import("./platform/password-link.server");
    return usePasswordLink(data.userId, data.secret, data.password);
  });
