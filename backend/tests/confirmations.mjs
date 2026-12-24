// Called only by the isolated browser fixture. Observe requests without reading credentials.
import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function checkConfirmations(page) {
  let writes = 0;
  const countWrites = (request) => {
    if (request.method() === "POST" && request.headers()["next-action"])
      writes++;
  };
  page.on("request", countWrites);
  const dialog = page.getByRole("dialog");
  const action = (name, root = page) =>
    root.getByRole("button", { name, exact: true });
  const cancel = action("Cancel", dialog);
  const projects = "/admin/projects";
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(projects);

  const publish = action("Publish saved draft");
  await publish.click();
  await expect(dialog).toHaveAccessibleName("Publish saved draft?");
  await expect(dialog).toHaveAccessibleDescription(/Sample.*Unsaved edits/);
  await expect(dialog).toContainText("public detail page is off");
  await expect(cancel).toBeFocused();
  assert(await dialog.evaluate((node) => node.matches(":modal")));
  await page.keyboard.press("Tab");
  await expect(action("Publish project", dialog)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(publish).toBeFocused();
  await publish.click();
  await cancel.click();
  await expect(publish).toBeFocused();
  assert.equal(writes, 0);

  await publish.click();
  await action("Publish project", dialog).evaluate((button) => {
    button.click();
    button.click();
  });
  await expect(dialog).toHaveCount(0);
  await expect(publish).toBeDisabled();
  await expect(page.getByText("Publishing…", { exact: true })).toBeVisible();
  await expect(page.getByRole("article").getByRole("status")).toHaveText(
    "Published",
  );
  await expect(action("Unpublish")).toBeVisible();
  assert.equal(writes, 1);

  await expect(publish).toHaveCount(0);
  await page.getByRole("link", { name: "Edit & preview" }).click();
  await page.getByLabel("Enable detail page").check();
  await action("Save draft").click();
  await expect(page.getByText(/Draft saved/)).toBeVisible({ timeout: 10000 });
  await page.goto(projects);
  assert.equal(writes, 2);
  await publish.click();
  await expect(dialog).toHaveAccessibleName("Publish changes?");
  await expect(dialog).toContainText("replace the current public version");
  await expect(dialog).toContainText("detail page will be enabled");
  await expect(action("Publish changes", dialog)).toBeVisible();
  await cancel.click();

  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/experiences");
  await action("Publish saved draft").click();
  await expect(dialog).toContainText("Sample studio · Designer");
  await expect(action("Publish experience", dialog)).toBeVisible();
  await expect(dialog).toHaveCSS("animation-name", "none");
  assert(
    await dialog.evaluate(
      (node) =>
        node.scrollWidth === node.clientWidth &&
        node.getBoundingClientRect().bottom <= innerHeight,
    ),
  );
  await page.keyboard.press("Escape");

  assert.equal(writes, 2);
  await page.goto("/admin/media");
  await action("Archive").click();
  await expect(dialog).toContainText("keeps it in Storage");
  await action("Archive image", dialog).click();
  await expect(page.getByText(/still referenced/)).toBeVisible();
  assert.equal(writes, 3);

  await page.goto(projects);
  await action("Archive").click();
  await expect(dialog).toContainText(
    "remove the entry from the public website",
  );
  await action("Archive project", dialog).click();
  await expect(page.getByText("No items here yet.")).toBeVisible();
  await expect(page.getByText("Archived “Sample”.")).toBeVisible();
  assert.equal(writes, 4);

  await page.goto("/admin/archive");
  const entry = page.getByRole("article").filter({ hasText: "Sample" });
  const remove = action("Delete permanently", entry);
  await remove.click();
  await expect(dialog).toHaveAttribute("data-severity", "destructive");
  await expect(dialog).toContainText("draft and any published version");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  const media = page.getByRole("article").filter({ hasText: "KiB" });
  await action("Delete permanently", media).click();
  await expect(dialog).toContainText(
    "permanently remove the image from Storage",
  );
  await expect(dialog).toContainText("can’t undo");
  await cancel.click();
  assert.equal(writes, 4);

  await remove.click();
  await action("Delete project", dialog).click();
  await expect(entry).toHaveCount(0);
  await expect(page.getByText("Deleted “Sample”.")).toBeVisible();
  assert.equal(writes, 5);
  page.off("request", countWrites);
  console.log(
    "PASS: publish, archive, delete, focus, cancellation, duplicate clicks, errors and reduced motion",
  );
}
