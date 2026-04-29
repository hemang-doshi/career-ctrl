import { expect, test } from "@playwright/test";

const workspaceGate = /Sign in to your CareerCtrl workspace/i;

test("does not render seeded dashboard when workspace setup or auth is missing", async ({ page }) => {
  await page.goto("/app");

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(workspaceGate)).toBeVisible();
  await expect(page.getByText("Tracker, capture, and resume fit")).toHaveCount(0);
  await expect(page.getByText("Fast capture")).toHaveCount(0);
  await expect(page.getByText("Local demo mode")).toHaveCount(0);
});

test("keeps legacy capture-first workspace routes quarantined", async ({ page }) => {
  await page.goto("/app/inbox");

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(workspaceGate)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Capture inbox" })).toHaveCount(0);
});

test("login copy is production auth copy", async ({ page }) => {
  await page.goto("/login");

  await expect(page.getByText("Sign in to your CareerCtrl workspace.")).toBeVisible();
  await expect(page.getByText("local demo", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send sign-in link" })).toBeVisible();
});

test("login exposes a one-time code path", async ({ page }) => {
  await page.goto("/login");

  await page.getByRole("textbox", { name: "Email" }).fill("user@example.com");

  await expect(page.getByRole("textbox", { name: "One-time code" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Verify code" })).toBeDisabled();

  await page.getByRole("textbox", { name: "One-time code" }).fill("123456");

  await expect(page.getByRole("button", { name: "Verify code" })).toBeEnabled();
});
