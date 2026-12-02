// Live-model evaluation uses fictional documents and the existing no-login Lovable endpoint.
// --dry-run validates the frozen corpus without network requests or AI credits.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const corpus = JSON.parse(
  readFileSync(path.join(root, "harness/fixtures/reader-evaluation.json"), "utf8"),
);
const dryRun = process.argv.includes("--dry-run");
const includeHeldOut = process.argv.includes("--include-held-out");
const probe = process.argv.includes("--probe");
const long = process.argv.includes("--long");
const cases = corpus.cases
  .filter((c) => includeHeldOut || !c.heldOut)
  .map((c) => {
    if (!long) return c;
    // A length/last-section benchmark. The frozen facts remain intact, not tuned to a private guide.
    const background = Array.from(
      { length: 1800 },
      (_, i) =>
        `Handbook background ${i + 1}: This fictional company describes its history, office facilities and general team activities.\n`,
    ).join("");
    return {
      ...c,
      id: `${c.id}-long`,
      benefitsGuide:
        background.slice(0, Math.max(0, 100000 - c.benefitsGuide.length)) +
        "\nFINAL BENEFITS SECTION\n" +
        c.benefitsGuide,
    };
  });
for (const c of cases) {
  if (!c.id || !c.offerLetter || !c.benefitsGuide || !Array.isArray(c.expectedTerms))
    throw new Error("Malformed evaluation case");
}
if (dryRun) {
  console.log(
    `${cases.length} frozen scenarios ready (${includeHeldOut ? "including" : "excluding"} held-out scenario). No model calls made.`,
  );
  if (long)
    console.log(
      "Long variants place the frozen benefits at the end of approximately 100,000 guide characters; this checks length and final-section recall, not real-guide density.",
    );
  process.exit(0);
}
const settings = { ...process.env };
for (const name of [".env.local", ".env"]) {
  const file = path.join(root, name);
  if (existsSync(file))
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const match = line.match(
        /^\s*(VITE_SUPABASE_URL|VITE_SUPABASE_PUBLISHABLE_KEY|VITE_SUPABASE_ANON_KEY)\s*=\s*(.*?)\s*$/,
      );
      if (match && !settings[match[1]]) settings[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
    }
}
const url = settings.VITE_SUPABASE_URL?.replace(/\/+$/, "");
const key = settings.VITE_SUPABASE_PUBLISHABLE_KEY || settings.VITE_SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error(
    "Live evaluation requires VITE_SUPABASE_URL and a public publishable key, plus the deployed batch-one reader. Use --dry-run to inspect the corpus without them.",
  );
  process.exit(1);
}
const safeHeader = (response, name) => {
  const value = response.headers.get(name);
  return value && /^[A-Za-z0-9._-]{1,80}$/.test(value) ? value : "unavailable";
};
async function read(text, id) {
  const started = Date.now();
  try {
    const response = await fetch(`${url}/functions/v1/decode-offer`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        ...(!key.startsWith("sb_publishable_") ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(145000),
    });
    console.log(
      `${id}: ${Date.now() - started} ms; reader ${safeHeader(response, "X-Offer-Reader-Version")}; reference ${safeHeader(response, "X-Offer-Reader-Request")}`,
    );
    return response;
  } catch {
    console.error(
      `${id}: request failed or timed out after ${Date.now() - started} ms; no source text or credentials logged.`,
    );
    return null;
  }
}
if (probe) {
  const response = await read("", "deployment-probe");
  const versionSource = readFileSync(
    path.join(root, "supabase/functions/_shared/readerDiagnostics.ts"),
    "utf8",
  );
  const expectedVersion = versionSource.match(/READER_VERSION = "([^"]+)"/)?.[1];
  const current =
    response?.status === 400 &&
    expectedVersion &&
    safeHeader(response, "X-Offer-Reader-Version") === expectedVersion;
  console.log(
    current
      ? "Reviewed reader version confirmed without a model call. Extraction quality still needs evaluation."
      : "The reviewed reader version could not be confirmed. No model call was requested.",
  );
  process.exit(current ? 0 : 1);
}
const canonical = (v) =>
  Array.isArray(v)
    ? `[${v.map(canonical).join(",")}]`
    : v && typeof v === "object"
      ? `{${Object.keys(v)
          .sort()
          .map((k) => `${k}:${canonical(v[k])}`)
          .join(",")}}`
      : JSON.stringify(v);
const equal = (a, b) =>
  typeof a === "number" && typeof b === "number"
    ? Math.abs(a - b) < 1e-6
    : canonical(a) === canonical(b);
let failures = 0;
for (const c of cases) {
  const text = JSON.stringify({
    kind: "offer-decoder-documents-v1",
    coverage: c.coverage,
    offerLetter: c.offerLetter,
    benefitsGuide: c.benefitsGuide,
    reviewVersion: 1,
    allowPlanIdentityReview: true,
  });
  const response = await read(text, c.id);
  if (!response?.ok) {
    if (response) console.error(`${c.id}: reader returned HTTP ${response.status}`);
    failures++;
    continue;
  }
  let result;
  try {
    result = await response.json();
  } catch {
    console.error(`${c.id}: invalid JSON response; no response body logged.`);
    failures++;
    continue;
  }
  if (result.review?.version !== 1 || !Array.isArray(result.review.terms)) {
    console.error(`${c.id}: expanded reader is not deployed; no generalization score reported.`);
    failures++;
    continue;
  }
  const terms = result.review.terms;
  const missing = [];
  if (result.review.medicalPlanIdentity)
    missing.push("medical plan identities require manual review");
  for (const expected of c.expectedTerms)
    if (
      !terms.some(
        (t) =>
          t.category === expected.category &&
          t.field === expected.field &&
          t.status === "found" &&
          equal(t.value, expected.value) &&
          (expected.year === undefined || t.context.year === expected.year) &&
          (!expected.hasCondition || !!t.context.condition) &&
          t.evidence?.length,
      )
    )
      missing.push(`${expected.category}.${expected.field}`);
  const names = terms.filter((t) => t.category === "medical").map((t) => t.benefit.toLowerCase());
  for (const name of c.expectedPlans)
    if (!names.some((n) => n.includes(name.toLowerCase()))) missing.push("medical plan inventory");
  for (const name of c.notMedical)
    if (names.some((n) => n.includes(name.toLowerCase())))
      missing.push("dental/medical classification");
  for (const field of c.missingProjectionFields ?? [])
    if (result.fields?.[field]?.source !== "missing") missing.push(`unknown ${field} was guessed`);
  if (missing.length) {
    failures++;
    console.error(`${c.id}: FAILED ${[...new Set(missing)].join(", ")}`);
  } else
    console.log(`${c.id}: passed ${c.expectedTerms.length} expected terms and inventory checks`);
}
console.log(
  `${cases.length - failures}/${cases.length} scenarios passed. This corpus is a bounded evaluation, not a claim of universal extraction accuracy.`,
);
process.exit(failures ? 1 : 0);
