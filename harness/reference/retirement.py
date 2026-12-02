"""Independent batch-two oracle. Run to regenerate retirement-expected.json.

Inputs below are fictional. The target is solved by linear interpolation between
match-tier breakpoints, independently of the TypeScript binary-search solver.
"""
import json
import math
from pathlib import Path

EMPLOYEE_LIMIT, ADDITIONS_LIMIT, COMP_LIMIT, SS_BASE = 24500, 72000, 360000, 184500
NEW = dict(mode="new", priorVestedPct=0, creditedServiceYears=0,
           priorEmployerBalance=0, priorAppliesToNewMoney=True, futureService="qualifies")
GRADED = dict(type="graded", schedule=[dict(year=y, pct=20*y) for y in range(1, 6)])


def component(kind, **kwargs):
    c = dict(id=kind, name=kind, kind=kind, basis="salary", eligibleCompensation=None,
             eligibility="eligible", condition="", vesting=GRADED, history=NEW, sourceTermIds=[])
    if kind == "fixed":
        c.update(ratePct=4.5, annualDollars=0, additionalRatePct=0, threshold="none", thresholdAmount=None)
    elif kind == "match":
        c.update(tiers=[dict(rate=.5, upToPct=4)])
    else:
        c.update(rangeUnit="percent", min=0, max=6)
    c.update(kwargs)
    return c


def basis(salary, c):
    amount = salary if c["basis"] == "salary" else c["eligibleCompensation"]
    return None if amount is None else min(amount, COMP_LIMIT)


def award(salary, c, employee):
    if c["eligibility"] == "ineligible":
        return 0, 0, 0
    b = basis(salary, c)
    if c["eligibility"] != "eligible" or b is None:
        return None, None, None
    if c["kind"] == "fixed":
        threshold = SS_BASE if c["threshold"] == "social_security" else c["thresholdAmount"]
        if c["threshold"] != "none" and threshold is None:
            return None, None, None
        n = b*c["ratePct"]/100 + c["annualDollars"]
        if c["threshold"] != "none":
            n += max(0, b-threshold)*c["additionalRatePct"]/100
        return n, n, n
    if c["kind"] == "match":
        n, previous = 0, 0
        for tier in c["tiers"]:
            edge = b*tier["upToPct"]/100
            n += max(0, min(employee, edge)-previous)*tier["rate"]
            previous = edge
        return n, n, n
    factor = b/100 if c["rangeUnit"] == "percent" else 1
    return 0, factor*c["min"], factor*c["max"]


def funding(salary, cs, employee):
    awards = [award(salary, c, employee) for c in cs]
    fixed = sum((a[0] or 0) for c, a in zip(cs, awards) if c["kind"] == "fixed")
    match = sum((a[0] or 0) for c, a in zip(cs, awards) if c["kind"] == "match")
    variable = [a for c, a in zip(cs, awards) if c["kind"] == "discretionary"]
    lo = None if any(a[1] is None for a in variable) else sum(a[1] for a in variable)
    hi = None if any(a[2] is None for a in variable) else sum(a[2] for a in variable)
    limit = min(salary, ADDITIONS_LIMIT)
    if hi is not None and employee+fixed+match+hi > limit+.001:
        hi = None
        if lo is not None and employee+fixed+match+lo > limit+.001:
            lo = None
    return dict(fixed=round(fixed, 2), match=round(match, 2), baseline=round(fixed+match, 2),
                discretionaryMin=lo, discretionaryMax=hi, annualAdditionLimit=limit)


def target(salary, cs, ready, step):
    edges = [0, min(salary, EMPLOYEE_LIMIT)]
    for c in cs:
        if c["kind"] == "match" and c["eligibility"] == "eligible" and basis(salary, c) is not None:
            edges += [basis(salary, c)*t["upToPct"]/100 for t in c["tiers"]]
    required = max(edges[2:], default=0)
    maximum = min(salary, EMPLOYEE_LIMIT)
    knots = sorted(set([0, maximum]+[x for x in edges if 0 < x < maximum]))
    def total(x):
        return x + sum(award(salary, c, x)[0] or 0 for c in cs)
    def crossing(goal):
        if total(0) >= goal:
            return 0
        for a, b in zip(knots, knots[1:]):
            if total(b) >= goal:
                return a+(goal-total(a))*(b-a)/(total(b)-total(a))
        return maximum
    if total(maximum) > min(salary, ADDITIONS_LIMIT):
        maximum = math.floor((crossing(min(salary, ADDITIONS_LIMIT))+1e-7)*100)/100
    needed = max(min(required, maximum), min(crossing(salary*.15), maximum)) if ready else min(required, maximum)
    pct = math.ceil((needed/salary*100-1e-8)/step)*step
    if pct > maximum/salary*100+1e-8:
        pct = math.floor((maximum/salary*100+1e-8)/step)*step
    employee = min(salary*pct/100, EMPLOYEE_LIMIT)
    employer = funding(salary, cs, employee)["baseline"]
    return dict(employeePct=round(pct, 8), employeeDollars=employee, baselineEmployer=employer,
                targetDollars=salary*.15, totalSavings=employee+employer,
                gap=max(0, round(salary*.15-employee-employer, 2)))


def vested(c, years, prior=False):
    v, h = c["vesting"], c["history"]
    if v and v["type"] == "immediate":
        return 100
    if not v or h["mode"] == "unknown":
        return None
    added = years if h["futureService"] == "qualifies" else 0 if h["futureService"] == "does_not_qualify" else None
    if h["mode"] == "rehire" and h["priorVestedPct"] == 100 and (prior or h["priorAppliesToNewMoney"] is True):
        return 100
    if added is None:
        return None
    if h["mode"] == "new" or (not prior and h["priorAppliesToNewMoney"] is False):
        service, floor = added, 0
    else:
        if h["priorVestedPct"] is None or h["creditedServiceYears"] is None or (not prior and h["priorAppliesToNewMoney"] is None):
            return None
        service, floor = h["creditedServiceYears"]+added, h["priorVestedPct"]
    pct = (100 if service >= v["years"] else 0) if v["type"] == "cliff" else max([s["pct"] for s in v["schedule"] if service >= s["year"]]+[0])
    return max(pct, floor)


