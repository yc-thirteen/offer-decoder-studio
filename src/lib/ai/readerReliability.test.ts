import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { generateMessage } from "@lovable.dev/ai-gateway";
vi.mock("@lovable.dev/ai-gateway", async (original) => ({
  ...(await original<typeof import("@lovable.dev/ai-gateway")>()),
  generateMessage: vi.fn(),
}));
import { handleDecodeOffer } from "../../../supabase/functions/_shared/decodeOffer";
import { ReaderBudget, ReaderTrace } from "../../../supabase/functions/_shared/readerBudget";
import {
  READER_VERSION,
  READER_REQUEST_HEADER,
  READER_VERSION_HEADER,
} from "../../../supabase/functions/_shared/readerDiagnostics";
import {
  CATEGORY_KEYS,
  EMPTY_CONTEXT,
  type SourceTerm,
} from "../../../supabase/functions/_shared/extractionReview";
import { buildOfferDocumentText } from "../offerDocuments";
import { validateExtractResult } from "./validate";

const source =
  "DO-NOT-LOG-SOURCE. Alpine PPO is also named Carrier Alpine PPO. Deductible $700. Basic account pays 4.25%.";
const term: SourceTerm = {
  category: "medical",
  benefit: "Alpine PPO",
  field: "name",
  label: "Plan",
  status: "found",
  value: "Alpine PPO",
  unit: "text",
  context: { ...EMPTY_CONTEXT },
  evidence: [{ document: "benefitsGuide", page: null, quote: source }],
};
const facts: SourceTerm[] = [
  term,
  { ...term, benefit: "Carrier Alpine PPO", value: "Carrier Alpine PPO" },
  { ...term, benefit: "Carrier Alpine PPO", field: "deductible", value: 700, unit: "dollars" },
  {
    ...term,
    category: "retirement_fixed",
    benefit: "Basic account",
    field: "rate",
    value: 4.25,
    unit: "percent",
  },
];
const reply = (input: unknown) =>
  ({
    stop_reason: "tool_use",
    content: [{ type: "tool_use", name: "answer", id: "test", input }],
  }) as never;
const sectionReply = () => reply({ checkedCategories: CATEGORY_KEYS, terms: facts });
const aliasReply = () =>
  reply({
    aliases: [
      { sourceName: "Alpine PPO", canonicalName: "Alpine PPO" },
      { sourceName: "Carrier Alpine PPO", canonicalName: "Alpine PPO" },
    ],
  });
const request = (guide = source, signal?: AbortSignal) =>
  new Request("https://example.test/decode-offer", {
    method: "POST",
    body: JSON.stringify({
      text: buildOfferDocumentText({
        offerLetter: "",
        benefitsGuide: guide,
        coverage: "self",
        reviewVersion: 1,
        allowPlanIdentityReview: true,
      }),
    }),
    ...(signal ? { signal } : {}),
  });
