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
const cases = corpus.cases.filter((c) => includeHeldOut || !c.heldOut);
for (const c of cases) {
  if (!c.id || !c.offerLetter || !c.benefitsGuide || !Array.isArray(c.expectedTerms))
    throw new Error("Malformed evaluation case");
}
if (dryRun) {
  console.log(
    `${cases.length} frozen scenarios ready (${includeHeldOut ? "including" : "excluding"} held-out scenario). No model calls made.`,
  );
  process.exit(0);
}
const settings = { ...process.env };
const local = path.join(root, ".env.local");
if (existsSync(local))
  for (const line of readFileSync(local, "utf8").split(/\r?\n/)) {
    const match = line.match(
      /^\s*(VITE_SUPABASE_URL|VITE_SUPABASE_PUBLISHABLE_KEY|VITE_SUPABASE_ANON_KEY)\s*=\s*(.*?)\s*$/,
    );
    if (match && !settings[match[1]]) settings[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
const url = settings.VITE_SUPABASE_URL?.replace(/\/+$/, "");
const key = settings.VITE_SUPABASE_PUBLISHABLE_KEY || settings.VITE_SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error(
    "Live evaluation requires VITE_SUPABASE_URL and a public publishable key, plus the deployed batch-one reader. Use --dry-run to inspect the corpus without them.",
  );
  process.exit(1);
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
  });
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
  if (!response.ok) {
    console.error(`${c.id}: reader returned HTTP ${response.status}`);
    failures++;
    continue;
  }
  const result = await response.json();
  if (result.review?.version !== 1 || !Array.isArray(result.review.terms)) {
    console.error(`${c.id}: expanded reader is not deployed; no generalization score reported.`);
    failures++;
    continue;
  }
  const terms = result.review.terms;
  const missing = [];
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