def projections(salary, cs, employee):
    result = []
    f = funding(salary, cs, employee)
    for year in [1, 2, 3]:
        rows = []
        for c in cs:
            _, lo, hi = award(salary, c, employee)
            if c["kind"] == "discretionary" and f["discretionaryMax"] is None:
                lo, hi = None, None
            pct = vested(c, year)
            def amount(n, p):
                return 0 if n == 0 else None if n is None or p is None else round(n*p/100, 2)
            flo, fhi = (None if lo is None else round(lo*year, 2)), (None if hi is None else round(hi*year, 2))
            ppct = vested(c, year, True)
            rows.append(dict(id=c["id"], vestedPct=pct, fundedMin=flo, fundedMax=fhi,
                             keptMin=amount(flo, pct), keptMax=amount(fhi, pct),
                             atRiskMin=amount(flo, None if pct is None else 100-pct),
                             atRiskMax=amount(fhi, None if pct is None else 100-pct),
                             priorAtRisk=amount(c["history"]["priorEmployerBalance"], None if ppct is None else 100-ppct)))
        result.append(dict(year=year, components=rows))
    return result


CASES = [
    ("fixed-match-variable", 100000, [component("fixed"), component("match"), component("discretionary")], True, .01),
    ("fixed-only-dollars", 80000, [component("fixed", ratePct=0, annualDollars=4000)], True, .01),
    ("tiered-distinct-bases", 120000, [component("fixed", ratePct=2), component("match", basis="eligible", eligibleCompensation=100000, tiers=[dict(rate=1, upToPct=3), dict(rate=.5, upToPct=5)]), component("match", id="extra", tiers=[dict(rate=.25, upToPct=6)])], True, .01),
    ("ss-below", 150000, [component("fixed", additionalRatePct=4.5, threshold="social_security")], True, .01),
    ("ss-at", SS_BASE, [component("fixed", additionalRatePct=4.5, threshold="social_security")], True, .01),
    ("ss-above", 200000, [component("fixed", additionalRatePct=4.5, threshold="social_security")], True, .01),
    ("comp-cap", 600000, [component("fixed", ratePct=5), component("match")], True, .01),
    ("additions-cap", 300000, [component("fixed", ratePct=20), component("match")], True, .01),
    ("large-target-gap", 1000000, [component("match", tiers=[dict(rate=1, upToPct=10)])], True, .01),
    ("whole-percent-payroll", 97000, [component("fixed", ratePct=4.2), component("match")], True, 1),
    ("not-ready", 100000, [component("fixed"), component("match")], False, .01),
    ("unknown-eligibility", 90000, [component("fixed", eligibility="unknown"), component("match", basis="eligible")], True, .01),
    ("ineligible", 70000, [component("fixed", eligibility="ineligible")], True, .01),
    ("dollar-range", 110000, [component("fixed", ratePct=3), component("discretionary", rangeUnit="dollars", min=500, max=3000)], True, .01),
    ("range-over-limit", 300000, [component("fixed", ratePct=18), component("discretionary", min=0, max=20)], True, .01),
    ("rehire", 100000, [component("fixed", history={**NEW, "mode": "rehire", "priorVestedPct": 40, "creditedServiceYears": 2, "priorEmployerBalance": 20000})], True, .01),
    ("rehire-unknown", 100000, [component("fixed", history={**NEW, "mode": "rehire", "priorVestedPct": None, "creditedServiceYears": None, "priorEmployerBalance": None})], True, .01),
    ("rehire-new-money-restarts", 100000, [component("fixed", history={**NEW, "mode": "rehire", "priorVestedPct": 40, "creditedServiceYears": 2, "priorEmployerBalance": 20000, "priorAppliesToNewMoney": False})], True, .01),
    ("mixed-vesting", 100000, [component("fixed", vesting=dict(type="cliff", years=3)), component("match", vesting=dict(type="immediate")), component("discretionary")], True, .01),
    ("unknown-future-service", 100000, [component("fixed", history={**NEW, "futureService": "unknown"})], True, .01),
    ("unknown-vesting", 100000, [component("fixed", vesting=None)], True, .01),
    ("empty", 100000, [], True, .01),
]


def generate():
    cases = []
    for name, salary, cs, ready, step in CASES:
        t = target(salary, cs, ready, step)
        offer = dict(id=name, employer="Fictional employer", city="Chicago", state="IL", salary=salary, payPeriods=26,
                     retirement=dict(match=[], defaultEmployeePct=0, vesting=dict(type="immediate"), rothAvailable=True, contributions=cs, contributionStepPct=step),
                     healthPlans=[dict(id="none", name="Illustrative plan", hsaEligible=False, premium=0, deductible=0, coinsurance=0, oopMax=0, employerHsa=0)], defaultPlanId="none", life=dict(basicMultiple=1, supplementalMaxMultiple=0))
        cases.append(dict(id=name, offer=offer, ready=ready, target=t, funding=funding(salary, cs, t["employeeDollars"]), projection=projections(salary, cs, t["employeeDollars"])))
    path = Path(__file__).resolve().parents[1]/"fixtures"/"retirement-expected.json"
    path.write_text(json.dumps(dict(cases=cases), indent=2)+"\n")
    print(f"Generated {len(cases)} fictional retirement cases: {path.name}")


if __name__ == "__main__":
    generate()