const delay = <T>(ms: number, value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
const events = () => vi.mocked(console.info).mock.calls.map(([raw]) => JSON.parse(String(raw)));
beforeAll(async () => {
  // Warm the lazily imported SDK/schema validator before advancing a fake clock.
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  vi.mocked(generateMessage).mockResolvedValue(
    reply({ checkedCategories: CATEGORY_KEYS, terms: [] }),
  );
  await handleDecodeOffer(request(), { apiKey: "key" });
  log.mockRestore();
});
beforeEach(() => {
  vi.mocked(generateMessage).mockReset();
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("reader deadlines and diagnostics", () => {
  it("includes initialization time in the deadline and stops waiting for an unresponsive dependency", async () => {
    vi.useFakeTimers();
    const trace = new ReaderTrace();
    await vi.advanceTimersByTimeAsync(100_000);
    const budget = new ReaderBudget(new AbortController().signal, trace);
    let callSignal: AbortSignal | undefined;
    const pending = budget
      .run("benefits_section", async (_timeoutMs, signal) => {
        callSignal = signal;
        return new Promise<never>(() => {});
      })
      .catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(30_001);
    expect(await pending).toMatchObject({ status: 504 });
    expect(callSignal!.aborted).toBe(true);
    expect(budget.canFinish()).toBe(true); // Five seconds remain to prepare the error/qualified response.
    budget.close();
  });
  it("provides a credit-free deployment probe, and logs only allowed metadata", async () => {
    const response = await handleDecodeOffer(
      new Request("https://example.test/decode-offer", {
        method: "POST",
        body: JSON.stringify({ text: "" }),
      }),
      { apiKey: "PRIVATE-KEY" },
    );
    expect(response.status).toBe(400);
    expect(response.headers.get(READER_VERSION_HEADER)).toBe(READER_VERSION);
    expect(response.headers.get(READER_REQUEST_HEADER)).toMatch(/^[a-zA-Z0-9-]{16,64}$/);
    expect(response.headers.get("access-control-expose-headers")).toContain(READER_REQUEST_HEADER);
    expect(generateMessage).not.toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toContain("PRIVATE-KEY");
  });

  it("lets a slow section and name pass use explicit spare time rather than the old 45/18-second cutoffs", async () => {
    vi.useFakeTimers();
    vi.mocked(generateMessage).mockImplementation(async (payload) => {
      const data = JSON.parse(String(payload.messages[0]!.content));
      return data.planCandidates ? delay(20_000, aliasReply()) : delay(50_000, sectionReply());
    });
    const pending = handleDecodeOffer(request(), { apiKey: "PRIVATE-KEY" });
    await vi.advanceTimersByTimeAsync(70_001);
    const response = await pending;
    expect(response.status).toBe(200);
    const result = validateExtractResult(await response.json())!;
    expect(result.review?.medicalPlanIdentity).toBeUndefined();
    expect(result.review?.terms.find((t) => t.field === "deductible")).toMatchObject({
      benefit: "Alpine PPO",
      value: 700,
    });
    const logs = JSON.stringify(vi.mocked(console.info).mock.calls);
    expect(logs).toContain("plan_names");
    for (const privateValue of ["PRIVATE-KEY", "DO-NOT-LOG-SOURCE", "Alpine", "Basic account"])
      expect(logs).not.toContain(privateValue);
  });

  it("preserves every fact and evidence when only name matching times out, even if the SDK ignores abort", async () => {
    vi.useFakeTimers();
    vi.mocked(generateMessage).mockImplementation(async (payload) => {
      const data = JSON.parse(String(payload.messages[0]!.content));
      return data.planCandidates ? new Promise<never>(() => {}) : sectionReply();
    });
    const pending = handleDecodeOffer(request(), { apiKey: "key" });
    await vi.advanceTimersByTimeAsync(25_001);
    const response = await pending;
    expect(response.status).toBe(200);
    const result = validateExtractResult(await response.json())!;
    expect(result.review!.terms).toHaveLength(facts.length);
    expect(result.review!.terms.every((t) => t.evidence[0]?.quote === source)).toBe(true);
    expect(result.review!.medicalPlanIdentity).toEqual({
      names: ["Alpine PPO", "Carrier Alpine PPO"],
      confirmed: false,
    });
    expect(result.fields.healthPlans.source).toBe("missing");
    expect(result.review!.terms.find((t) => t.category === "retirement_fixed")!.value).toBe(4.25);
    expect(events()).toContainEqual(
      expect.objectContaining({ stage: "plan_names", reason: "call_limit" }),
    );
  });

  it("keeps invalid name mappings provisional instead of merging plans or losing numeric facts", async () => {
    vi.mocked(generateMessage).mockImplementation(async (payload) =>
      JSON.parse(String(payload.messages[0]!.content)).planCandidates
        ? reply({ aliases: [{ sourceName: "Alpine PPO", canonicalName: "Alpine PPO" }] })
        : sectionReply(),
    );
    const response = await handleDecodeOffer(request(), { apiKey: "key" });
    expect(response.status).toBe(200);
    const result = validateExtractResult(await response.json())!;
    expect(result.review!.medicalPlanIdentity?.confirmed).toBe(false);
    expect(result.review!.terms.find((t) => t.field === "deductible")!.benefit).toBe(
      "Carrier Alpine PPO",
    );
  });

  it("fails the entire extraction with a stage-specific error when a source section times out", async () => {
    vi.useFakeTimers();
    vi.mocked(generateMessage).mockImplementation(() => new Promise<never>(() => {}));
    const pending = handleDecodeOffer(request(), { apiKey: "key" });
    await vi.advanceTimersByTimeAsync(75_001);
    const response = await pending;
    expect(response.status).toBe(504);
    expect(await response.json()).toEqual({
      error: expect.stringMatching(
        /Reading the benefits guide took too long.*documents remain loaded/,
      ),
    });
    expect(generateMessage).toHaveBeenCalledTimes(1);
  });

  it("caps later waves by the shared deadline, cancels workers and never returns an unread final section as complete", async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    vi.mocked(generateMessage).mockImplementation(async (_payload, options) => {
      signals.push(options!.signal!);
      return delay(50_000, reply({ checkedCategories: CATEGORY_KEYS, terms: [] }));
    });
    const guide =
      Array.from(
        { length: 12 },
        (_, i) => `SECTION ${i}\n${"Unrelated handbook policy. ".repeat(750)}\n`,
      ).join("\n") + "FINAL BENEFIT";
    const pending = handleDecodeOffer(request(guide), { apiKey: "key" });
    await vi.advanceTimersByTimeAsync(130_001);
    const response = await pending;
    expect(response.status).toBe(504);
    expect(await response.json()).not.toHaveProperty("review");
    expect(generateMessage).toHaveBeenCalledTimes(9);
    expect(signals.slice(6).every((s) => s.aborted)).toBe(true);
    expect(events()).toContainEqual(expect.objectContaining({ reason: "request_deadline" }));
  });

  it("does not turn cancellation during name matching into a successful provisional review", async () => {
    vi.useFakeTimers();
    vi.mocked(generateMessage).mockImplementation(async (payload) =>
      JSON.parse(String(payload.messages[0]!.content)).planCandidates
        ? new Promise<never>(() => {})
        : sectionReply(),
    );
    const controller = new AbortController();
    const pending = handleDecodeOffer(request(source, controller.signal), { apiKey: "key" });
    await vi.advanceTimersByTimeAsync(1);
    controller.abort();
    const response = await pending;
    expect(response.status).toBe(499);
    expect(await response.json()).not.toHaveProperty("review");
  });
  it("reserves response time and uses a qualified fallback when late name work exhausts the remaining budget", async () => {
    vi.useFakeTimers();
    vi.mocked(generateMessage).mockImplementation(async (payload) => {
      const data = JSON.parse(String(payload.messages[0]!.content));
      if (data.planCandidates) return new Promise<never>(() => {});
      return delay(
        64_000,
        String(data.sourceText).includes("DO-NOT-LOG-SOURCE")
          ? sectionReply()
          : reply({ checkedCategories: CATEGORY_KEYS, terms: [] }),
      );
    });
    const pending = handleDecodeOffer(request(source + "\n" + "General policy.\n".repeat(4200)), {
      apiKey: "key",
    });
    await vi.advanceTimersByTimeAsync(130_001);
    const response = await pending;
    expect(response.status).toBe(200);
    expect(
      validateExtractResult(await response.json())!.review!.medicalPlanIdentity?.confirmed,
    ).toBe(false);
    expect(events()).toContainEqual(
      expect.objectContaining({ stage: "plan_names", reason: "request_deadline" }),
    );
  });
  it("never sends a provisional inventory to an older page that cannot enforce its confirmation gate", async () => {
    vi.useFakeTimers();
    vi.mocked(generateMessage).mockImplementation(async (payload) =>
      JSON.parse(String(payload.messages[0]!.content)).planCandidates
        ? new Promise<never>(() => {})
        : sectionReply(),
    );
    const older = new Request("https://example.test/decode-offer", {
      method: "POST",
      body: JSON.stringify({
        text: buildOfferDocumentText({
          offerLetter: "",
          benefitsGuide: source,
          coverage: "self",
          reviewVersion: 1,
        }),
      }),
    });
    const pending = handleDecodeOffer(older, { apiKey: "key" });
    await vi.advanceTimersByTimeAsync(25_001);
    const response = await pending;
    expect(response.status).toBe(504);
    expect(await response.json()).not.toHaveProperty("review");
  });
});
