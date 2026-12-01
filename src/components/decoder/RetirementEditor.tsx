import { useId, type ReactNode } from "react";
import { blankContribution, retirementKey, type RetirementComponentDraft } from "./retirementDraft";

const control = "mt-1 h-10 w-full min-w-0 border border-ink bg-stub px-2";
const button = "min-h-10 border border-ink bg-stub px-3 text-sm font-semibold";
function Field({
  label,
  value,
  onChange,
  options,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options?: [string, string][] | undefined;
  error?: string | undefined;
}) {
  const id = useId();
  const props = {
    id,
    value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      onChange(e.target.value),
    className: control,
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": error ? `${id}-error` : undefined,
  };
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      {options ? (
        <select {...props}>
          {options.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      ) : (
        <input {...props} type="text" />
      )}
      {error ? (
        <p id={`${id}-error`} className="m-0 mt-1 text-xs text-correction">
          {error}
        </p>
      ) : null}
    </div>
  );
}
function Grid({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
}

export function RetirementEditor({
  components,
  step,
  errors,
  onChange,
  onStep,
}: {
  components: RetirementComponentDraft[];
  step: string;
  errors: Record<string, string>;
  onChange: (c: RetirementComponentDraft[]) => void;
  onStep: (v: string) => void;
}) {
  const update = (id: string, patch: Partial<RetirementComponentDraft>) =>
    onChange(components.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  return (
    <div className="min-w-0 space-y-4 sm:col-span-2">
      <p className="m-0 text-sm">
        List every employer contribution separately. Only confirmed, eligible fixed funding and
        earned matches count toward the 15% baseline target. Discretionary funding stays a range.
      </p>
      <Field
        label="Payroll contribution increment (percentage points)"
        value={step}
        onChange={onStep}
        error={errors["contributionStepPct"]}
      />
      <p className="m-0 text-xs text-ink-soft">
        0.01% is an illustrative increment. Check whether your payroll system requires whole
        percentages.
      </p>
      {!components.length ? (
        <p className="text-sm">No employer retirement contributions entered.</p>
      ) : null}
      {components.map((c) => {
        const patch = (p: Partial<RetirementComponentDraft>) => update(c.id, p);
        const field = (
          key: keyof RetirementComponentDraft,
          label: string,
          options?: [string, string][],
        ) => (
          <Field
            label={label}
            value={String(c[key])}
            onChange={(v) => patch({ [key]: v })}
            options={options}
            error={errors[`retirement.${c.id}.${key}`]}
          />
        );
        const ruleError = errors[`retirement.${c.id}.rules`];
        return (
          <fieldset
            key={c.id}
            className="min-w-0 space-y-3 border border-ink-soft p-3"
            aria-label={c.name}
          >
            <legend className="max-w-full px-1 text-sm font-semibold">
              {c.name || "Employer contribution"}
            </legend>
            <Grid>
              {field("name", "Contribution name")}
              {field("kind", "Contribution type", [
                ["fixed", "Fixed"],
                ["match", "Match"],
                ["discretionary", "Discretionary range"],
              ])}
              {field("basis", "Compensation basis", [
                ["salary", "Modeled base salary"],
                ["eligible", "Confirmed eligible compensation"],
              ])}
              {c.basis === "eligible"
                ? field(
                    "eligibleCompensation",
                    "Annual eligible compensation ($; blank if unknown)",
                  )
                : null}
              {field("eligibility", "Eligibility for this annual estimate", [
                ["unknown", "Not yet confirmed"],
                ["eligible", "Eligible for the full annual contribution"],
                ["ineligible", "Not eligible — $0 contribution"],
              ])}
            </Grid>
            {c.sourceTermIds.length ? (
              <p className="m-0 text-xs text-ink-soft">
                Prefilled from the source terms above. Check the basis, amounts, eligibility, and
                vesting for this contribution.
              </p>
            ) : null}
            {field("condition", "Plan conditions to verify")}
            {c.kind === "fixed" ? (
              <Grid>
                {field("ratePct", "Fixed contribution (% of compensation)")}
                {field("annualDollars", "Additional fixed annual dollars ($)")}
                {field("threshold", "Additional contribution above", [
                  ["none", "No additional rate"],
                  ["social_security", "2026 Social Security wage base"],
                  ["amount", "Confirmed dollar threshold"],
                ])}
                {c.threshold !== "none"
                  ? field("additionalRatePct", "Additional rate above threshold (%)")
                  : null}
                {c.threshold === "amount"
                  ? field("thresholdAmount", "Threshold ($; blank if unknown)")
                  : null}
              </Grid>
            ) : null}
            {c.kind === "match" ? (
              <div className="space-y-3">
                <p className="m-0 text-xs">
                  Cumulative tiers: 100% through 3%, then 50% through 5% means 100% of the first 3%
                  and 50% of the next 2%.
                </p>
                {c.tiers.map((t, i) => (
                  <div key={t.key} className="space-y-2">
                    <Grid>
                      <Field
                        label={`Tier ${i + 1} match rate (%)`}
                        value={t.ratePct}
                        onChange={(ratePct) =>
                          patch({
                            tiers: c.tiers.map((x) =>
                              x.key === t.key ? { ...x, ratePct, rateExact: undefined } : x,
                            ),
                          })
                        }
                      />
                      <Field
                        label={`Tier ${i + 1} cumulative pay limit (%)`}
                        value={t.upToPct}
                        onChange={(upToPct) =>
                          patch({
                            tiers: c.tiers.map((x) => (x.key === t.key ? { ...x, upToPct } : x)),
                          })
                        }
                      />
                    </Grid>
                    <button
                      type="button"
                      className={button}
                      onClick={() => patch({ tiers: c.tiers.filter((x) => x.key !== t.key) })}
                    >
                      Remove tier {i + 1}
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className={button}
                  onClick={() =>
                    patch({
                      tiers: [...c.tiers, { key: retirementKey(), ratePct: "100", upToPct: "" }],
                    })
                  }
                >
                  Add match tier
                </button>
                {errors[`retirement.${c.id}.tiers`] ? (
                  <p role="alert" className="text-sm text-correction">
                    {errors[`retirement.${c.id}.tiers`]}
                  </p>
                ) : null}
              </div>
            ) : null}
            {c.kind === "discretionary" ? (
              <Grid>
                {field("rangeUnit", "Range units", [
                  ["", "Confirm the units"],
                  ["percent", "Percent of compensation"],
                  ["dollars", "Annual dollars"],
                ])}
                {field("min", "Discretionary minimum")}
                {field("max", "Discretionary maximum")}
              </Grid>
            ) : null}
            <details>
              <summary className="cursor-pointer text-sm font-semibold">
                Vesting and prior service
              </summary>
              <div className="mt-3 space-y-3">
                <Grid>
                  {field("vestingType", "Vesting schedule", [
                    ["", "Unknown — confirm with plan"],
                    ["immediate", "Immediate"],
                    ["cliff", "Cliff"],
                    ["graded", "Graded steps"],
                  ])}
                  {c.vestingType === "cliff"
                    ? field("cliffYears", "Years until fully vested")
                    : null}
                </Grid>
                {c.vestingType === "graded" ? (
                  <div className="space-y-3">
                    {c.steps.map((s, i) => (
                      <div key={s.key} className="space-y-2">
                        <Grid>
                          <Field
                            label={`Step ${i + 1} service year`}
                            value={s.year}
                            onChange={(year) =>
                              patch({
                                steps: c.steps.map((x) => (x.key === s.key ? { ...x, year } : x)),
                              })
                            }
                          />
                          <Field
                            label={`Step ${i + 1} vested (%)`}
                            value={s.pct}
                            onChange={(pct) =>
                              patch({
                                steps: c.steps.map((x) => (x.key === s.key ? { ...x, pct } : x)),
                              })
                            }
                          />
                        </Grid>
                        <button
                          type="button"
                          className={button}
                          onClick={() => patch({ steps: c.steps.filter((x) => x.key !== s.key) })}
                        >
                          Remove step {i + 1}
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className={button}
                      onClick={() =>
                        patch({ steps: [...c.steps, { key: retirementKey(), year: "", pct: "" }] })
                      }
                    >
                      Add vesting step
                    </button>
                  </div>
                ) : null}
                <Grid>
                  {field("historyMode", "Service history", [
                    ["unknown", "Not yet confirmed"],
                    ["new", "New hire — no prior service or balance"],
                    ["rehire", "Rehire / prior service"],
                  ])}
                  {field("futureService", "Future years in this projection", [
                    ["qualifies", "Each year qualifies for vesting credit"],
                    ["does_not_qualify", "No additional vesting credit"],
                    ["unknown", "Qualification unknown"],
                  ])}
                  {c.historyMode === "rehire" ? (
                    <>
                      {field("priorVestedPct", "Prior vested % (blank if unknown)")}
                      {field("creditedServiceYears", "Credited service years (blank if unknown)")}
                      {field("priorEmployerBalance", "Prior employer-funded balance ($; optional)")}
                      {field(
                        "priorAppliesToNewMoney",
                        "Prior vesting applies to new contributions",
                        [
                          ["unknown", "Not yet confirmed"],
                          ["yes", "Yes"],
                          ["no", "No — new money restarts vesting"],
                        ],
                      )}
                    </>
                  ) : null}
                </Grid>
                <p className="m-0 text-xs text-ink-soft">
                  Confirm service-hour and rehire rules with your plan. Prior vested percentage does
                  not establish credited service. Leaving a history field blank keeps its effect
                  unknown.
                </p>
              </div>
            </details>
            {ruleError ? (
              <p role="alert" className="text-sm text-correction">
                {ruleError}
              </p>
            ) : null}
            <button
              type="button"
              className={button}
              onClick={() => onChange(components.filter((x) => x.id !== c.id))}
            >
              Remove {c.name || "contribution"}
            </button>
          </fieldset>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {(["fixed", "match", "discretionary"] as const).map((kind) => (
          <button
            type="button"
            key={kind}
            className={button}
            onClick={() => onChange([...components, blankContribution(kind)])}
          >
            Add {kind === "discretionary" ? "discretionary range" : `${kind} contribution`}
          </button>
        ))}
      </div>
    </div>
  );
}
