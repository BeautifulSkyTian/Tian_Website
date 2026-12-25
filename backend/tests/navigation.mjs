// Invoked by benchmark.py --browser with disposable local identities only.
import assert from "node:assert/strict";
import { checkConfirmations } from "./confirmations.mjs";
import { chromium, expect } from "@playwright/test";

const browser = await chromium.launch({
  channel: process.env.PORTFOLIO_BROWSER || "msedge",
  headless: true,
});
try {
  const site = "http://127.0.0.1:34191";
  const page = await browser.newPage({ baseURL: site });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const start = Date.now();
  for (;;) {
    try {
      await page.goto("/admin/login");
      break;
    } catch (e) {
      if (Date.now() - start > 30000) throw e;
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  const loader = page.locator(".cms-loader");
  const phases = async () => page.evaluate(() => window.phases);
  await page.evaluate(() => {
    window.phases = [];

    new MutationObserver(() =>
      window.phases.push(document.querySelector(".cms-loader")?.dataset.phase),
    ).observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-phase"],
    });
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const link = (name) => page.getByRole("link", { name, exact: true });
  const pending = async () =>
    expect(loader).toHaveAttribute("data-phase", "pending", { timeout: 10000 });
  const settled = async () => expect(loader).toBeHidden({ timeout: 15000 });
  async function signIn(password) {
    await page.getByLabel("Email").fill("admin@example.invalid");
    await page.getByLabel("Password").fill(password);
    await button("Sign in").click();
    await pending();
    await settled();
  }
  await signIn("invalid");
  await expect(page.locator("main [role=alert]")).toContainText(
    "sign-in details",
  );
  assert(!(await phases()).includes("complete"));
  await signIn("fixture-only");
  await expect(
    page.getByRole("heading", { name: "Portfolio dashboard" }),
  ).toBeVisible();
  assert((await phases()).includes("complete"));
  await link("Projects").click();
  await pending();
  await settled();
  await link("Edit & preview").click();
  await pending();
  await expect(loader.locator(".right")).toBeVisible();
  const bounds = await loader.evaluate((el) => {
    const rect = (name) => el.querySelector(name).getBoundingClientRect();
    return {
      offset: rect(".right").right - rect(".cms-fill").right,
      ratio: rect(".cms-fill").width / rect(".track").width,
    };
  });
  assert(Math.abs(bounds.offset) < 1 && bounds.ratio <= 0.91);
  await settled();
  await page.getByLabel("Title", { exact: true }).fill("Changed");
  const decision = page.getByRole("dialog", { name: "Unsaved changes" });
  const keep = button("Keep editing");
  const discard = button("Discard changes");
  await link("Edit Markdown →").click();
  await expect(keep).toBeFocused();
  await expect(decision).toHaveAccessibleDescription(/last saved draft/);
  await page.keyboard.press("Escape");
  await expect(link("Edit Markdown →")).toBeFocused();
  await button("Sign out").click();
  await keep.click();
  await link("View website ↗").click();
  await keep.click();
  await link("Monitoring").click();
  await keep.click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
    "Changed",
  );
  await expect(loader).toBeHidden();
  await page.evaluate(() => history.back());
  await expect(keep).toBeFocused();
  await page.evaluate(() => history.back());
  await keep.click();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
    "Changed",
  );
  // Simulate a browser with history indices but no resumable traversal.
  await expect(decision).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(window.navigation, "traverseTo", {
      value: undefined,
      configurable: true,
    });
    window.fallbackCalls = 0;
    window.realConfirm = window.confirm;
    window.confirm = () => {
      window.fallbackCalls++;
      return false;
    };
  });
  await page.evaluate(() => history.back());
  await expect
    .poll(() =>
      page.evaluate(() => [
        window.fallbackCalls,
        location.pathname,
        !!document.querySelector("dialog[open]"),
      ]),
    )
    .toEqual([1, expect.stringMatching(/\/edit$/), false]);
  await expect(page).toHaveURL(/\/edit$/);
  await page.evaluate(() => {
    delete window.navigation.traverseTo;
    window.confirm = window.realConfirm;
  });
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
    "Changed",
  );
  await page.evaluate(() => history.back());
  await discard.click();
  await expect(page).toHaveURL(/\/admin\/projects$/);
  await settled();
  await page.evaluate(() => history.forward());
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Sample");
  await settled();
  await page.getByLabel("Title", { exact: true }).fill("Changed");
  const warning = page.waitForEvent("dialog", { timeout: 4000 });
  await page.evaluate(() => {
    setTimeout(() => location.reload(), 0);
  });
  const unload = await warning;
  assert.equal(unload.type(), "beforeunload");
  await unload.dismiss();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await link("Edit Markdown →").click();
  await expect(decision).toHaveCSS("animation-name", "none");
  await discard.click();
  await pending();
  await expect(loader.locator(".idle")).toBeVisible();
  await expect(loader.locator(".right")).toBeHidden();
  await settled();
  await page
    .locator(".source")
    .fill("![invalid](https://invalid.example/image)");
  await button("Save draft").click();
  await expect(button("Saving…")).toBeVisible();
  await link("Projects").click();
  await expect(decision).toHaveCount(0);
  await expect(page.getByText(/Your changes are still here/)).toBeVisible();
  await link("Projects").click();
  await keep.click();
  await expect(page.locator(".source")).toHaveValue(/invalid/);
  await page.locator(".source").fill("# Edited heading");
  await expect(
    page.getByRole("heading", { name: "Edited heading" }),
  ).toBeVisible();
  await page.evaluate(() => {
    window.phases = [];
  });
  await button("Save draft").click();
  await expect(button("Saving…")).toBeVisible();
  await expect(page.getByText(/Draft saved/)).toBeVisible({ timeout: 10000 });
  assert(!(await phases()).includes("pending"));
  await page.evaluate(() => {
    window.phases = [];
  });
  await link("Dashboard").click();
  await pending();
  await page.waitForURL("**/admin", { waitUntil: "commit" });
  assert.equal(await loader.getAttribute("data-phase"), "pending");
  await page.evaluate(() => history.back());
  await settled();
  await expect(page.locator(".source")).toBeVisible();
  console.log("Back during pending navigation", await phases());
  assert(!(await phases()).includes("complete"));
  await page.goto("/admin/projects/00000000-0000-4000-a000-000000000000/edit");
  await expect(page.locator("main [role=alert]")).toContainText(
    "could not complete",
  );
  await settled();
  const visits = [];
  const accepted = [];
  page.on("response", (r) => {
    if (r.url() === site + "/api/analytics") accepted.push(r.status());
  });
  page.on("request", (request) => {
    if (request.url() === site + "/api/analytics")
      visits.push(request.postDataJSON());
  });
  await page.goto("/");
  await expect.poll(() => visits.length).toBe(1);
  await page.evaluate(() => {
    location.hash = "projects";
    document.dispatchEvent(new Event("visibilitychange"));
    const resume = document.querySelector('a[href$=".pdf"]');
    resume.addEventListener("click", (e) => e.preventDefault(), { once: true });
    resume.click();
  });
  await expect.poll(() => visits.length).toBe(2);
  assert.deepEqual(
    visits.map((v) => v.type),
    ["view", "resume"],
  );
  await expect.poll(() => accepted).toEqual([204, 204]);
  await page.goto("/projects/fixture?private=omitted");
  await expect.poll(() => accepted).toEqual([204, 204, 204]);
  assert.equal(visits[2].page, "/projects/fixture");
  await page.goto("/projects/hidden");
  await expect(page.locator(".analytics-notice")).toHaveCount(0);
  await page.goto("/admin/experiences/new");
  await page.getByLabel("Organization", { exact: true }).fill("Local only");
  await link("Monitoring").click();
  await discard.click();
  await settled();
  await expect(page.locator(".report-stats")).toBeVisible();
  if (
    await page.locator(".report-stats").getByText("0", { exact: true }).count()
  ) {
    await button("Refresh").click();
    await page.waitForLoadState("networkidle");
  }
  await expect(page.locator(".report-stats")).toContainText("Observed views2");
  await expect(page.locator(".report-stats")).toContainText("Project views1");
  await expect(page.locator(".report-stats")).toContainText("Résumé clicks1");
  await expect(page.locator(".report-status")).toContainText("healthy");
  await expect(page.locator(".view-chart li")).toHaveCount(7);
  if (process.env.PORTFOLIO_SCREENSHOTS) {
    await page.screenshot({
      path: ".next/monitoring-mobile.png",
      fullPage: true,
    });
    await page.setViewportSize({ width: 1320, height: 900 });
    await page.screenshot({ path: ".next/monitoring.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await link("30 days").click();
  await expect(page.locator(".view-chart li")).toHaveCount(30);
  await button("Refresh").click();
  await expect(page.locator(".view-chart li")).toHaveCount(30);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  assert.equal(visits.length, 3);
  console.log(
    "PASS: monitoring guard, public analytics, writer, SSR chart, refresh and mobile layout",
  );
  await checkConfirmations(page);
  await page.goto("/admin/experiences/new");
  await page.getByLabel("Organization", { exact: true }).fill("Local");
  let submissions = 0;
  page.on("request", (r) => {
    if (r.headers()["next-action"]) submissions++;
  });
  await button("Sign out").click();
  await discard.evaluate((element) => {
    element.click();
    element.click();
  });
  await expect(button("Sign in")).toBeVisible({ timeout: 12000 });
  assert.equal(submissions, 1);
  await page.goto("/admin/monitoring");
  await expect(page).toHaveURL(site + "/admin/login");
  assert.deepEqual(errors, []);
  console.log(
    "PASS: login failure/success, navigation, loading, reduced motion, unsaved changes, save, interruption, errors, logout",
  );
} finally {
  await browser.close();
}
