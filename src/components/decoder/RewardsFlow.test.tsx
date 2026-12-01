import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import oracle from "../../../harness/fixtures/bonus-defaults-expected.json";
import { DecoderProvider, useDecoder } from "@/state/DecoderContext";
import type { Offer } from "@/lib/engine";
import { OfferStubs } from "./OfferStub";
import { DecoderControls } from "./DecoderHeader";
import { MonthlyPlan } from "./MonthlyPlan";
import { MemoLine } from "./MemoLine";
function Seed({ offer }: { offer: Offer }) {
  const { dispatch } = useDecoder();
  return (
    <button onClick={() => dispatch({ type: "setOffer", slot: 0, offer })}>Load bonus offer</button>
  );
}
function setup(id = "target-excluded") {
  const offer = structuredClone(oracle.cases.find((c) => c.id === id)!.offer) as Offer;
  const { container } = render(
    <DecoderProvider initialSampleId={null}>
      <Seed offer={offer} />
      <DecoderControls />
      <OfferStubs />
      <MemoLine />
      <MonthlyPlan />
    </DecoderProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Load bonus offer" }));
  const stub = container.querySelector('[data-slot="0"]') as HTMLElement;
  return { stub };
}
const change = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const row = (stub: HTMLElement, name: string) => {
  const term = within(stub)
    .getAllByRole("term")
    .find((el) => el.textContent?.replace(/\s+/g, " ").trim() === name);
  if (!term) throw new Error(`Missing stub row: ${name}`);
  return term.parentElement!;
};
describe("bonus and defaults user flow", () => {
  it("toggles joining cash and at-risk targets while preserving regular monthly income", () => {
    const { stub } = setup();
    expect(row(stub, "Gross pay")).toHaveTextContent("$100,000");
    const takeHome = screen.getByText("Average monthly take-home").parentElement!.textContent;
    fireEvent.click(screen.getByLabelText("Include joining payments"));
    expect(row(stub, "Gross pay")).toHaveTextContent("$105,000");
    expect(screen.getByText("Average monthly take-home").parentElement!.textContent).toBe(takeHome);
    expect(within(stub).getAllByText(/default bonus 401\(k\) contribution is 0%/)[0]).toBeVisible();
    fireEvent.click(within(stub).getByRole("checkbox", { name: /Annual target/ }));
    expect(row(stub, "Gross pay")).toHaveTextContent("$115,000");
    expect(screen.getByTestId("memo-line")).toHaveTextContent("at-risk bonus assumptions");
    fireEvent.click(screen.getByLabelText("Per paycheck"));
    expect(row(stub, "Gross pay")).not.toHaveTextContent("$115,000");
    expect(within(stub).getByText(/separate payments, not regular monthly salary/)).toBeVisible();
  });
  it("lets a custom active HSA election at $0 receive the employer deposit", () => {
    const { stub } = setup("normal-year");
    expect(row(stub, "HSA deposit")).toHaveTextContent("$0");
    fireEvent.click(screen.getByLabelText("My plan"));
    const active = screen.getByLabelText(/Keep my HSA election active/);
    expect(active).not.toBeChecked();
    fireEvent.click(active);
    expect(screen.getByLabelText("My payroll HSA contribution per year")).toHaveValue("0");
    expect(row(stub, "HSA deposit")).toHaveTextContent("$800");
  });
  it("edits bonus amounts and saves an explicit waived medical default", async () => {
    const { stub } = setup("normal-year");
    fireEvent.click(within(stub).getByRole("button", { name: "Edit offer" }));
    fireEvent.click(within(stub).getByText("Bonuses", { exact: true, selector: "summary" }));
    change(await within(stub).findByLabelText("Bonus amount"), "7500");
    fireEvent.click(
      within(stub).getByText("What happens if I do nothing?", { selector: "summary" }),
    );
    change(await within(stub).findByLabelText("No-action medical election"), "waived");
    change(within(stub).getByLabelText("Coverage if employer medical is waived"), "uninsured");
    fireEvent.click(within(stub).getByRole("button", { name: "Save offer" }));
    expect(within(stub).getByText(/Medical coverage is waived/)).toBeVisible();
    expect(row(stub, "Health plan: Employer coverage waived")).toBeVisible();
    fireEvent.click(screen.getByLabelText("Include joining payments"));
    expect(row(stub, "Gross pay")).toHaveTextContent("$107,500");
  });
  it("preserves an explicit waived choice when customizing, then activates an elected plan", () => {
    const { stub } = setup("waived-uninsured");
    fireEvent.click(screen.getByLabelText("My plan"));
    const medical = screen.getByLabelText("Health plan for my plan");
    expect(medical).toHaveDisplayValue("Employer coverage waived");
    change(medical, "hdhp");
    expect(row(stub, "Health plan: Birch HDHP")).toBeVisible();
    expect(screen.getByLabelText(/Keep my HSA election active/)).toBeChecked();
    expect(row(stub, "HSA deposit")).toHaveTextContent("$800");
  });
  it("does not display unknown defaults as zero-cost coverage or a complete bottom line", () => {
    const { stub } = setup("unknown-default");
    expect(row(stub, "Net pay")).toHaveTextContent("Unknown");
    expect(row(stub, "Your yearly bottom line")).toHaveTextContent("Incomplete");
    expect(screen.getByText("Average monthly take-home").parentElement).toHaveTextContent(
      "Unknown",
    );
    expect(screen.queryByTestId("monthly-remaining")).toBeNull();
  });
});
