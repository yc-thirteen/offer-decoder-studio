import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import oracle from "../../../harness/fixtures/health-comparison-expected.json";
import defaultsOracle from "../../../harness/fixtures/bonus-defaults-expected.json";
import { DecoderProvider, useDecoder } from "@/state/DecoderContext";
import { SAMPLE_CASES, type DecoderState, type DecoderView } from "@/state/decoderState";
import { AboutYou } from "@/components/decoder/AboutYou";
import { DecoderControls } from "@/components/decoder/DecoderHeader";
import { OfferStubs } from "@/components/decoder/OfferStub";
import { MonthlyPlan } from "@/components/decoder/MonthlyPlan";
import { HealthCostsPanel } from "./HealthCostsPanel";
import { healthChartData, healthLabelWidth, wrapHealthLabel } from "./healthChart";
import { runOffer, type HealthPlan, type Offer } from "@/lib/engine";

let latest: { state: DecoderState; view: DecoderView };
function Probe({ offer }: { offer: Offer }) {
  const { state, view, dispatch } = useDecoder();
  latest = { state, view };
  return (
    <>
      <button onClick={() => dispatch({ type: "setOffer", slot: 0, offer })}>
        Load medical example
      </button>
      <button onClick={() => dispatch({ type: "loadSample", sampleId: "plan-crossover" })}>
        Load crossover sample
      </button>
    </>
  );
}
const two = oracle.cases.find((c) => c.id === "two-crossings")!.plans;
const base = SAMPLE_CASES[0]!.offers[0]!;
function setup(offer: Offer = { ...base, healthPlans: two, defaultPlanId: "hdhp" }) {
  render(
    <DecoderProvider initialSampleId="chicago-vs-austin">
      <Probe offer={offer} />
      <DecoderControls />
      <AboutYou />
      <OfferStubs />
      <MonthlyPlan />
      <HealthCostsPanel />
    </DecoderProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Load medical example" }));
}
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("medical spending scenarios", () => {
  it("synchronizes presets and custom spending with recommendations, stubs and monthly costs", () => {
    setup();
    expect(screen.getByLabelText("Medical spending scenario")).toHaveValue("visits");
    fireEvent.click(screen.getByLabelText("Suggested plan"));
    change("Comparison medical spending this year", "10000");
    expect(screen.getByLabelText("Medical spending this year")).toHaveValue("10,000");
    expect(screen.getByLabelText("Medical spending scenario")).toHaveValue("custom");
    expect(latest.view.stubs[0].calc!.planId).toBe("ppo");
    expect(latest.view.stubs[0].calc!.expectedOutOfPocket).toBe(2400);
    const monthly = latest.view.stubs[0].monthlyPlan!.monthlyCashMedical;
    change("Compare a medical spending scenario", "bad");
    expect(screen.getByLabelText("Medical spending this year")).toHaveValue("20,000");
    expect(screen.getByLabelText("Medical spending scenario")).toHaveValue("bad");
    expect(latest.view.stubs[0].calc!.planId).toBe("hdhp");
    expect(latest.view.stubs[0].calc!.expectedOutOfPocket).toBe(6000);
    expect(latest.view.stubs[0].monthlyPlan!.monthlyCashMedical).not.toBe(monthly);
    change("Medical spending scenario", "healthy");
    expect(screen.getByLabelText("Comparison medical spending this year")).toHaveValue("500");
    expect(latest.view.stubs[0].calc!.expectedOutOfPocket).toBe(500);
    expect(latest.view.stubs[1].calc!.expectedOutOfPocket).toBe(500);
  });
  it("keeps custom health elections while spending and expected bills change", () => {
    setup();
    fireEvent.click(screen.getByLabelText("My plan"));
    change("Health plan for my plan", "ppo");
    change("Compare a medical spending scenario", "bad");
    expect(latest.state.electionsMode).toBe("custom");
    expect(latest.view.stubs[0].calc!.planId).toBe("ppo");
    expect(latest.view.stubs[0].result!.recommendedElections.planId).toBe("hdhp");
    expect(latest.view.stubs[0].calc!.expectedOutOfPocket).toBe(4400);
  });
  it("does not turn invalid text into a scenario, and keeps loaded custom values", () => {
    setup();
    change("Comparison medical spending this year", "lots");
    expect(screen.getByLabelText("Comparison medical spending this year")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(latest.state.profile.expectedMedicalSpend).toBe(2000);
    change("Compare a medical spending scenario", "healthy");
    expect(screen.getByLabelText("Comparison medical spending this year")).not.toHaveAttribute(
      "aria-invalid",
    );
    fireEvent.click(screen.getByRole("button", { name: "Load crossover sample" }));
    expect(screen.getByLabelText("Comparison medical spending this year")).toHaveValue("12,000");
    expect(screen.getByLabelText("Compare a medical spending scenario")).toHaveValue("custom");
    change("Comparison medical spending this year", "0");
    expect(latest.state.profile.expectedMedicalSpend).toBe(0);
    change("Comparison medical spending this year", "9".repeat(400));
    expect(latest.state.profile.expectedMedicalSpend).toBe(0);
  });
  it("shows both crossover points and all preset outcomes without calling a bad year the maximum", () => {
    setup();
    const first = document.querySelector('[data-health-offer="0"]')! as HTMLElement;
    const ranges = first.querySelector("[data-medical-ranges]")!;
    expect(ranges).toHaveTextContent("Below about $3,000: hdhp");
    expect(ranges).toHaveTextContent("Between about $3,000 and $18,000: ppo");
    expect(ranges).toHaveTextContent("Above about $18,000: hdhp");
    expect(ranges).toHaveTextContent("tie for lowest cost at about $3,000");
    expect(first.querySelector("[data-medical-scenarios]")).toHaveTextContent(
      "Bad year ($20,000 in bills)",
    );
    expect(screen.getAllByText(/A bad-year preset is not the worst possible year/)).toHaveLength(2);
  });
  it("keeps waived uninsured defaults distinct from the active-election curves", () => {
    const offer = structuredClone(
      defaultsOracle.cases.find((c) => c.id === "waived-uninsured")!.offer,
    ) as Offer;
    setup(offer);
    change("Compare a medical spending scenario", "bad");
    const calc = latest.view.stubs[0].calc!;
    expect(calc.expectedOutOfPocket).toBe(20000);
    expect(calc.healthPremium).toBe(0);
    expect(calc.employerHsa).toBe(0);
    expect(document.querySelector('[data-health-offer="0"]')).toHaveTextContent(
      "The no-action alternative is uninsured",
    );
  });
});

describe("many-plan comparisons", () => {
  it("retains six plans, full long names and costs while expanding the chart", () => {
    const plans: HealthPlan[] = [
      ...two,
      ...Array.from({ length: 4 }, (_, i) => ({
        ...two[1]!,
        id: `extra-${i}`,
        name: `Extended Regional Medical Coverage ${"W".repeat(30)} ${i + 1}`,
        premium: 5000 + i * 500,
      })),
    ];
    setup({ ...base, healthPlans: plans, defaultPlanId: "hdhp" });
    const first = document.querySelector('[data-health-offer="0"]')! as HTMLElement;
    const chart = within(first).getByRole("img");
    expect(chart.querySelectorAll("polyline[data-plan-id]")).toHaveLength(6);
    expect(chart.querySelectorAll("text[data-plan-label]")).toHaveLength(6);
    expect(first.querySelectorAll("[data-medical-plan-row]")).toHaveLength(6);
    for (const p of plans)
      expect(within(first).getByRole("rowheader", { name: new RegExp(p.name) })).toBeVisible();
    expect(Number(chart.getAttribute("viewBox")!.split(" ")[3])).toBeGreaterThan(300);
    const label = plans[5]!.name;
    const wrapped = wrapHealthLabel(label, 210);
    expect(wrapped.join("").replace(/\s/g, "")).toBe(label.replace(/\s/g, ""));
    expect(wrapped.every((l) => healthLabelWidth(l) <= 210)).toBe(true);
  });
  it("does not imply the suggested plan dominates a default that another plan dominates", () => {
    const plans: HealthPlan[] = [
      {
        ...two[0]!,
        id: "a",
        name: "Low premium",
        premium: 0,
        deductible: 6000,
        coinsurance: 0.5,
        oopMax: 8000,
        employerHsa: 0,
      },
      { ...two[1]!, id: "b", name: "Default PPO", premium: 2000 },
      { ...two[1]!, id: "c", name: "Better PPO", premium: 1000 },
    ];
    const offer = { ...base, healthPlans: plans, defaultPlanId: "b" };
    const profile = { ...SAMPLE_CASES[0]!.profile, expectedMedicalSpend: 500 };
    const data = healthChartData(offer, runOffer(offer, profile), profile);
    expect(data.lines.find((l) => l.plan.id === "b")!.kind).toBe("dominated");
    expect(data.sentence).toContain("Choose Low premium");
    expect(data.sentence).not.toContain("never more expensive");
  });
});
