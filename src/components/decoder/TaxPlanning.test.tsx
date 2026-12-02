import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DecoderProvider, useDecoder } from "@/state/DecoderContext";
import type { DecoderState, DecoderView } from "@/state/decoderState";
import { OfferStubs } from "./OfferStub";
import { DecoderControls } from "./DecoderHeader";
import { MonthlyPlan } from "./MonthlyPlan";
import { TaxPanel } from "@/components/why/TaxPanel";
import { RothComparisonPanel } from "@/components/why/RothComparisonPanel";
import { summaryRequest } from "./summaryText";

let latest: { state: DecoderState; view: DecoderView };
function Probe() {
  const { state, view } = useDecoder();
  latest = { state, view };
  return null;
}
function setup() {
  const { container } = render(
    <DecoderProvider initialSampleId="chicago-vs-austin">
      <Probe />
      <DecoderControls />
      <OfferStubs />
      <MonthlyPlan />
      <TaxPanel />
      <RothComparisonPanel />
    </DecoderProvider>,
  );
  return container.querySelector('[data-slot="0"]') as HTMLElement;
}
function change(el: HTMLElement, value: string) {
  fireEvent.change(el, { target: { value } });
}
function row(stub: HTMLElement, label: string) {
  return within(stub)
    .getAllByRole("term")
    .find((dt) => dt.textContent === label)!.parentElement!;
}

describe("manual local tax and Roth planning", () => {
  it("saves a per-offer tax, updates cash/monthly figures, and can remove or confirm zero", () => {
    const stub = setup();
    expect(row(stub, "County/city income tax")).toHaveTextContent("Local tax not entered");
    const before = latest.view.stubs[0].calc!.netPay;
    fireEvent.click(within(stub).getByRole("button", { name: "Edit offer" }));
    expect(within(stub).getByText(/never read from documents/)).toBeVisible();
    change(within(stub).getByLabelText("County/city income tax rate"), "3.2");
    change(within(stub).getByLabelText("Local tax applies to"), "payroll_wages");
    fireEvent.click(within(stub).getByRole("button", { name: "Save offer" }));
    expect(row(stub, "County/city income tax")).toHaveTextContent("$4,723");
    expect(before - latest.view.stubs[0].calc!.netPay).toBeCloseTo(4723.2, 2);
    expect(latest.view.stubs[0].monthlyPlan!.monthlyTakeHome).toBeCloseTo(
      latest.view.stubs[0].calc!.netPay / 12,
      2,
    );
    expect(latest.state.offers[1]!.localTax).toBeUndefined();
    expect(summaryRequest(latest.view, "default")).toBeNull();
    fireEvent.click(within(stub).getByRole("button", { name: "Edit offer" }));
    expect(within(stub).getByLabelText("County/city income tax rate")).toHaveValue("3.2");
    expect(within(stub).getByLabelText("Local tax applies to")).toHaveValue("payroll_wages");
    change(within(stub).getByLabelText("County/city income tax rate"), "0");
    fireEvent.click(within(stub).getByRole("button", { name: "Save offer" }));
    expect(latest.state.offers[0]!.localTax?.rate).toBe(0);
    expect(row(stub, "County/city income tax")).toHaveTextContent("Manual 0% estimate");
    fireEvent.click(within(stub).getByRole("button", { name: "Edit offer" }));
    change(within(stub).getByLabelText("County/city income tax rate"), "");
    fireEvent.click(within(stub).getByRole("button", { name: "Save offer" }));
    expect(latest.state.offers[0]!.localTax).toBeUndefined();
    expect(latest.view.stubs[0].calc!.netPay).toBe(before);
  });
  it("rejects invalid local rates and focuses the field without changing stored figures", () => {
    const stub = setup();
    fireEvent.click(within(stub).getByRole("button", { name: "Edit offer" }));
    const input = within(stub).getByLabelText("County/city income tax rate");
    change(input, "-3");
    fireEvent.click(within(stub).getByRole("button", { name: "Save offer" }));
    expect(input).toHaveFocus();
    expect(input).toHaveAccessibleDescription(
      "Enter a county/city tax rate from 0 to 15%, or leave it blank.",
    );
    expect(latest.state.offers[0]!.localTax).toBeUndefined();
  });
  it("shows all-tax extra pay, a break-even rate, and updates the shared future assumption", () => {
    const stub = setup();
    expect(document.querySelector('[data-tax-offer="0"] [data-raise-sentence]')).toHaveTextContent(
      "$366",
    );
    expect(document.querySelector('[data-tax-offer="1"] [data-raise-sentence]')).toHaveTextContent(
      "$316.50",
    );
    expect(document.querySelector('[data-tax-offer="1"] [data-raise-sentence]')).toHaveTextContent(
      "$683.50",
    );
    expect(document.querySelector('[data-tax-offer="1"] [data-raise-sentence]')).toHaveTextContent(
      "31.65%",
    );
    const comparison = screen.getByRole("heading", {
      name: "Northfield Health (offer 1)",
    }).parentElement!;
    expect(row(comparison, "Break-even future combined tax rate")).toHaveTextContent("28.95%");
    fireEvent.click(screen.getByLabelText("Suggested plan"));
    const input = screen.getByLabelText("Assumed combined tax rate in retirement");
    change(input, "40");
    expect(latest.state.profile.retirementTaxRate).toBe(0.4);
    expect(latest.view.stubs[0].calc!.accountType).toBe("roth");
    expect(stub).toHaveTextContent("assumed 40% future combined tax rate");
    expect(comparison).toHaveTextContent("Roth comes out ahead");
    expect(summaryRequest(latest.view, "recommended")).toBeNull();
    change(input, "101");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(latest.state.profile.retirementTaxRate).toBe(0.4);
    expect(screen.getByRole("alert")).toHaveTextContent("last valid rate");
    change(input, "0.");
    expect(input).toHaveValue("0.");
    change(input, "0.5");
    expect(latest.state.profile.retirementTaxRate).toBe(0.005);
  });
  it("preserves the account type explicitly chosen in My plan when the future assumption changes", () => {
    setup();
    fireEvent.click(screen.getByLabelText("Suggested plan"));
    fireEvent.click(screen.getByLabelText("My plan"));
    change(screen.getAllByLabelText("401(k) tax treatment")[0]!, "roth");
    change(screen.getByLabelText("Assumed combined tax rate in retirement"), "0");
    expect(latest.state.electionsMode).toBe("custom");
    expect(latest.view.stubs[0].calc!.accountType).toBe("roth");
  });
});
