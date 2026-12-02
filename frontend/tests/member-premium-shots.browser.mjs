// Visual check for the Department Members premium UI (profile dialog), mocked API.
// Run against Vite: MEMBER_TEST_URL=http://127.0.0.1:5178 node tests/member-premium-shots.browser.mjs <outdir>
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright";

const base = process.env.MEMBER_TEST_URL || "http://127.0.0.1:5178";
const out = process.argv[2] || ".";
const member = {
  id: "11111111-1111-1111-1111-111111111111", canonical_name: "Dr Abel Stephen", active_status: "active",
  call_level: "2ND_CALL", effective_call_level: "2ND_CALL", archived_at: null, revision: "r1",
  aliases: [{ id: "a1", alias: "Abel S", source: "import" }],
  designations: [{ id: "d1", designation: "POSTGRADUATE TRAINEE", effective_from: "2024-05-01", effective_to: null, notes: "" }],
  call_level_changes: [],
};
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const [width, height] of [[1536, 682], [1920, 1080], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/__member-test", (route) => route.fulfill({
      contentType: "text/html",
      body: `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/premium-theme.css"><link rel="stylesheet" href="/src/interface-upgrade.css"><link rel="stylesheet" href="/src/members-premium.css"></head><body><button id="opener">Open member</button></body></html>`,
    }));
    await page.route("**/api/v1/admin/member-workspace/**", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith(member.id))
        return route.fulfill({ json: { member, impact: { future_duties: 3, current_or_future_postings: 1, eligibility_memberships: 2 } } });
      return route.fulfill({ json: { rows: [] } });
    });
    await page.goto(`${base}/__member-test`);
    await page.evaluate(async (id) => {
      const m = await import("/src/member-workspace.ts");
      await m.openMemberWorkspace(id, true, () => {}, [id, "22222222-2222-2222-2222-222222222222"]);
    }, member.id);
    await page.waitForSelector("dialog[open] .mw-rail [role=tab]");
    await page.waitForTimeout(400);
    const dims = await page.evaluate(() => {
      const d = document.querySelector("dialog[open]");
      const h = (s) => Math.round(d.querySelector(s)?.getBoundingClientRect().height ?? 0);
      const rail = d.querySelector(".mw-rail");
      return { dialog: Math.round(d.getBoundingClientRect().height), header: h(".mw-header"), panel: h("#mw-panel"), footer: h(".mw-footer"),
        railScrolls: rail.scrollHeight > rail.clientHeight + 1 && getComputedStyle(rail).flexDirection === "column",
        wrapped: [...d.querySelectorAll(".mw-rail [role=tab]")].filter((t) => t.getBoundingClientRect().height > 46).length };
    });
    results.push({ width, height, ...dims });
    await page.screenshot({ path: join(out, `profile-overview-${width}.png`) });
    for (const tab of ["Details", "Roles & eligibility", "Duty history"]) {
      await page.getByRole("tab", { name: tab, exact: true }).click();
      await page.waitForTimeout(250);
      if (width !== 390 || tab === "Details") await page.screenshot({ path: join(out, `profile-${tab.split(" ")[0].toLowerCase()}-${width}.png`) });
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
}
