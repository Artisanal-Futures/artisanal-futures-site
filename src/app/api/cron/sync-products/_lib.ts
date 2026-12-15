/**
 * Request authorization for the weekly product-sync cron. The check lives in
 * `~/server/lib/cron-auth` so every cron route shares it; it is re-exported
 * here so existing imports keep working.
 *
 * The sweep itself lives in `~/server/lib/product-sync` (`runScheduledSync`),
 * because the admin "Sync all shops now" button runs the very same code — a
 * route handler is the wrong home for logic two callers share.
 */
export { authorizeCronRequest } from "~/server/lib/cron-auth";
