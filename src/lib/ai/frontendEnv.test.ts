import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { transformWithOxc } from "vite";
import { getAIClient, HttpAIClient, type AIEnv } from "./index";

describe("published visitor AI connection", () => {
  it("connects the reader when production replaces settings and empties import.meta.env", async () => {
    const source = readFileSync("src/lib/ai/frontendEnv.ts", "utf8");
    const { code } = await transformWithOxc(source, "frontendEnv.ts", {
      define: {
        "import.meta.env.VITE_SUPABASE_URL": JSON.stringify("https://reader.example.com"),
        "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify("public-visitor-key"),
        "import.meta.env": "{}",
      },
    });
    const execute = new Function(
      `${code.replace(/export\s*\{[^}]*\};?/g, "").replace(/\bexport\s+/g, "")}\nreturn frontendAIEnv();`,
    );
    const env: AIEnv = execute();
    const client = getAIClient(env);
    expect(client).toBeInstanceOf(HttpAIClient);
    if (!(client instanceof HttpAIClient)) throw new Error("Published reader is disconnected");
    expect(client.config).toEqual({
      supabaseUrl: "https://reader.example.com",
      publishableKey: "public-visitor-key",
    });
  });
});
