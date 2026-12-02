import { formatMoney } from "@/components/stub";

export function retirementRange(min: number | null, max: number | null): string {
  if (min === null || max === null) return "Unknown — confirm plan rules";
  return min === max ? formatMoney(min) : `${formatMoney(min)}–${formatMoney(max)}`;
}
