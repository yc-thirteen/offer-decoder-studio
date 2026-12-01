"""Independent batch-four tax/decision oracle, fictional dollar inputs only.

Run: python3 harness/reference/tax_roth.py
Uses direct piecewise integrals, not the TypeScript engine or its output. State
parameters below deliberately cover selected existing 2026 rules, not new rates.
"""
import json
from pathlib import Path

FED = {
    "single": [(12400,.10),(50400,.12),(105700,.22),(201775,.24),(256225,.32),(640600,.35),(float("inf"),.37)],
    "mfj": [(24800,.10),(100800,.12),(211400,.22),(403550,.24),(512450,.32),(768700,.35),(float("inf"),.37)],
}

def integral(income, edges):
    lower, total = 0, 0
    for upper, rate in edges:
        total += max(0, min(income, upper)-lower)*rate
        lower = upper
    return total

def state_base(state, status, wages):
    wages = max(0,wages)
    if state == "CT":
        import math
        start, exemption = (30000,15000) if status == "single" else (48000,24000)
        exemption = max(0,exemption-max(0,math.ceil((wages-start)/1000))*1000)
        return max(0,wages-exemption)
    if state == "MD":
        start, end, sd, exemption = (100000,150000,3350,3200) if status == "single" else (150000,200000,6700,6400)
        exemption *= max(0,min(1,(end-wages)/(end-start)))
        return max(0,wages-sd-exemption)
    if state == "CA": return max(0,wages-(5540 if status == "single" else 11080))
    if state == "NJ": return max(0,wages-(1000 if status == "single" else 2000))
    return wages

def state_tax(state, status, wages, custom=.04):
    base = state_base(state,status,wages)
    if state in ("TX","WA"): return 0
    if state == "IL": return base*.0495
    if state == "PA": return base*.0307
    if state == "OTHER": return base*custom
    if state == "CT":
        limits = [10000,50000,100000,200000,250000,500000,float("inf")] if status == "single" else [20000,100000,200000,400000,500000,1000000,float("inf")]
        return integral(base,list(zip(limits,[.02,.045,.055,.06,.065,.069,.0699])))
    if state == "MD":
        limits = [1000,2000,3000,100000,125000,150000,250000,500000,1000000,float("inf")] if status == "single" else [1000,2000,3000,150000,175000,225000,300000,600000,1200000,float("inf")]
        return integral(base,list(zip(limits,[.02,.03,.04,.0475,.05,.0525,.055,.0575,.0625,.065])))
    if state == "CA":
        limits = [11079,26264,41452,57542,72724,371479,445771,742953,1000000,float("inf")] if status == "single" else [22158,52528,82904,115084,145448,742958,891542,1000000,1485906,float("inf")]
        credit, threshold, step = (153,252203,6) if status == "single" else (306,504411,12)
        import math
        credit = max(0,credit-max(0,math.ceil((wages-threshold)/2500))*step)
        return max(0,integral(base,list(zip(limits,[.01,.02,.04,.06,.08,.093,.103,.113,.123,.133])))-credit)
    if state == "NJ":
        limits = [20000,35000,40000,75000,500000,1000000,float("inf")] if status == "single" else [20000,50000,70000,80000,150000,500000,1000000,float("inf")]
        rates = [.014,.0175,.035,.05525,.0637,.0897,.1075] if status == "single" else [.014,.0175,.0245,.035,.05525,.0637,.0897,.1075]
        return integral(base,list(zip(limits,rates)))
    raise ValueError(state)

def taxes(o,p,d):
    status, state = p["filingStatus"],o["state"]
    other = p["otherHouseholdWages"] if status == "mfj" else 0
    gross, k, premium, hsa = [d[n] for n in ("grossPay","traditional401k","healthPremium","employeeHsa")]
    fed = gross-k-premium-hsa
    payroll = gross-premium-hsa
    sw = fed+(k if state == "PA" else 0)+(hsa if state in ("CA","NJ") else 0)
    sd = 16100 if status == "single" else 32200
    federal = integral(max(0,fed+other-sd),FED[status])-integral(max(0,other-sd),FED[status])
    st = state_tax(state,status,sw+other)-state_tax(state,status,other)
    local = o.get("localTax")
    lb = 0
    if local:
        lb = {"federal_wages":max(0,fed),"payroll_wages":max(0,payroll),"gross":gross}.get(local["basis"])
        if lb is None: lb = state_base(state,status,sw+other)-state_base(state,status,other)
    lt = lb*local["rate"] if local else 0
    ss = min(payroll,184500)*.062
    threshold = 200000 if status == "single" else 250000
    mc = payroll*.0145 + .009*(max(0,payroll+other-threshold)-max(0,other-threshold))
    return dict(federal=federal,state=st,local=lt,socialSecurity=ss,medicare=mc,total=federal+st+lt+ss+mc)

