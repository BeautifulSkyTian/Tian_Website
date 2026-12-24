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
  page.once("dialog", (dialog) => dialog.dismiss());
  await link("Edit Markdown →").click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
    "Changed",
  );
  await expect(loader).toBeHidden();
  const warning = page.waitForEvent("dialog", { timeout: 4000 });
  await page.evaluate(() => history.back());
  await (await warning).dismiss();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
    "Changed",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  page.once("dialog", (dialog) => dialog.accept());
  await link("Edit Markdown →").click();
  await pending();
  await expect(loader.locator(".idle")).toBeVisible();
  await expect(loader.locator(".right")).toBeHidden();
  await settled();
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
  await checkConfirmations(page);
  await button("Sign out").click();
  await expect(button("Sign in")).toBeVisible({ timeout: 12000 });
  await page.goto("/admin");
  await expect(page).toHaveURL(site + "/admin/login");
  assert.deepEqual(errors, []);
  console.log(
    "PASS: login failure/success, navigation, loading, reduced motion, unsaved changes, save, interruption, errors, logout",
  );
} finally {
  await browser.close();
}
