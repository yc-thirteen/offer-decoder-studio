/** Shared, unrounded tax calculation. Counterfactuals change dollars, not tax-rate labels. */
import { stateTaxableIncome } from "./stateTax";
import { federalTaxOnJob, medicareTax, socialSecurityTax, stateIncomeTax, stateWages } from "./tax";
import type { LocalTax, Offer, Profile } from "./types";

export interface TaxDollars {
  grossPay: number;
  traditional401k: number;
  healthPremium: number;
  employeeHsa: number;
}
export interface JobTaxes {
  federal: number;
  state: number;
  local: number;
  socialSecurity: number;
  medicare: number;
  total: number;
}

export const LOCAL_TAX_BASES: { value: LocalTax["basis"]; label: string; description: string }[] = [
  {
    value: "state_taxable",
    label: "State taxable income",
    description:
      "After the selected state's modeled payroll exclusions, standard deduction and exemptions.",
  },
  {
    value: "federal_wages",
    label: "Wages after all pre-tax payroll deductions",
    description:
      "After traditional 401(k), health premiums and payroll HSA; before the federal standard deduction.",
  },
  {
    value: "payroll_wages",
    label: "Wages before 401(k), after health/HSA",
    description:
      "Traditional 401(k) does not reduce this base; health premiums and payroll HSA do.",
  },
  {
    value: "gross",
    label: "Gross wages",
    description: "Salary plus selected bonuses, with no payroll deductions.",
  },
];

export function jobTaxes(offer: Offer, profile: Profile, dollars: TaxDollars): JobTaxes {
  const { grossPay, traditional401k, healthPremium, employeeHsa } = dollars;
  const status = profile.filingStatus;
  const other = status === "mfj" ? Math.max(0, profile.otherHouseholdWages ?? 0) : 0;
  const federalWages = grossPay - traditional401k - healthPremium - employeeHsa;
  const payrollWages = grossPay - healthPremium - employeeHsa;
  const state = stateWages(offer.state, federalWages, traditional401k, employeeHsa);
  const federal = federalTaxOnJob(federalWages, other, status);
  const stateTax = stateIncomeTax(state, other, status, offer.state, offer.customStateRate);
  let localBase = 0;
  if (offer.localTax) {
    switch (offer.localTax.basis) {
      case "state_taxable":
        localBase =
          offer.state === "OTHER"
            ? Math.max(0, state)
            : stateTaxableIncome(offer.state, status, state + other) -
              stateTaxableIncome(offer.state, status, other);
        break;
      case "federal_wages":
        localBase = Math.max(0, federalWages);
        break;
      case "payroll_wages":
        localBase = Math.max(0, payrollWages);
        break;
      case "gross":
        localBase = Math.max(0, grossPay);
        break;
    }
  }
  const local = (offer.localTax?.rate ?? 0) * localBase;
  const ss = socialSecurityTax(payrollWages);
  const medicare = medicareTax(payrollWages, other, status);
  return {
    federal,
    state: stateTax,
    local,
    socialSecurity: ss,
    medicare,
    total: federal + stateTax + local + ss + medicare,
  };
}
