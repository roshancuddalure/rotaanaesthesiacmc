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
      if (url.pathname.endsWith("/leave"))
        return route.fulfill({ json: { rows: [
          { id: "l1", type: "casual_leave", status: "approved", starts_on: "2026-03-02", ends_on: "2026-03-04" },
          { id: "l2", type: "earned_leave", status: "imported_pending_review", starts_on: "2026-12-20", ends_on: "2026-12-22" },
          { id: "l3", type: "casual_leave", status: "cancelled", starts_on: "2026-01-10", ends_on: "2026-01-10" },
        ] } });
      if (url.pathname.endsWith("/activity"))
        return route.fulfill({ json: { rows: [
          { action: "member_update", operator: "admin", created_at: "2026-11-30T09:15:00Z", details: { before: { call_level: "3RD_CALL" }, after: { call_level: "2ND_CALL" } } },
          { action: "member_create", operator: "hod", created_at: "2026-05-01T08:00:00Z", details: {} },
        ] } });
      if (url.pathname.endsWith("/duties")) {
        const today = new Date().toLocaleDateString("en-CA");
        return route.fulfill({ json: { rows: [{ id: "x1", date: today, duty: "1st call" }, { id: "x2", date: "2020-01-05", duty: "2nd call" }], months: [] } });
      }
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
    const d = page.locator("dialog[open]");
    assert.equal(await d.locator(".mw-header [data-member-position-count]").innerText(), "1 of 2");
    assert.ok(await d.locator(".mw-header [data-prev]").isDisabled());
    assert.ok(await d.locator(".mw-header [data-next]").isEnabled());
    assert.equal(await d.locator("[data-member-designation] strong").innerText(), "Postgraduate Trainee");
    for (const tab of ["Details", "Roles & eligibility", "Duty history", "Leave", "Activity"]) {
      await page.getByRole("tab", { name: tab, exact: true }).click();
      await page.waitForTimeout(250);
      if (tab === "Duty history") {
        assert.equal(await d.locator("[data-duty-range]").count(), 5);
        await d.locator('[data-duty-range="30"]').click();
        assert.equal(await d.locator('[data-duty-range="30"]').getAttribute("aria-pressed"), "true");
        assert.equal(await d.locator(".mw-history").count(), 1);
        await d.locator('[data-duty-range="all"]').click();
        assert.equal(await d.locator(".mw-history").count(), 2);
        assert.notEqual(await d.locator('[data-duty-range="all"]').evaluate(e => getComputedStyle(e).backgroundImage), "none");
      }
      if (tab === "Leave") assert.equal((await d.locator("[data-member-leave-summary] strong").allInnerTexts()).join(","), "3,1,1,1");
      if (tab === "Activity") assert.match(await d.locator("[data-member-activity-summary]").innerText(), /Changes recorded\s*2[\s\S]*30 Nov 2026[\s\S]*2 people/i);
      if (width !== 390 || tab === "Details") await page.screenshot({ path: join(out, `profile-${tab.split(" ")[0].toLowerCase()}-${width}.png`) });
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
}
