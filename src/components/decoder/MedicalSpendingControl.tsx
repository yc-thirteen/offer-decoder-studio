import { useEffect, useId, useRef, useState } from "react";
import { MEDICAL_SCENARIOS } from "@/lib/engine";
import { useDecoder } from "@/state/DecoderContext";
import { groupDigits, parseDollars } from "./profileFormat";

/** Both placements edit the same annual amount, never a second scenario calculator. */
export function MedicalSpendingControl({ placement }: { placement: "profile" | "comparison" }) {
  const { state, dispatch } = useDecoder();
  const value = state.profile.expectedMedicalSpend;
  const [draft, setDraft] = useState(() => groupDigits(value));
  const [invalid, setInvalid] = useState(false);
  const [custom, setCustom] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  useEffect(() => {
    setDraft((text) => (parseDollars(text) === value ? text : groupDigits(value)));
    setInvalid(false);
    setCustom(false);
  }, [value, state.sampleId, state.profile.coverage]);
  const set = (expectedMedicalSpend: number) =>
    dispatch({ type: "setProfile", patch: { expectedMedicalSpend } });
  const preset = MEDICAL_SCENARIOS.find((s) => s.spend === value);
  return (
    <div
      className={`min-w-0 max-w-full ${placement === "profile" ? "w-full sm:w-[26rem]" : ""}`}
      data-medical-control={placement}
    >
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 max-w-full">
          <label htmlFor={`${id}-preset`} className="block text-xs text-ink-soft">
            {placement === "profile"
              ? "Medical spending scenario"
              : "Compare a medical spending scenario"}
          </label>
          <select
            id={`${id}-preset`}
            className="h-10 max-w-full border border-ink bg-stub px-2"
            aria-describedby={`${id}-note`}
            value={custom ? "custom" : (preset?.id ?? "custom")}
            onChange={(e) => {
              const scenario = MEDICAL_SCENARIOS.find((s) => s.id === e.target.value);
              setInvalid(false);
              if (scenario) {
                setCustom(false);
                setDraft(groupDigits(scenario.spend));
                set(scenario.spend);
              } else {
                setCustom(true);
                input.current?.focus();
                input.current?.select();
              }
            }}
          >
            {MEDICAL_SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label} (${groupDigits(s.spend)})
              </option>
            ))}
            <option value="custom">Custom amount</option>
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-amount`} className="block text-xs text-ink-soft">
            {placement === "profile"
              ? "Medical spending this year"
              : "Comparison medical spending this year"}
          </label>
          <div
            className={`flex h-10 w-36 items-center border bg-stub ${invalid ? "border-correction border-b-2" : "border-ink"}`}
          >
            <span aria-hidden="true" className="pl-2 text-carbon">
              $
            </span>
            <input
              ref={input}
              id={`${id}-amount`}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={draft}
              className="amount h-full w-full min-w-0 border-0 bg-transparent px-2"
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? `${id}-error` : `${id}-note`}
              onChange={(e) => {
                const text = e.target.value;
                setDraft(text);
                setCustom(true);
                const n = parseDollars(text);
                setInvalid(n === null);
                if (n !== null && n !== value) set(n);
              }}
              onBlur={() => {
                const n = parseDollars(draft);
                if (n !== null) setDraft(groupDigits(n));
              }}
            />
          </div>
        </div>
      </div>
      <p id={`${id}-note`} className="m-0 mt-1 max-w-prose text-xs text-ink-soft">
        Illustrative yearly covered in-network bills before insurance, not your out-of-pocket
        payment. Use the total for your selected coverage tier; adjust it to your needs. A bad-year
        preset is not the worst possible year.
      </p>
      {invalid ? (
        <p id={`${id}-error`} className="m-0 mt-1 text-xs text-correction">
          Type your expected medical bills in dollars, or 0.
        </p>
      ) : null}
    </div>
  );
}
