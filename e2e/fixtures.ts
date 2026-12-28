import { test as playwright } from "@playwright/test";
export { expect, type Page } from "@playwright/test";

// Every UI spec supplies local public rows. Keep the SDK's earlier anonymous
// session requests local too so an offline run actually reaches those rows.
export const test = playwright.extend({
  page: async ({ page }, use) => {
    // Later, more specific routes override these defaults. No fall-through
    // to a live Data API, market service, private account, or model provider.
    await page.route("https://*.neon.tech/**", r => r.fulfill({ json: [] }));
    await page.route("**/api/**", r => r.fulfill({ status: 503, json: {} }));
    await page.route("https://*.neon.tech/**/auth/**", (r) =>
      new URL(r.request().url()).pathname.endsWith("/token/anonymous")
        ? r.fulfill({ json: { token: "offline-test-only", expires_at: 2_000_000_000 } })
        : r.fulfill({ contentType: "application/json", body: "null" }),
    );
    await page.route("**/api/session-strength?*", (r) => r.fulfill({ status: 503 }));
    await use(page);
  },
});
