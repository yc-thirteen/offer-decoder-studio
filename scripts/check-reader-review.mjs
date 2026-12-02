// Actual browser + HTTP-client regression with fictional responses; no live AI calls.
import { chromium, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./lib/serve.mjs";

const port = await new Promise((resolve, reject) => {
  const server = createServer();
  server.on("error", reject);
  server.listen(0, "127.0.0.1", () => {
    const value = server.address().port;
    server.close(() => resolve(value));
  });
});
const child = spawn(
  process.execPath,
  [
    path.join(ROOT, "node_modules/vite/bin/vite.js"),
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
    "--strictPort",
  ],
  {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      VITE_SUPABASE_URL: "https://reader-review.example.invalid",
      VITE_SUPABASE_PUBLISHABLE_KEY: "fictional-public-key",
      VITE_SUPABASE_ANON_KEY: "",
    },
  },
);
let output = "";
for (const stream of [child.stdout, child.stderr])
  stream.on("data", (chunk) => {
    output = (output + chunk.toString()).slice(-20000);
  });
let browser;
const results = [];
const folder = path.join(ROOT, "harness/shots/reader-reliability");
mkdirSync(folder, { recursive: true });
try {
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 30_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`Preview exited: ${output}`);
    try {
      await fetch(base);
      break;
    } catch {
      if (Date.now() > deadline) throw new Error(`Preview did not start: ${output}`);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  browser = await chromium.launch({ headless: true });
  for (const width of [375, 768, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base, { waitUntil: "networkidle" });
    // Use the shipped fictional inventory, not a private-source or invented calculator response.
    const response = await page.evaluate(async () => {
      const { completeExampleReview } = await import("/src/data/completeReviewExample.ts");
      const { fieldsFromReview } = await import("/supabase/functions/_shared/reviewProjection.ts");
      const review = completeExampleReview();
      review.medicalPlanIdentity = {
        names: [
          ...new Set(review.terms.filter((t) => t.category === "medical").map((t) => t.benefit)),
        ],
        confirmed: false,
      };
      return { fields: fieldsFromReview(review), review };
    });
    let calls = 0;
    await page.route("https://reader-review.example.invalid/**", async (route) => {
      if (route.request().method() === "OPTIONS") {
        await route.fulfill({
          status: 200,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "content-type, apikey, authorization",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
          },
        });
        return;
      }
      const request = JSON.parse(route.request().postDataJSON().text);
      if (!request.allowPlanIdentityReview)
        throw new Error("The frontend did not negotiate inventory confirmation.");
      calls++;
      await route.fulfill({
        status: calls === 1 ? 504 : 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Expose-Headers": "X-Offer-Reader-Request",
          "X-Offer-Reader-Request": "37c79fe2-68e4-421a-ac8f-6b4b68ea87d4",
        },
        body: JSON.stringify(
          calls === 1
            ? { error: "Reading the benefits guide took too long. Your documents remain loaded." }
            : response,
        ),
      });
    });
    await page.getByRole("button", { name: "Upload documents", exact: true }).first().click();
    await page.getByRole("button", { name: "Try complete benefits example" }).click();
    const offerText = await page
      .getByLabel("Offer letter text (paste or drop a file)", { exact: true })
      .inputValue();
    const guideText = await page
      .getByLabel("Benefits guide — optional text (paste or drop a file)", { exact: true })
      .inputValue();
    await page.getByRole("button", { name: "Fill from documents", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText(
      "Reference: 37c79fe2-68e4-421a-ac8f-6b4b68ea87d4",
    );
    await expect(
      page.getByLabel("Offer letter text (paste or drop a file)", { exact: true }),
    ).toHaveValue(offerText);
    await expect(
      page.getByLabel("Benefits guide — optional text (paste or drop a file)", { exact: true }),
    ).toHaveValue(guideText);
    await page.getByRole("button", { name: "Fill from documents", exact: true }).click();
    await page.getByRole("heading", { name: "Check extracted terms" }).waitFor();
    await expect(
      page.getByText("Check medical plan names before calculating", { exact: true }),
    ).toBeVisible();
    await page
      .getByTestId("extraction-review")
      .screenshot({ path: path.join(folder, `inventory-${width}.png`) });
    const stub = page.locator('[data-slot="0"]');
    await stub.getByLabel("Your premium per year").nth(1).fill("2860");
    await stub.getByLabel("Range units", { exact: true }).selectOption("percent");
    await stub
      .getByLabel("Plan you get if you elect nothing", { exact: true })
      .selectOption({ label: "Summit HDHP with HSA" });
    const general = stub.getByLabel(/^I have checked the extracted/);
    const inventory = stub.getByLabel(/^I have matched the source medical plan names/);
    await general.check();
    await stub.getByRole("button", { name: "Confirm terms and calculate" }).click();
    await expect(inventory).toHaveAttribute("aria-invalid", "true");
    console.log(
      `Reader review @ ${width}px: error reference, retained documents, retry and inventory gate passed.`,
    );
    const axe = await new AxeBuilder({ page })
      .include('[data-slot="0"]')
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const violations = axe.violations.filter((v) => ["serious", "critical"].includes(v.impact));
    if (violations.length)
      throw new Error(`Accessibility: ${violations.map((v) => v.id).join(", ")}`);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    if (overflow) throw new Error(`Horizontal overflow at ${width}px`);
    await inventory.check();
    await expect(general).not.toBeChecked();
    await general.check();
    await stub.getByRole("button", { name: "Confirm terms and calculate" }).click();
    await stub.getByRole("button", { name: "Edit offer", exact: true }).waitFor();
    await expect(stub.getByText("Net pay", { exact: true })).toBeVisible();
    await stub.getByRole("button", { name: "Edit offer", exact: true }).click();
    await expect(inventory).toBeChecked();
    await stub.getByRole("button", { name: "Add health plan", exact: true }).click();
    await expect(inventory).not.toBeChecked();
    await stub.getByRole("button", { name: "Remove Plan 3", exact: true }).click();
    await inventory.check();
    await stub.getByLabel("Yearly salary", { exact: true }).fill("109000");
    await expect(inventory).not.toBeChecked();
    if (calls !== 2 || errors.length)
      throw new Error(
        `Unexpected requests or browser errors at ${width}px: ${JSON.stringify({ calls, errors })}`,
      );
    results.push({
      width,
      httpErrorReference: true,
      documentsRetained: true,
      retrySucceeded: true,
      confirmationEnforced: true,
      editsResetConfirmation: true,
      seriousOrCritical: 0,
      horizontalOverflow: false,
      liveAiCalls: 0,
    });
    console.log(
      `Reader review @ ${width}px: timeout, retry, confirmation and edit checks passed; axe 0, overflow 0.`,
    );
    await context.close();
  }
  writeFileSync(path.join(folder, "report.json"), JSON.stringify(results, null, 2));
} finally {
  await browser?.close();
  child.kill("SIGTERM");
  const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
  await new Promise((resolve) =>
    child.exitCode === null ? child.once("exit", resolve) : resolve(),
  );
  clearTimeout(timer);
}
