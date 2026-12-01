import { describe, expect, it } from "vitest";
import oracle from "../../harness/fixtures/bonus-defaults-expected.json";
import { initialDecoderState, decoderReducer, deriveView } from "./decoderState";
import type { Offer } from "@/lib/engine";
import { memoText } from "@/components/decoder/memoText";
function comparison(id = "target-excluded") {
  let state = initialDecoderState(null);
  const a = structuredClone(oracle.cases.find((c) => c.id === id)!.offer) as Offer;
  const b = structuredClone(a);
  b.id = "other";
  b.employer = "Elm Labs";
  b.salary = 105000;
  b.bonuses = [];
  b.defaults!.medical = "plan";
  b.defaults!.outsideCoverage = "unknown";
  state = decoderReducer(state, { type: "setOffer", slot: 0, offer: a });
  state = decoderReducer(state, { type: "setOffer", slot: 1, offer: b });
  return state;
}
describe("bonus comparison state", () => {
  it("changes the winner with an explicit at-risk assumption without inflating monthly salary", () => {
    let s = comparison();
    const before = deriveView(s);
    expect(before.activeWinnerSlot).toBe(1);
    s = decoderReducer(s, { type: "setBonusIncluded", slot: 0, id: "recurring", value: true });
    const after = deriveView(s);
    expect(after.activeWinnerSlot).toBe(0);
    expect(after.stubs[0].monthlyPlan!.monthlyTakeHome).toBe(
      before.stubs[0].monthlyPlan!.monthlyTakeHome,
    );
    expect(memoText(after, s.electionsMode)).toMatch(/at-risk bonus assumptions/);
  });
  it("makes the joining comparison explicit and preserves both offers' settings", () => {
    let s = comparison();
    const normal = deriveView(s);
    s = decoderReducer(s, { type: "setIncludeSigning", value: true });
    const join = deriveView(s);
    expect(join.stubs[0].calc!.grossPay - normal.stubs[0].calc!.grossPay).toBe(5000);
    expect(join.stubs[1].calc!.grossPay).toBe(normal.stubs[1].calc!.grossPay);
    expect(join.stubs[0].monthlyPlan).toEqual(normal.stubs[0].monthlyPlan);
  });
  it("never ranks an unknown no-action medical cost, including from the suggested view", () => {
    let s = comparison("unknown-default");
    expect(deriveView(s).winners).toBeNull();
    s = decoderReducer(s, { type: "setElectionsMode", mode: "recommended" });
    const view = deriveView(s);
    expect(view.stubs[0].calc!.planId).toBe("hdhp");
    expect(view.winners).toBeNull();
    expect(view.activeWinnerSlot).toBeNull();
  });
});
