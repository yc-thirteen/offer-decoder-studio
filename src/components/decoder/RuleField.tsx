import { useId } from "react";
export function RuleField({
  label,
  value,
  onChange,
  options,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options?: [string, string][] | undefined;
  error?: string | undefined;
}) {
  const id = useId();
  const props = {
    id,
    value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      onChange(e.target.value),
    className: "mt-1 h-10 w-full min-w-0 border border-ink bg-stub px-2",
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
