// Shared page steps for scripts/shots.mjs and scripts/a11y.mjs.
// Controls are found by their accessible names from harness/DESIGN.md. A missing
// control is logged as skipped rather than failing the run.
import { readFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./serve.mjs";

export const CASES = JSON.parse(
  readFileSync(path.join(ROOT, "harness/fixtures/cases.json"), "utf8"),
).cases;
export const FIRST_CASE = CASES[0];

/** Clicks the first visible match, or logs a skip. Returns true if clicked. */
export async function clickIfPresent(page, locator, what) {
  const el = locator.first();
  if ((await el.count()) === 0 || !(await el.isVisible())) {
    console.log(`  skipped: ${what} not found`);
    return false;
  }
  await el.scrollIntoViewIfNeeded();
  await el.click();
  return true;
}

export async function turnOnRecommended(page) {
  const suggested = page.getByRole("radio", { name: "Suggested plan", exact: true });
  if (await suggested.count()) {
    await suggested.locator("..").click();
    if (!(await suggested.isChecked())) throw new Error("Suggested plan was not selected");
    return;
  }
  // The component showcase retains its isolated correction switch.
  const showcase = page.getByRole("switch", { name: /use recommended elections/i });
  if (await showcase.count()) await showcase.check();
}

/**
 * Opens a page. The site starts with both stubs empty, so "/" loads the first sample, which
 * the views and walks expect. A view that wants the empty state runs clearOffers after.
 */
export async function openPage(page, baseUrl, pagePath) {
  const res = await page.goto(baseUrl + pagePath, { waitUntil: "networkidle" });
  if (pagePath === "/") await loadSample(page);
  return res;
}

export async function loadSample(page, id = FIRST_CASE.id) {
  const sample = CASES.find((c) => c.id === id) ?? FIRST_CASE;
  const picker = page
    .getByLabel(/load a sample/i)
    .or(page.getByRole("combobox", { name: /sample/i }));
  const el = picker.first();
  if ((await el.count()) === 0) return console.log("  skipped: sample picker not found");
  const tag = await el.evaluate((n) => n.tagName.toLowerCase());
  if (tag === "select") {
    const values = await el.locator("option").evaluateAll((os) => os.map((o) => o.value));
    await el.selectOption(values.includes(sample.id) ? sample.id : { index: 0 });
  } else {
    await el.click();
    const opt = page.getByRole("option", { name: new RegExp(sample.title.slice(0, 20), "i") });
    const target = (await opt.count()) > 0 ? opt.first() : page.getByRole("option").first();
    await target.click();
  }
  await clickIfPresent(
    page,
    page.getByRole("button", { name: /^load sample$/i }),
    "Load sample button",
  );
}

/** Opens the first stub's editor and tries to save with the salary blank, so errors show. */
export async function editWithErrors(page) {
  if (
    !(await clickIfPresent(
      page,
      page.getByRole("button", { name: /^edit offer$/i }),
      "Edit offer button",
    ))
  )
    return;
  await page.getByLabel("Yearly salary").first().fill("");
  await page
    .getByRole("button", { name: /^save offer$/i })
    .first()
    .click();
}

export function openLetterReader(page) {
  return clickIfPresent(
    page,
    page.getByRole("button", { name: /^upload documents$/i }),
    "Upload documents button",
  );
}

/** Reads the Lakeshore sample letter into the first stub's review state. */
export async function letterReview(page) {
  if (!(await openLetterReader(page))) return;
  await page.getByRole("button", { name: "Lakeshore Systems" }).first().click();
  await page.getByRole("button", { name: "Fill from documents", exact: true }).click();
  await page.getByLabel("Yearly salary").first().waitFor();
}

/** Expanded, fictional benefit inventory including conditional premium selection. */
export async function completeBenefitsReview(page) {
  if (!(await openLetterReader(page))) return;
  await page.getByRole("button", { name: "Try complete benefits example" }).click();
  await page.getByRole("button", { name: "Fill from documents", exact: true }).click();
  await page.getByRole("heading", { name: "Check extracted terms" }).waitFor();
}

export async function completeBenefitsDetails(page) {
  await completeBenefitsReview(page);
  const review = page.getByTestId("extraction-review");
  await review
    .locator("summary")
    .filter({ hasText: /^Medical plans/ })
    .click();
  const premium = review
    .getByText("Valley PPO with HRA — premium", { exact: true })
    .first()
    .locator("..");
  await premium.getByText("Correct or select this term", { exact: true }).click();
}

/** Confirm the fictional retirement components and inspect the accumulated departure scenario. */
export async function completeRetirementProjection(page) {
  await completeBenefitsReview(page);
  const stub = page.locator('[data-slot="0"]');
  await stub.getByLabel("Your premium per year").nth(1).fill("2860");
  const eligibility = stub.getByLabel("Eligibility for this annual estimate");
  for (let i = 0; i < (await eligibility.count()); i++)
    await eligibility.nth(i).selectOption("eligible");
  const compensation = stub.getByLabel("Annual eligible compensation ($; blank if unknown)");
  for (let i = 0; i < (await compensation.count()); i++) await compensation.nth(i).fill("108000");
  await stub.getByLabel("Range units", { exact: true }).selectOption("percent");
  const disclosures = stub.locator("summary").filter({ hasText: /^Vesting and prior service$/ });
  for (let i = 0; i < (await disclosures.count()); i++) await disclosures.nth(i).click();
  const history = stub.getByLabel("Service history", { exact: true });
  for (let i = 0; i < (await history.count()); i++) await history.nth(i).selectOption("new");
  await stub.getByLabel(/^I have checked/).check();
  await stub.getByRole("button", { name: "Confirm terms and calculate" }).click();
  await stub.getByRole("button", { name: "Edit offer", exact: true }).waitFor();
  await turnOnRecommended(page);
  const details = page.getByTestId("retirement-details");
  await details.waitFor();
  await details
    .locator("summary")
    .filter({ hasText: /^After 2 years/ })
    .click();
  if (!(await details.textContent()).includes("15% target"))
    throw new Error("Retirement target was not rendered");
}

export function openAboutYou(page) {
  return clickIfPresent(
    page,
    page.getByRole("button", { name: /change your details/i }),
    "Change your details button",
  );
}

export function clearOffers(page) {
  return clickIfPresent(
    page,
    page.getByRole("button", { name: /clear offers/i }),
    "Clear offers button",
  );
}

/** Fictional opt-in choices exercise bonus tax, delayed enrollment and HSA defaults. */
export async function bonusDefaultsEditor(page) {
  await completeBenefitsReview(page);
  const stub = page.locator('[data-slot="0"]');
  await stub
    .locator("summary")
    .filter({ hasText: /^Bonuses$/ })
    .click();
  await stub.getByLabel("Bonus name").first().waitFor();
  await stub
    .locator("summary")
    .filter({ hasText: /^What happens if I do nothing\?$/ })
    .click();
  await stub.getByLabel("No-action medical election").waitFor();
}
export async function bonusDefaultsComparison(page) {
  await completeRetirementProjection(page);
  const stub = page.locator('[data-slot="0"]');
  await stub.getByRole("button", { name: "Edit offer", exact: true }).click();
  await stub
    .locator("summary")
    .filter({ hasText: /^Bonuses$/ })
    .click();
  const signing = stub.getByRole("group", { name: "Signing bonus", exact: true });
  await signing.getByLabel("Bonus guarantee").selectOption("guaranteed");
  await signing.getByLabel("Eligibility for this award").selectOption("eligible");
  await signing
    .locator("summary")
    .filter({ hasText: /^Conditions and retirement contributions$/ })
    .click();
  await signing
    .getByLabel("Bonus eligible for employee 401(k) contributions", { exact: true })
    .selectOption("yes");
  await signing.getByLabel("Your elected bonus 401(k) contribution (%)", { exact: true }).fill("4");
  await signing
    .getByLabel("Bonus payment relative to auto-enrollment", { exact: true })
    .selectOption("before_enrollment");
  for (const name of ["Basic retirement account", "Retirement plan"])
    await signing.getByLabel(`${name}: bonus eligible`, { exact: true }).selectOption("eligible");
  await signing
    .getByLabel("Retirement plan: bonus matching method", { exact: true })
    .selectOption("separate");
  await signing
    .getByLabel("Variable retirement account: bonus eligible", { exact: true })
    .selectOption("ineligible");
  const target = stub.getByRole("group", { name: "Annual target bonus", exact: true }).first();
  await target.getByLabel("Eligibility for this award").selectOption("eligible");
  await target.getByRole("checkbox", { name: /Include this award/ }).check();
  await target
    .locator("summary")
    .filter({ hasText: /^Conditions and retirement contributions$/ })
    .click();
  await target
    .getByLabel("Bonus eligible for employee 401(k) contributions", { exact: true })
    .selectOption("no");
  await target
    .getByLabel("Bonus payment relative to auto-enrollment", { exact: true })
    .selectOption("after_enrollment");
  for (const name of ["Basic retirement account", "Retirement plan", "Variable retirement account"])
    await target.getByLabel(`${name}: bonus eligible`, { exact: true }).selectOption("ineligible");
  await stub.getByLabel(/^I have checked/).check();
  await stub.getByRole("button", { name: "Confirm terms and calculate" }).click();
  await stub.getByRole("button", { name: "Edit offer", exact: true }).waitFor();
  await page
    .getByRole("radio", { name: "Include joining payments", exact: true })
    .locator("..")
    .click();
  await stub.getByTestId("bonus-default-details").waitFor();
  if (!(await stub.textContent()).includes("AT RISK"))
    throw new Error("At-risk bonus label was not rendered");
}

/** Manual local-tax inputs stay outside extraction; inspect the conditional tax comparison. */
export async function manualTaxEditor(page) {
  await loadSample(page);
  const stub = page.locator('[data-slot="0"]');
  await stub.getByRole("button", { name: "Edit offer", exact: true }).click();
  await stub.getByLabel("County/city income tax rate", { exact: true }).fill("3.2");
  await stub.getByLabel("Local tax applies to", { exact: true }).selectOption("state_taxable");
}

export async function taxRothComparison(page) {
  await manualTaxEditor(page);
  const stub = page.locator('[data-slot="0"]');
  await stub.getByRole("button", { name: "Save offer", exact: true }).click();
  await turnOnRecommended(page);
  await page.getByLabel("Assumed combined tax rate in retirement", { exact: true }).fill("35");
  const details = page.getByText("Compare at the same take-home cost", { exact: true });
  for (let i = 0; i < (await details.count()); i++) await details.nth(i).click();
  const taxes = page.getByText("Taxes on the extra $1,000", { exact: true });
  for (let i = 0; i < (await taxes.count()); i++) await taxes.nth(i).click();
  if (!(await stub.textContent()).includes("35% future combined tax rate"))
    throw new Error("Future-tax assumption did not reach the stub");
}
