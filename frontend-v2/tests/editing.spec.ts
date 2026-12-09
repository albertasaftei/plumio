import { test, expect, organization, token, documentPaths } from "./fixtures";

test("login, document tree, plain editing and autosave preserve API data", async ({ page, backend }) => {
  await page.goto("/");
  await page.getByPlaceholder("Enter username").fill("migration");
  await page.getByPlaceholder("Enter password", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Login", exact: true }).click();
  await expect(page).toHaveURL(/\/homepage$/);
  await page.getByText("Migration", { exact: true }).first().click();
  await expect(page.locator(".ProseMirror")).toBeVisible();
  await page.getByRole("button", { name: "Plain", exact: true }).click();
  const editor = page.locator("textarea");
  await expect(editor).toHaveValue(/Original content/);
  await editor.fill("# Plain edit\n\nSaved from Solid\n");
  await expect.poll(() => backend.saves.at(-1)).toMatchObject({ path: documentPaths[0], content: "# Plain edit\n\nSaved from Solid\n" });
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
});

test.describe("authenticated editor", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(({ token, organization }) => {
      localStorage.setItem("plumio_token", token);
      localStorage.setItem("plumio_current_org", JSON.stringify(organization));
    }, { token, organization });
  });

  test("Milkdown editing, unmount and remount retain saved content", async ({ page, backend }, testInfo) => {
    await page.goto("/file/Migration.md");
    const editor = page.locator(".ProseMirror");
    await expect(editor).toBeVisible();
    await expect(page.getByRole("button", { name: "Document settings", exact: true })).toHaveCount(1);
    await editor.fill("Milkdown migration content");
    await expect.poll(() => backend.saves.at(-1)?.content).toContain("Milkdown migration content");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Plain", exact: true }).click();
    await expect(editor).toHaveCount(0);
    await page.getByRole("button", { name: "Live", exact: true }).click();
    await expect(editor).toHaveCount(1);
    await expect(editor).toContainText("Milkdown migration content");
    await page.screenshot({ path: testInfo.outputPath("editor-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: testInfo.outputPath("editor-mobile.png") });
  });

  test("failed saves remain unsaved and cancelled navigation preserves edits", async ({ page, backend }) => {
    backend.failSave = true;
    await page.goto("/file/Migration.md");
    await expect(page.locator(".ProseMirror")).toBeVisible();
    await page.getByRole("button", { name: "Plain", exact: true }).click();
    await page.locator("textarea").fill("Do not lose this edit");
    await expect.poll(() => backend.saves.length).toBe(1);
    await expect(page.getByText("Unsaved", { exact: false })).toBeVisible();
    page.once("dialog", dialog => dialog.dismiss());
    await page.getByRole("button", { name: "Homepage", exact: true }).first().click();
    await expect(page).toHaveURL(/\/file\/Migration.md$/);
    await expect(page.locator("textarea")).toHaveValue("Do not lose this edit");
    backend.failSave = false;
    await page.locator("textarea").fill("Retried edit");
    await expect.poll(() => backend.contents.get(documentPaths[0])).toBe("Retried edit");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  });

  test("encoded filenames round-trip without double decoding", async ({ page, backend }) => {
    for (const path of documentPaths.slice(1)) {
      const encoded = path.split("/").map(encodeURIComponent).join("/");
      await page.goto(`/file${encoded}`);
      await expect(page.locator(".ProseMirror")).toBeVisible();
      await page.getByRole("button", { name: "Plain", exact: true }).click();
      await page.locator("textarea").fill(`Edited ${path}`);
      await expect.poll(() => backend.contents.get(path)).toBe(`Edited ${path}`);
    }
    expect(backend.requestedPaths).toEqual(expect.arrayContaining(documentPaths.slice(1)));
  });

  test("client navigation updates a mounted catch-all document route", async ({ page, backend }) => {
    await page.goto("/file/Migration.md");
    await expect(page.locator(".ProseMirror")).toBeVisible();
    await page.getByRole("button", { name: "Folder", exact: true }).click();
    await page.getByRole("button", { name: "literal%20name", exact: true }).click();
    await expect(page.locator(".ProseMirror")).toContainText("literal%20name.md");
    await page.getByRole("button", { name: "Plain", exact: true }).click();
    await page.locator("textarea").fill("Saved after client navigation");
    await expect.poll(() => backend.contents.get(documentPaths[2])).toBe("Saved after client navigation");
    expect(backend.contents.get(documentPaths[0])).toContain("Original content");
  });

  test("desktop preload backend URL takes precedence over the page origin", async ({ page }) => {
    const bridgeURL = "http://127.0.0.1:4299";
    await page.addInitScript(backendUrl => {
      Object.defineProperty(window, "__plumio__", { value: { backendUrl } });
    }, bridgeURL);
    const request = page.waitForRequest(request =>
      new URL(request.url()).pathname === "/api/documents/content",
    );
    await page.goto("/file/Migration.md");
    expect(new URL((await request).url()).origin).toBe(bridgeURL);
    await expect(page.locator(".ProseMirror")).toBeVisible();
  });

  test("a failed favorite mutation rolls back the optimistic document state", async ({ page, backend }) => {
    backend.failFavorite = true;
    backend.favoriteDelay = 1000;
    await page.goto("/file/Migration.md");
    await expect(page.locator(".ProseMirror")).toBeVisible();
    const menu = page.getByRole("button", { name: "Document settings", exact: true });
    await menu.click();
    await page.getByRole("dialog").getByRole("button", { name: "Favorite", exact: true }).click();
    await expect.poll(() => backend.favoriteRequests).toBe(1);
    await menu.click();
    await expect(page.getByRole("dialog").getByRole("button", { name: "Unfavorite", exact: true })).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("button", { name: "Favorite", exact: true })).toBeVisible();
  });

  test("Kobalte document popover supports escape and focus return", async ({ page }) => {
    await page.goto("/file/Migration.md");
    await expect(page.locator(".ProseMirror")).toBeVisible();
    await page.locator(".ProseMirror").focus();
    const trigger = page.getByRole("button", { name: "Document settings", exact: true });
    await trigger.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Favorite", exact: true }).focus();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
});
