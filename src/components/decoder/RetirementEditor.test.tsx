import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import oracle from "../../../harness/fixtures/retirement-expected.json";
import { runOffer, type Offer, type Profile } from "@/lib/engine";
import { OfferEditor } from "./OfferEditor";
import { draftFromOffer } from "./offerDraft";
import { RetirementDetails } from "../why/RetirementDetails";

const profile: Profile = {
  filingStatus: "single",
  otherHouseholdWages: 0,
  coverage: "self",
  expectedMedicalSpend: 0,
  hasEmergencyFund: true,
  hasHighInterestDebt: false,
  hasDependents: false,
  age: 30,
  currentSavings: 0,
};

describe("component retirement editor and results", () => {
  it("saves separate fixed, matching and discretionary rules, including rehire fields", () => {
    const save = vi.fn();
    render(
      <OfferEditor
        initial={draftFromOffer(oracle.cases[0]!.offer as Offer)}
        coverage="self"
        onSave={save}
        onCancel={() => {}}
      />,
    );
    const fixed = screen.getByRole("group", { name: "fixed" });
    fireEvent.change(within(fixed).getByLabelText("Fixed contribution (% of compensation)"), {
      target: { value: "5" },
    });
    fireEvent.click(within(fixed).getByText("Vesting and prior service"));
    fireEvent.change(within(fixed).getByLabelText("Service history"), {
      target: { value: "rehire" },
    });
    fireEvent.change(within(fixed).getByLabelText("Prior vested % (blank if unknown)"), {
      target: { value: "40" },
    });
    fireEvent.change(within(fixed).getByLabelText("Credited service years (blank if unknown)"), {
      target: { value: "2" },
    });
    fireEvent.change(within(fixed).getByLabelText("Prior employer-funded balance ($; optional)"), {
      target: { value: "20000" },
    });
    fireEvent.change(within(fixed).getByLabelText("Prior vesting applies to new contributions"), {
      target: { value: "yes" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save offer" }));
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0]![0].retirement.contributions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "fixed",
          ratePct: 5,
          history: expect.objectContaining({
            mode: "rehire",
            priorVestedPct: 40,
            creditedServiceYears: 2,
            priorEmployerBalance: 20000,
          }),
        }),
        expect.objectContaining({ kind: "match", tiers: [{ rate: 0.5, upToPct: 4 }] }),
        expect.objectContaining({ kind: "discretionary", min: 0, max: 6 }),
      ]),
    );
  });
  it("shows cumulative forfeiture and discretionary uncertainty separately from the baseline", () => {
    const offer = oracle.cases[0]!.offer as Offer,
      result = runOffer(offer, profile);
    render(<RetirementDetails offer={offer} result={result} calc={result.recommended} />);
    expect(screen.getByText(/baseline employer funding is/)).toHaveTextContent("$6,500 a year");
    expect(screen.getByText(/suggested 8.5% employee/)).toHaveTextContent("$15,000");
    fireEvent.click(screen.getByText("After 2 years"));
    expect(
      within(screen.getByText("After 2 years").closest("details")!).getByText(
        /Accumulated new employer funding/,
      ),
    ).toHaveTextContent("$13,000–$25,000");
    expect(screen.getByText("After 2 years").parentElement).toHaveTextContent("$7,800–$15,000");
    expect(screen.getByText(/at risk, excluded from baseline and target/)).toBeVisible();
    expect(screen.getByRole("img")).toHaveAccessibleName(/Solid line: fixed plus earned match/);
  });
});
