import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EXTRACT_FIELD_KEYS,
  HttpAIClient,
  MockAIClient,
  aiConfigFromEnv,
  getAIClient,
  type ExtractedFields,
} from "./index";

const URL = "https://example-ref.supabase.co";
afterEach(() => vi.unstubAllEnvs());

describe("getAIClient", () => {
  it("returns the mock client with no env vars", () => {
    const c = getAIClient({});
    expect(c).toBeInstanceOf(MockAIClient);
    expect(c.kind).toBe("mock");
  });

  it("returns the mock client in the test environment (no Cloud vars set)", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "");
    expect(getAIClient().kind).toBe("mock");
  });

  it("connects both visitor AI features using the default frontend settings", () => {
    vi.stubEnv("VITE_SUPABASE_URL", URL);
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "public-visitor-key");
    const client = getAIClient();
    expect(client).toBeInstanceOf(HttpAIClient);
    if (!(client instanceof HttpAIClient)) throw new Error("Visitor AI is not connected");
    expect(client.config).toEqual({ supabaseUrl: URL, publishableKey: "public-visitor-key" });
    expect(typeof client.extractOffer).toBe("function");
    expect(typeof client.explainStub).toBe("function");
  });

  it("needs both the URL and a key", () => {
    expect(getAIClient({ VITE_SUPABASE_URL: URL }).kind).toBe("mock");
    expect(getAIClient({ VITE_SUPABASE_PUBLISHABLE_KEY: "pk" }).kind).toBe("mock");
    expect(getAIClient({ VITE_SUPABASE_URL: "  ", VITE_SUPABASE_PUBLISHABLE_KEY: "pk" }).kind).toBe(
      "mock",
    );
  });

  it("returns the HTTP client with the URL and publishable key", () => {
    const c = getAIClient({ VITE_SUPABASE_URL: URL, VITE_SUPABASE_PUBLISHABLE_KEY: "pk" });
    expect(c).toBeInstanceOf(HttpAIClient);
    expect((c as HttpAIClient).config).toEqual({ supabaseUrl: URL, publishableKey: "pk" });
  });

  it("accepts the anon key name and prefers the publishable key", () => {
    expect(aiConfigFromEnv({ VITE_SUPABASE_URL: URL, VITE_SUPABASE_ANON_KEY: "anon" })).toEqual({
      supabaseUrl: URL,
      publishableKey: "anon",
    });
    expect(
      aiConfigFromEnv({
        VITE_SUPABASE_URL: URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: "pk",
        VITE_SUPABASE_ANON_KEY: "anon",
      })?.publishableKey,
    ).toBe("pk");
  });

  it("trims whitespace and trailing slashes from the URL", () => {
    expect(
      aiConfigFromEnv({ VITE_SUPABASE_URL: ` ${URL}// `, VITE_SUPABASE_PUBLISHABLE_KEY: " pk " }),
    ).toEqual({ supabaseUrl: URL, publishableKey: "pk" });
  });

  it("ignores non-string env values", () => {
    expect(
      aiConfigFromEnv({ VITE_SUPABASE_URL: true, VITE_SUPABASE_PUBLISHABLE_KEY: "pk" }),
    ).toBeNull();
  });
});

describe("AI types", () => {
  it("lists every extractable Offer field once", () => {
    expect(new Set(EXTRACT_FIELD_KEYS).size).toBe(EXTRACT_FIELD_KEYS.length);
    // Type-level check: a record keyed by EXTRACT_FIELD_KEYS satisfies ExtractedFields.
    const all = Object.fromEntries(
      EXTRACT_FIELD_KEYS.map((k) => [k, { source: "missing", value: null, note: `No ${k}.` }]),
    ) as unknown as ExtractedFields;
    expect(Object.keys(all).sort()).toEqual([...EXTRACT_FIELD_KEYS].sort());
    expect(all.salary.source).toBe("missing");
    expect(all.salary.value).toBeNull();
  });
});
