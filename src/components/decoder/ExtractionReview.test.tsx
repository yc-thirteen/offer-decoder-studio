import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AIClientProvider } from "@/state/AIClientContext";
import { DecoderProvider, useDecoder } from "@/state/DecoderContext";
import { SAMPLE_CASES } from "@/state/decoderState";
import { MockAIClient } from "@/lib/ai";
import { OfferStubs } from "./OfferStub";
import { MemoLine } from "./MemoLine";
import { ExtractionReview } from "./ExtractionReview";
import { completeExampleReview } from "@/data/completeReviewExample";
import { OfferEditor } from "./OfferEditor";
import { draftFromOffer } from "./offerDraft";
import {
  mergeReviewSections,
  CATEGORY_KEYS,
  EMPTY_CONTEXT,
  type SourceTerm,
} from "../../../supabase/functions/_shared/extractionReview";

function AddSecondOffer() {
  const { dispatch } = useDecoder();
  return (
    <button
      onClick={() => dispatch({ type: "setOffer", slot: 1, offer: SAMPLE_CASES[0]!.offers[1]! })}
    >
      Add comparison offer
    </button>
  );
}

describe("document confirmation flow", () => {
  it("requires a separate medical inventory check, invalidates it after edits, and preserves evidence on save", () => {
    const offer = SAMPLE_CASES[0]!.offers[0]!;
    const terms: SourceTerm[] = offer.healthPlans.map((plan) => ({
      category: "medical",
      benefit: plan.name,
      field: "name",
      label: "Plan name",
      status: "found",
      value: plan.name,
      unit: "text",
      context: { ...EMPTY_CONTEXT },
      evidence: [{ document: "benefitsGuide", page: 4, quote: `${plan.name} is available.` }],
    }));
    const review = mergeReviewSections([{ checkedCategories: [...CATEGORY_KEYS], terms }], "self");
    review.medicalPlanIdentity = { names: offer.healthPlans.map((p) => p.name), confirmed: false };
    const onSave = vi.fn();
    render(
      <OfferEditor
        initial={draftFromOffer(offer)}
        extraction={review}
        onSave={onSave}
        onCancel={() => {}}
      />,
    );
    expect(screen.getByText("Check medical plan names before calculating")).toBeVisible();
    const general = screen.getByLabelText(/^I have checked the extracted/);
    const inventory = screen.getByLabelText(/^I have matched the source medical plan names/);
    fireEvent.click(general);
    fireEvent.click(screen.getByRole("button", { name: "Confirm terms and calculate" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(inventory).toHaveAttribute("aria-invalid", "true");
    fireEvent.click(inventory);
    expect(general).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Add health plan" }));
    expect(inventory).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Remove Plan 3" }));
    fireEvent.click(inventory);
    fireEvent.change(screen.getByLabelText("Yearly salary"), { target: { value: "141000" } });
    expect(inventory).not.toBeChecked();
    fireEvent.click(inventory);
    fireEvent.click(general);
    fireEvent.click(screen.getByRole("button", { name: "Confirm terms and calculate" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0]![1]).toMatchObject({
      confirmed: true,
      medicalPlanIdentity: { confirmed: true },
    });
    expect(onSave.mock.calls[0]![1].terms[0].evidence).toEqual(terms[0]!.evidence);
  });
  it("requires explicit confirmation, retains manual corrections and evidence, and qualifies results", async () => {
    const client = new MockAIClient();
    const explain = vi.spyOn(client, "explainStub");
    const { container } = render(
      <AIClientProvider client={client}>
        <DecoderProvider initialSampleId={null}>
          <AddSecondOffer />
          <OfferStubs />
          <MemoLine />
        </DecoderProvider>
      </AIClientProvider>,
    );
    const stub = container.querySelector('[data-slot="0"]') as HTMLElement;
    fireEvent.click(within(stub).getByRole("button", { name: "Upload documents" }));
    fireEvent.click(within(stub).getByRole("button", { name: "Try complete benefits example" }));
    fireEvent.click(within(stub).getByRole("button", { name: "Fill from documents" }));
    await within(stub).findByRole("heading", { name: "Check extracted terms" });
    expect(within(stub).getByText("Needs your attention")).toBeVisible();
    expect(within(stub).getByText(/Summit HDHP with HSA, Valley PPO with HRA/)).toBeVisible();
    expect(within(stub).getAllByLabelText("Your premium per year")[1]).toHaveValue("");
    const save = within(stub).getByRole("button", { name: "Confirm terms and calculate" });
    fireEvent.click(save);
    expect(within(stub).getByRole("alert")).toBeVisible();
    expect(within(stub).getByRole("heading", { name: "Offer 1 of 2" })).toBeVisible();
    fireEvent.change(within(stub).getAllByLabelText("Your premium per year")[1]!, {
      target: { value: "2860" },
    });
    fireEvent.change(within(stub).getByLabelText("Yearly salary"), { target: { value: "109000" } });
    fireEvent.change(within(stub).getByLabelText("Range units"), { target: { value: "percent" } });
    fireEvent.click(within(stub).getByLabelText(/^I have checked/));
    fireEvent.click(save);
    expect(within(stub).getByText("Partial estimate")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Add comparison offer" }));
    expect(screen.getByTestId("memo-line")).toHaveTextContent("comparison is partial");
    expect(explain).not.toHaveBeenCalled();
    fireEvent.click(within(stub).getByRole("button", { name: "Edit offer" }));
    expect(within(stub).getByLabelText("Yearly salary")).toHaveValue("109,000");
    expect(within(stub).getAllByLabelText("Your premium per year")[1]).toHaveValue("2,860");
    const job = within(stub)
      .getByText("Job and pay", { exact: true, selector: "span" })
      .closest("details")!;
    fireEvent.click(job.querySelector("summary")!);
    await waitFor(() => expect(within(job).getByText(/You edited this/)).toBeVisible());
    const correctedSalary = within(job).getByText(/Job — salary/).parentElement!;
    fireEvent.click(within(correctedSalary).getByText("Source evidence"));
    expect(within(correctedSalary).getByText(/Base salary is \$108,000 annually/)).toBeVisible();
    fireEvent.click(within(stub).getByRole("button", { name: "Cancel" }));
    expect(within(stub).getByText("Partial estimate")).toBeVisible();
  }, 10000); // Upload → expanded editor → save → reopen; allow CPU contention in the full suite.

  it("lets the user select a conditional rate and keeps every checklist category visible", async () => {
    const review = completeExampleReview();
    const change = vi.fn();
    const { container } = render(<ExtractionReview review={review} onChange={change} />);
    expect(
      container.querySelectorAll(":scope > div > div > details").length,
    ).toBeGreaterThanOrEqual(18);
    const medical = screen
      .getByText("Medical plans", { exact: true, selector: "span" })
      .closest("details")!;
    fireEvent.click(medical.querySelector("summary")!);
    const row = (await within(medical).findAllByText(/Valley PPO with HRA — premium/))[0]!
      .parentElement!;
    fireEvent.click(within(row).getByText("Correct or select this term"));
    const select = await within(row).findByRole("button", { name: "Use this value in calculator" });
    fireEvent.click(select);
    const next = change.mock.calls[0]![0];
    expect(
      next.terms.find((t: { value: number; selection?: string }) => t.value === 110)!.selection,
    ).toBe("use");
    expect(
      next.terms.find((t: { category: string }) => t.category === "retirement_discretionary").value,
    ).toEqual({ min: 0, max: 4 });
  });
});
