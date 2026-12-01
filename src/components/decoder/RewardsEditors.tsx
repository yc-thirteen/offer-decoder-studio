import { useState } from "react";
import { blankBonus, type BonusDraft, type DefaultsDraft } from "./rewardsDraft";
import { RuleField } from "./RuleField";
const button = "min-h-10 border border-ink bg-stub px-3 text-sm font-semibold";
const eligibility: [string, string][] = [
  ["unknown", "Not confirmed"],
  ["eligible", "Eligible"],
  ["ineligible", "Not eligible"],
];
const tri: [string, string][] = [
  ["unknown", "Not confirmed"],
  ["yes", "Yes"],
  ["no", "No"],
];
const bool = (v: boolean | null) => (v === null ? "unknown" : v ? "yes" : "no");
const readBool = (v: string) => (v === "unknown" ? null : v === "yes");
export function BonusEditor({
  bonuses,
  employers,
  errors,
  onChange,
}: {
  bonuses: BonusDraft[];
  employers: { id: string; name: string; kind: string }[];
  errors: Record<string, string>;
  onChange: (b: BonusDraft[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const hasErrors = Object.keys(errors).some((k) => k.startsWith("bonus"));
  const update = (id: string, patch: Partial<BonusDraft>) =>
    onChange(bonuses.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  return (
    <details
      open={hasErrors || undefined}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="mt-6 border-t-2 border-ink pt-4"
    >
      <summary className="cursor-pointer font-semibold">Bonuses</summary>
      {open || hasErrors ? (
        <div className="mt-3 space-y-4">
          <p className="m-0 text-sm">
            Keep each award separate. Annual targets are at risk unless explicitly guaranteed. The
            joining-payment comparison adds selected one-time bonuses once; regular monthly spending
            money excludes bonus cash.
          </p>
          {bonuses.map((b) => {
            const patch = (p: Partial<BonusDraft>) => update(b.id, p);
            const field = (key: keyof BonusDraft, label: string, options?: [string, string][]) => (
              <RuleField
                label={label}
                value={String(b[key])}
                onChange={(v) => patch({ [key]: v })}
                options={options}
                error={errors[`bonus.${b.id}.${key}`]}
              />
            );
            return (
              <fieldset
                key={b.id}
                className="min-w-0 space-y-3 border border-ink-soft p-3"
                aria-label={b.name}
              >
                <legend className="max-w-full px-1 text-sm font-semibold">
                  {b.name || "Bonus"}
                </legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {field("name", "Bonus name")}
                  {field("kind", "Bonus frequency", [
                    ["signing", "Joining payment"],
                    ["recurring", "Annual award"],
                  ])}
                  {field("amount", "Bonus amount")}
                  {field("unit", "Bonus amount units", [
                    ["dollars", "Dollars"],
                    ["percent", "% of base salary"],
                  ])}
                  {field("certainty", "Bonus guarantee", [
                    ["unknown", "Not confirmed"],
                    ["guaranteed", "Guaranteed"],
                    ["at_risk", "Discretionary / at risk"],
                  ])}
                  {field("eligibility", "Eligibility for this award", eligibility)}
                  {field("award", "Award / performance year (source label)")}
                  {field("paymentTiming", "When it is paid")}
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={b.included}
                    onChange={(e) => patch({ included: e.target.checked })}
                  />
                  Include this award in the applicable comparison
                  {b.certainty === "at_risk" ? " (at risk)" : ""}
                </label>
                <p className="m-0 text-xs text-ink-soft">
                  Different performance years are not interchangeable. Select only the annual award
                  you want to illustrate.
                </p>
                <details>
                  <summary className="cursor-pointer text-sm font-semibold">
                    Conditions and retirement contributions
                  </summary>
                  <div className="mt-3 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      {field("condition", "Payment and eligibility conditions")}
                      {field("repayment", "Repayment / clawback terms")}
                      <RuleField
                        label="Bonus eligible for employee 401(k) contributions"
                        value={bool(b.employeeEligible)}
                        options={tri}
                        onChange={(v) => patch({ employeeEligible: readBool(v) })}
                      />
                      {field("employeePct", "Your elected bonus 401(k) contribution (%)")}
                      {field("defaultTiming", "Bonus payment relative to auto-enrollment", [
                        ["unknown", "Not confirmed"],
                        ["before_enrollment", "Before enrollment begins"],
                        ["after_enrollment", "After enrollment begins"],
                      ])}
                    </div>
                    <p className="m-0 text-xs text-ink-soft">
                      The employer-default comparison uses 0% before automatic enrollment. Your
                      elected bonus rate is separate from your salary rate. Confirm each employer
                      contribution's bonus rules below; annual eligible compensation in the
                      retirement editor excludes these modeled bonuses.
                    </p>
                    {employers.map((c) => {
                      const rule = b.employerRules[c.id] ?? {
                        eligibility: "unknown" as const,
                        matchMethod: "unknown" as const,
                      };
                      return (
                        <div
                          key={c.id}
                          className="grid gap-3 border-t border-ink-soft pt-3 sm:grid-cols-2"
                        >
                          <RuleField
                            label={`${c.name}: bonus eligible`}
                            value={rule.eligibility}
                            options={eligibility}
                            onChange={(v) =>
                              patch({
                                employerRules: {
                                  ...b.employerRules,
                                  [c.id]: { ...rule, eligibility: v as typeof rule.eligibility },
                                },
                              })
                            }
                          />
                          {c.kind === "match" ? (
                            <RuleField
                              label={`${c.name}: bonus matching method`}
                              value={rule.matchMethod}
                              options={[
                                ["unknown", "Not confirmed"],
                                ["separate", "Each bonus payment"],
                                ["annual_true_up", "Annual true-up"],
                              ]}
                              onChange={(v) =>
                                patch({
                                  employerRules: {
                                    ...b.employerRules,
                                    [c.id]: { ...rule, matchMethod: v as typeof rule.matchMethod },
                                  },
                                })
                              }
                            />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </details>
                <button
                  type="button"
                  className={button}
                  onClick={() => onChange(bonuses.filter((x) => x.id !== b.id))}
                >
                  Remove {b.name || "bonus"}
                </button>
              </fieldset>
            );
          })}
          {errors["bonuses"] ? (
            <p role="alert" className="text-sm text-correction">
              {errors["bonuses"]}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              onClick={() => onChange([...bonuses, blankBonus("signing")])}
            >
              Add signing bonus
            </button>
            <button
              type="button"
              className={button}
              onClick={() => onChange([...bonuses, blankBonus("recurring")])}
            >
              Add recurring bonus
            </button>
          </div>
        </div>
      ) : null}
    </details>
  );
}
export function DefaultsEditor({
  value: d,
  errors,
  onChange,
}: {
  value: DefaultsDraft;
  errors: Record<string, string>;
  onChange: (d: DefaultsDraft) => void;
}) {
  const [open, setOpen] = useState(false);
  const hasErrors = Object.keys(errors).some((k) => k.startsWith("defaults."));
  const field = (key: keyof DefaultsDraft, label: string, options?: [string, string][]) => (
    <RuleField
      label={label}
      value={String(d[key])}
      options={options}
      error={errors[`defaults.${key}`]}
      onChange={(v) => onChange({ ...d, [key]: v })}
    />
  );
  return (
    <details
      open={hasErrors || undefined}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="mt-6 border-t-2 border-ink pt-4"
    >
      <summary className="cursor-pointer font-semibold">What happens if I do nothing?</summary>
      {open || hasErrors ? (
        <div className="mt-3 space-y-3">
          <p className="m-0 text-sm">
            Confirm the no-action elections separately from what you would choose. Annual totals
            show ongoing settings; waiting periods are callouts.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {field("medical", "No-action medical election", [
              ["unknown", "Not confirmed"],
              ["plan", "Default plan above"],
              ["waived", "Medical coverage waived"],
            ])}
            {d.medical === "waived"
              ? field("outsideCoverage", "Coverage if employer medical is waived", [
                  ["unknown", "Not confirmed"],
                  ["uninsured", "No other insurance"],
                  ["other", "Covered elsewhere"],
                ])
              : null}
            {d.medical === "waived" && d.outsideCoverage === "other"
              ? field("outsideAnnualCost", "Outside premiums plus expected bills ($/year)")
              : null}
            <RuleField
              label="Employer HSA deposit requires active election"
              value={bool(d.hsaElectionRequired)}
              options={tri}
              onChange={(v) => onChange({ ...d, hsaElectionRequired: readBool(v) })}
            />
            <RuleField
              label="HSA active if I make no election"
              value={bool(d.hsaActive)}
              options={tri}
              onChange={(v) => onChange({ ...d, hsaActive: readBool(v) })}
            />
            {field("retirementEnrollment", "No-action retirement enrollment", [
              ["unknown", "Not confirmed"],
              ["automatic", "Auto-enrolled at rate above"],
              ["none", "No enrollment"],
            ])}
            {d.retirementEnrollment === "automatic"
              ? field("retirementDelay", "Wait before auto-enrollment (e.g. 45 days)")
              : null}
            {field("coverageDelay", "Medical coverage begins (relative rule)")}
            {field("dental", "Dental default", [
              ["unknown", "Not confirmed"],
              ["enrolled", "Enrolled"],
              ["waived", "Waived"],
            ])}
            {field("vision", "Vision default", [
              ["unknown", "Not confirmed"],
              ["enrolled", "Enrolled"],
              ["waived", "Waived"],
            ])}
          </div>
          <p className="m-0 text-xs text-ink-soft">
            Waived medical coverage has no employer premium or HSA deposit. Without other insurance,
            modeled medical spending is self-pay with no insurance cap. Unknown outside costs keep
            the comparison incomplete.
          </p>
        </div>
      ) : null}
    </details>
  );
}
