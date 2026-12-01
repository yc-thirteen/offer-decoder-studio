"""Independent fictional bonus/default oracle; regenerates bonus-defaults-expected.json.
Uses the established Python tax and retirement references, never TypeScript outputs.
"""
import sys
sys.dont_write_bytecode = True
import json
from pathlib import Path
import engine
import retirement as retirement_ref

def money(value, digits=2):
    return round(value+1e-9,digits)

PROFILE = dict(filingStatus="single", otherHouseholdWages=0, coverage="self", expectedMedicalSpend=2000,
               hasEmergencyFund=True, hasHighInterestDebt=False, hasDependents=False, age=30, currentSavings=0)


def offer():
    cs = [retirement_ref.component("fixed"), retirement_ref.component("match")]
    return dict(id="fictional", employer="Birch Analytics", city="Chicago", state="IL", salary=100000, payPeriods=26,
                retirement=dict(match=[], contributionStepPct=.01, defaultEmployeePct=5, vesting=dict(type="immediate"), rothAvailable=True, contributions=cs),
                healthPlans=[dict(id="hdhp", name="Birch HDHP", hsaEligible=True, premium=1200, deductible=2000, coinsurance=.2, oopMax=4000, employerHsa=800)],
                defaultPlanId="hdhp", life=dict(basicMultiple=1, supplementalMaxMultiple=0),
                defaults=dict(medical="plan", outsideCoverage="unknown", outsideAnnualCost=None, hsaElectionRequired=True, hsaActive=False, retirementEnrollment="automatic", retirementDelay="45 days", coverageDelay="First day of the following month", dental="waived", vision="waived", sourceTermIds=[]),
                bonuses=[bonus()])


def bonus(kind="signing"):
    return dict(id=kind, name="Joining bonus" if kind == "signing" else "Annual target", kind=kind, amount=5000 if kind == "signing" else 10000,
                unit="dollars", certainty="guaranteed" if kind == "signing" else "at_risk", eligibility="eligible", included=kind == "signing", award="",
                paymentTiming="On joining" if kind == "signing" else "After performance review", condition="", repayment="Repay if leaving within 12 months" if kind == "signing" else "",
                employeePct=4, employeeEligible=True, defaultTiming="before_enrollment", sourceTermIds=[],
                employerRules={"fixed": dict(eligibility="eligible", matchMethod="unknown"), "match": dict(eligibility="eligible", matchMethod="separate")})


def reference(o, mode, joining):
    d, p = o["defaults"], o["healthPlans"][0]
    default = mode == "default"
    pct = (o["retirement"]["defaultEmployeePct"] if d["retirementEnrollment"] == "automatic" else 0) if default else 8.5
    e = dict(planId=("__waived__" if d["medical"] == "waived" else "__unknown__" if d["medical"] == "unknown" else o["defaultPlanId"]) if default else "hdhp",
             employeePct=pct, employeeHsa=0, accountType="traditional", hsaActive=d["hsaActive"] if default else True, defaultMode=default)
    waived = e["planId"] != "hdhp"
    premium = 0 if waived else p["premium"]
    ehsa = 0 if waived or d["hsaElectionRequired"] and e["hsaActive"] is not True else p["employerHsa"]
    unknown_cost = waived and (e["planId"] == "__unknown__" or d["outsideCoverage"] == "unknown" or d["outsideCoverage"] == "other" and d["outsideAnnualCost"] is None)
    oop = (0 if unknown_cost else PROFILE["expectedMedicalSpend"] if d["outsideCoverage"] == "uninsured" else d["outsideAnnualCost"]) if waived else engine.oop(p, PROFILE["expectedMedicalSpend"])
    salary_k = min(o["salary"]*pct/100, 24500)
    cs = o["retirement"]["contributions"]
    base_awards = [retirement_ref.award(o["salary"], c, salary_k)[0] or 0 for c in cs]
    annual = sum(base_awards)
    selected = []
    for b in o["bonuses"]:
        if not b["included"] or b["kind"] == "signing" and not joining or b["eligibility"] != "eligible" or b["certainty"] == "unknown":
            continue
        gross = b["amount"] if b["unit"] == "dollars" else o["salary"]*b["amount"]/100
        bpct = (0 if d["retirementEnrollment"] == "none" or b["defaultTiming"] != "after_enrollment" else pct) if default else b["employeePct"]
        bk = gross*bpct/100 if b["employeeEligible"] else 0
        selected.append((b, gross, bk))
    extras = []
    for c, base in zip(cs, base_awards):
        bcomp = retirement_ref.basis(o["salary"], c)
        eligible = [(b,g,k) for b,g,k in selected if b["employerRules"].get(c["id"],{}).get("eligibility") == "eligible"]
        added = min(sum(g for _,g,_ in eligible), max(0,360000-bcomp))
        newc = {**c, "basis": "eligible", "eligibleCompensation": bcomp+added}
        if c["kind"] == "match" and eligible and eligible[0][0]["employerRules"][c["id"]]["matchMethod"] == "separate":
            delta = -base if bcomp+sum(g for _,g,_ in eligible)>360000 else sum(retirement_ref.award(g,{**c,"basis":"salary"},k)[0] for _,g,k in eligible)
        else:
            delta = retirement_ref.award(o["salary"], newc, salary_k+sum(k for _,_,k in eligible))[0]-base
        extras.append(delta)
    gross_bonus = sum(g for _,g,_ in selected)
    bonus_k = sum(k for _,_,k in selected)
    employer = annual+sum(extras)
    def calc(gross,k,employer):
        wages = gross-k-premium
        fed = engine.income_tax(max(0,wages-16100),"single")
        ss = .062*min(gross-premium,184500)
        med = .0145*(gross-premium)+.009*max(0,gross-premium-200000)
        st = .0495*wages
        net = gross-k-premium-fed-ss-med-st
        return dict(grossPay=money(gross,2), employee401k=money(k,2), healthPremium=premium, federalIncomeTax=money(fed,2), socialSecurity=money(ss,2), medicare=money(med,2), stateIncomeTax=money(st,2), netPay=money(net,2), employerHsa=ehsa,
                    savingsInYourName=money(k+employer+ehsa,2), savingsAfterFutureTax=money((k+employer)*.85+ehsa,2), expectedOutOfPocket=oop, bottomLine=money(net+(k+employer)*.85+ehsa-oop,2))
    regular = calc(o["salary"],salary_k,annual)
    full = calc(o["salary"]+gross_bonus,salary_k+bonus_k,employer)
    full["medicalCostUnknown"] = unknown_cost
    full["bonuses"] = dict(gross=money(gross_bonus,2), employee401k=money(bonus_k,2), regularNetPay=regular["netPay"], incrementalNetPay=money(full["netPay"]-regular["netPay"],2), incrementalBottomLine=money(full["bottomLine"]-regular["bottomLine"],2))
    full["retirementFunding"] = dict(fixed=money(base_awards[0]+extras[0],2), match=money(base_awards[1]+extras[1],2), baseline=money(employer,2))
    return e, full


