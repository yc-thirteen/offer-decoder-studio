import { afterEach, describe, expect, it, vi } from "vitest";
import { generateMessage } from "@lovable.dev/ai-gateway";
vi.mock("@lovable.dev/ai-gateway", async (original) => ({
  ...(await original<typeof import("@lovable.dev/ai-gateway")>()),
  generateMessage: vi.fn(),
}));
import { handleDecodeOffer } from "../../../supabase/functions/_shared/decodeOffer";
import { DOCUMENT_MODEL } from "../../../supabase/functions/_shared/anthropic";
import {
  CATEGORY_KEYS,
  EMPTY_CONTEXT,
  REVIEW_SECTION_SCHEMA,
  type SourceTerm,
} from "../../../supabase/functions/_shared/extractionReview";
import { buildOfferDocumentText } from "../offerDocuments";
import { validateExtractResult } from "./validate";

const post = (text: string) =>
  new Request("https://example.test/decode-offer", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
const reply = (terms: SourceTerm[]) =>
  ({
    stop_reason: "tool_use",
    content: [
      {
        type: "tool_use",
        name: "answer",
        id: "answer-1",
        input: { checkedCategories: CATEGORY_KEYS, terms },
      },
    ],
  }) as never;
const base: SourceTerm = {
  category: "medical",
  benefit: "Harbor PPO",
  field: "name",
  label: "Medical plan",
  status: "found",
  value: "Harbor PPO",
  unit: "text",
  context: { ...EMPTY_CONTEXT },
  evidence: [],
};
afterEach(() => vi.restoreAllMocks());

describe("expanded reader endpoint", () => {
  it("reconciles explicit name aliases without dropping a distinct PPO or changing numeric facts", async () => {
    const text =
      "Medical options are Harbor PPO (also called Aetna Harbor PPO) and Select PPO. Harbor deductible $700; Select deductible $900.";
    vi.mocked(generateMessage).mockImplementation(async (payload) => {
      expect(payload.model).toBe(DOCUMENT_MODEL);
      const data = JSON.parse(String(payload.messages[0]!.content));
      if (data.planCandidates)
        return {
          stop_reason: "tool_use",
          content: [
            {
              type: "tool_use",
              name: "answer",
              id: "aliases",
              input: {
                aliases: [
                  { sourceName: "Harbor PPO", canonicalName: "Harbor PPO" },
                  { sourceName: "Aetna Harbor PPO", canonicalName: "Harbor PPO" },
                  { sourceName: "Select PPO", canonicalName: "Select PPO" },
                ],
              },
            },
          ],
        } as never;
      const evidence = [{ document: "benefitsGuide" as const, page: null, quote: text }];
      return reply([
        { ...base, evidence },
        { ...base, benefit: "Aetna Harbor PPO", value: "Aetna Harbor PPO", evidence },
        { ...base, benefit: "Select PPO", value: "Select PPO", evidence },
        {
          ...base,
          benefit: "Aetna Harbor PPO",
          field: "deductible",
          value: 700,
          unit: "dollars",
          evidence,
        },
        {
          ...base,
          benefit: "Select PPO",
          field: "deductible",
          value: 900,
          unit: "dollars",
          evidence,
        },
      ]);
    });
    const response = await handleDecodeOffer(
      post(
        buildOfferDocumentText({
          offerLetter: "",
          benefitsGuide: text,
          coverage: "self",
          reviewVersion: 1,
        }),
      ),
      { apiKey: "test-key" },
    );
    expect(response.status).toBe(200);
    const result = validateExtractResult(await response.json())!;
    expect(result.review!.terms.filter((t) => t.field === "name").map((t) => t.benefit)).toEqual([
      "Harbor PPO",
      "Select PPO",
    ]);
    expect(
      result.review!.terms.find((t) => t.benefit === "Harbor PPO" && t.field === "deductible")!
        .value,
    ).toBe(700);
    expect(
      result.review!.terms.find((t) => t.benefit === "Select PPO" && t.field === "deductible")!
        .value,
    ).toBe(900);
  });
  it("reads through the shared gateway, validates page evidence, and preserves incomplete plans", async () => {
    const offer = "Annual salary $82000; paid twice monthly.";
    const guide = "Harbor PPO has a $700 deductible. An HDHP is also available.";
    vi.mocked(generateMessage).mockImplementation(async (payload) => {
      expect(payload.model).toBe(DOCUMENT_MODEL);
      expect(payload.tools?.[0]).toMatchObject({ input_schema: REVIEW_SECTION_SCHEMA });
      const source = JSON.parse(String(payload.messages[0]!.content));
      if (source.document === "offerLetter")
        return reply([
          {
            ...base,
            category: "employment",
            benefit: "Job",
            field: "salary",
            label: "Salary",
            value: 82000,
            unit: "dollars",
            evidence: [{ document: "offerLetter", page: 1, quote: offer }],
          },
        ]);
      return reply([
        { ...base, evidence: [{ document: "benefitsGuide", page: 3, quote: guide }] },
        {
          ...base,
          field: "deductible",
          label: "Deductible",
          value: 700,
          unit: "dollars",
          evidence: [{ document: "benefitsGuide", page: 3, quote: guide }],
        },
        {
          ...base,
          benefit: "HDHP",
          value: "HDHP",
          evidence: [{ document: "benefitsGuide", page: 3, quote: guide }],
        },
      ]);
    });
    const response = await handleDecodeOffer(
      post(
        buildOfferDocumentText({
          offerLetter: offer,
          benefitsGuide: guide,
          coverage: "self",
          reviewVersion: 1,
          sourcePages: {
            offerLetter: [{ page: 1, start: 0, end: offer.length }],
            benefitsGuide: [{ page: 3, start: 0, end: guide.length }],
          },
        }),
      ),
      { apiKey: "test-key" },
    );
    expect(response.status).toBe(200);
    const result = validateExtractResult(await response.json())!;
    expect(result.fields.salary).toEqual({ source: "letter", value: 82000 });
    expect(result.fields.healthPlans.source).toBe("missing");
    expect(
      result.review!.terms.filter((t) => t.category === "medical" && t.field === "name"),
    ).toHaveLength(2);
    expect(result.review!.terms.find((t) => t.field === "deductible")!.evidence[0]!.page).toBe(3);
  });

  it("keeps the full long-document inventory, detects late conflicts, and limits concurrency", async () => {
    const seen: string[] = [];
    let active = 0;
    let peak = 0;
    const guide =
      Array.from(
        { length: 20 },
        (_, i) => `BENEFIT PAGE ${i + 1}\n${"General policy. ".repeat(300)}\n`,
      ).join("\n") + "FINAL HRA DEPOSIT $250.";
    vi.mocked(generateMessage).mockImplementation(async (payload) => {
      const data = JSON.parse(String(payload.messages[0]!.content));
      const source = String(data.sourceText);
      seen.push(source);
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      return reply(
        source.includes("FINAL HRA")
          ? [
              {
                ...base,
                category: "hra",
                field: "deposit",
                value: 250,
                unit: "dollars",
                evidence: [
                  { document: "benefitsGuide", page: null, quote: "FINAL HRA DEPOSIT $250." },
                ],
              },
            ]
          : [],
      );
    });
    const response = await handleDecodeOffer(
      post(
        buildOfferDocumentText({
          offerLetter: "Job offer",
          benefitsGuide: guide,
          coverage: "self",
          reviewVersion: 1,
        }),
      ),
      { apiKey: "test-key" },
    );
    expect(response.status).toBe(200);
    expect(seen.join("\n")).toContain("FINAL HRA DEPOSIT $250.");
    expect(peak).toBeLessThanOrEqual(3);
    expect(
      (await response.json()).review.terms.find((t: SourceTerm) => t.category === "hra").value,
    ).toBe(250);
  });

  it("rejects incomplete checklist responses rather than claiming a complete read", async () => {
    vi.mocked(generateMessage).mockResolvedValue({
      stop_reason: "tool_use",
      content: [
        {
          type: "tool_use",
          name: "answer",
          id: "x",
          input: { checkedCategories: ["medical"], terms: [] },
        },
      ],
    } as never);
    const res = await handleDecodeOffer(
      post(
        buildOfferDocumentText({
          offerLetter: "Offer",
          benefitsGuide: "",
          coverage: "self",
          reviewVersion: 1,
        }),
      ),
      { apiKey: "test-key" },
    );
    expect(res.status).toBe(502);
  });
});