def subtract(a,b): return {k:a[k]-b[k] for k in a}

def generate():
    cases=[]
    def add(name,state="IL",gross=100000,k=10000,premium=1200,hsa=2400,basis="state_taxable",rate=.032,status="single",other=0,future=.15,roth=True):
        offer=dict(state=state,customStateRate=.04,retirement=dict(rothAvailable=roth))
        if rate is not None: offer["localTax"]=dict(rate=rate,basis=basis)
        profile=dict(filingStatus=status,otherHouseholdWages=other,retirementTaxRate=future)
        d=dict(grossPay=gross,traditional401k=k,healthPremium=premium,employeeHsa=hsa)
        actual=taxes(offer,profile,d)
        raise_=subtract(taxes(offer,profile,{**d,"grossPay":gross+1000}),actual)
        hsa_=subtract(taxes(offer,profile,{**d,"employeeHsa":0}),actual)
        relief=subtract(taxes(offer,profile,{**d,"traditional401k":0}),actual)
        current=k-relief["total"]
        traditional=k*(1-future)
        tie=abs(traditional-current)<.005
        comparison=dict(contribution=k,taxSavings=relief,breakEvenRate=relief["total"]/k if k else None,futureRate=future,currentCost=current,traditionalAfterTax=traditional,rothAtSameCost=current if 0<=current<=24500 else None,tied=tie,suggested="roth" if roth and not tie and k and future*k>relief["total"] else "traditional")
        cases.append(dict(id=name,offer=offer,profile=profile,dollars=d,expected=dict(taxes=actual,raiseTax=raise_,hsaSavings=hsa_,roth=comparison)))
    for basis in ["state_taxable","federal_wages","payroll_wages","gross"]:
        add("local-base-"+basis,basis=basis)
    add("no-local",rate=None)
    add("confirmed-zero",rate=0)
    add("precise-local-rate",rate=.03735)
    add("maryland-state-base",state="MD")
    add("maryland-phaseout",state="MD",gross=125000)
    add("maryland-joint",state="MD",status="mfj",other=85000)
    add("pa-401k-addback",state="PA",basis="payroll_wages")
    add("pa-state-base",state="PA")
    add("ca-hsa-addback",state="CA")
    add("nj-hsa-addback",state="NJ")
    add("hsa-spans-ss-cap",gross=187000,premium=1000,hsa=3000)
    add("above-ss-cap",gross=220000)
    add("raise-spans-ss-cap",gross=187600)
    add("raise-spans-medicare",state="TX",gross=203100)
    add("joint-additional-medicare",state="NJ",status="mfj",other=160000)
    add("raise-spans-federal-bracket",state="TX",gross=159000,k=24500,premium=1000,hsa=2000)
    add("deduction-spans-bracket",state="TX",gross=75000,k=15000)
    add("below-standard-deduction",state="TX",gross=12000,k=1000,premium=0,hsa=0)
    add("low-tax-young",state="TX",gross=45000,k=5000)
    add("low-tax-with-local",state="TX",gross=45000,k=5000,rate=.04,basis="federal_wages")
    add("future-rate-high",future=.45)
    add("future-rate-zero",future=0)
    add("future-rate-full",future=1)
    add("equal-rates",state="TX",gross=45000,k=5000,rate=0,future=.12)
    add("roth-unavailable",future=.45,roth=False)
    add("zero-contribution",k=0)
    add("spouse-ignored-single",other=300000)
    add("custom-state",state="OTHER")
    add("exemption-cliff-unavailable-equal-cost",state="CT",gross=30001,k=3,premium=0,hsa=0,rate=0)
    target=Path(__file__).resolve().parents[1]/"fixtures"/"tax-roth-expected.json"
    target.write_text(json.dumps(dict(cases=cases),indent=2)+"\n")
    print(f"wrote {len(cases)} fictional tax/Roth cases")

if __name__=="__main__": generate()