def generate():
    cases=[]
    def add(name, mode="elected", joining=True, change=None):
        o=offer()
        if change: change(o)
        e, expected=reference(o,mode,joining)
        cases.append(dict(id=name,offer=o,elections=e,scenario=dict(includeSigning=joining),expected=expected))
    add("normal-year", joining=False)
    add("joining-elected")
    add("joining-default-before-enrollment", mode="default")
    add("default-after-enrollment", mode="default", change=lambda o:o["bonuses"][0].update(defaultTiming="after_enrollment"))
    add("default-with-true-up", mode="default", change=lambda o:o["bonuses"][0]["employerRules"]["match"].update(matchMethod="annual_true_up"))
    add("percentage-bonus", change=lambda o:o["bonuses"][0].update(amount=5,unit="percent"))
    add("bonus-not-deferrable", change=lambda o:o["bonuses"][0].update(employeeEligible=False))
    add("bonus-ineligible", change=lambda o:o["bonuses"][0].update(eligibility="ineligible"))
    add("bonus-eligibility-unknown", change=lambda o:o["bonuses"][0].update(eligibility="unknown"))
    add("bonus-guarantee-unknown", change=lambda o:o["bonuses"][0].update(certainty="unknown"))
    add("target-excluded", change=lambda o:o["bonuses"].append(bonus("recurring")))
    def target_on(o):
        b=bonus("recurring");b["included"]=True;o["bonuses"].append(b)
    add("target-included",change=target_on)
    add("ss-cap-reached", change=lambda o:o.update(salary=190000))
    add("medicare-threshold", change=lambda o:o.update(salary=199000))
    add("waived-uninsured", mode="default", change=lambda o:o["defaults"].update(medical="waived",outsideCoverage="uninsured"))
    add("waived-other-coverage", mode="default", change=lambda o:o["defaults"].update(medical="waived",outsideCoverage="other",outsideAnnualCost=3500))
    add("waived-unknown-cost", mode="default", change=lambda o:o["defaults"].update(medical="waived"))
    add("unknown-default", mode="default", change=lambda o:o["defaults"].update(medical="unknown"))
    add("hsa-active-at-zero", mode="default", change=lambda o:o["defaults"].update(hsaActive=True))
    add("unconditional-deposit", mode="default", change=lambda o:o["defaults"].update(hsaElectionRequired=False))
    add("no-auto-enrollment", mode="default", change=lambda o:o["defaults"].update(retirementEnrollment="none"))
    def tiered(o):
        o["salary"]=72000
        o["retirement"]["contributions"][0]["ratePct"]=2.5
        o["retirement"]["contributions"][1]["tiers"]=[dict(rate=1,upToPct=3),dict(rate=.5,upToPct=6)]
        o["bonuses"][0].update(amount=12.5,unit="percent",employeePct=3)
    add("tiered-match-different-pay",change=tiered)
    def threshold(o):
        o["salary"]=180000
        o["retirement"]["contributions"][0].update(additionalRatePct=2,threshold="social_security")
        o["bonuses"][0]["amount"]=20000
    add("bonus-crosses-fixed-threshold",change=threshold)
    def comp_cap(o):
        o["salary"]=350000
        o["bonuses"][0].update(amount=20000,employeePct=0,employeeEligible=False)
    add("bonus-compensation-cap",change=comp_cap)
    def no_bonus_employer(o):
        for rule in o["bonuses"][0]["employerRules"].values(): rule["eligibility"]="ineligible"
    add("bonuses-excluded-from-employer-pay",change=no_bonus_employer)
    path=Path(__file__).resolve().parents[1]/"fixtures"/"bonus-defaults-expected.json"
    path.write_text(json.dumps(dict(profile=PROFILE,cases=cases),indent=2)+"\n")
    print(f"Generated {len(cases)} fictional bonus/default cases.")

if __name__=="__main__": generate()
