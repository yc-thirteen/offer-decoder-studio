"""Independent exact-fraction medical oracle. No personal documents or actuarial assumptions.

For each linear segment, intersect the inequalities under which each plan is
cheapest. This differs from the TypeScript pairwise-root partition algorithm.
Run: python3 harness/reference/health_comparison.py
"""
import json
import random
from fractions import Fraction as F
from pathlib import Path

def f(n): return F(str(n))

def cost(p, s):
    d, c, cap = f(p["deductible"]), f(p["coinsurance"]), f(p["oopMax"])
    oop = min(cap, s if s <= d else d + c*(s-d))
    return f(p["premium"])+oop-(f(p["employerHsa"]) if p["hsaEligible"] else 0)

def worst(p):
    reachable = min(p["deductible"],p["oopMax"]) if p["coinsurance"]==0 else p["oopMax"]
    return p["premium"]+reachable-(p["employerHsa"] if p["hsaEligible"] else 0)

def winners(plans,s):
    vals=[cost(p,s) for p in plans]
    return [p["id"] for p,v in zip(plans,vals) if v==min(vals)]

def reference(plans):
    if not plans: return dict(ranges=[],ties=[])
    bends={F(0)}
    for p in plans:
        d,c,cap=f(p["deductible"]),f(p["coinsurance"]),f(p["oopMax"])
        bends.add(d)
        if c: bends.add(d+(cap-d)/c)
    tail=max(bends)+10000
    knots=sorted(bends|{tail})
    # A feasible interval for each candidate is obtained by intersecting a*x+b <= 0.
    feasible=[]
    for lo,hi in zip(knots,knots[1:]):
        for p in plans:
            lower,upper=lo,hi
            for q in plans:
                d0=cost(p,lo)-cost(q,lo)
                slope=((cost(p,hi)-cost(q,hi))-d0)/(hi-lo)
                if slope>0: upper=min(upper,lo-d0/slope)
                elif slope<0: lower=max(lower,lo-d0/slope)
                elif d0>0: lower,upper=hi,lo
            if lower<=upper: feasible.append((lower,upper))
    events=sorted({F(0),tail}|{v for pair in feasible for v in pair})
    cells=[dict(lo=lo,hi=hi,ids=winners(plans,(lo+hi)/2)) for lo,hi in zip(events,events[1:])]
    cells.append(dict(lo=tail,hi=None,ids=winners(plans,tail)))
    ranges=[]
    for c in cells:
        if ranges and ranges[-1]["planIds"]==c["ids"]: ranges[-1]["to"]=float(c["hi"]) if c["hi"] is not None else None
        else: ranges.append(dict(**{"from":float(c["lo"])},to=float(c["hi"]) if c["hi"] is not None else None,planIds=c["ids"]))
    ties=[]
    for i,s in enumerate(events):
        ids=winners(plans,s)
        left=cells[i-1]["ids"] if i else None
        right=cells[i]["ids"]
        if len(ids)>1 and ids!=left and ids!=right: ties.append(dict(spend=float(s),planIds=ids))
    return dict(ranges=ranges,ties=ties)

def plan(id, premium=0,deductible=2000,coinsurance=.2,oopMax=6000,hsa=False,deposit=0,name=None):
    return dict(id=id,name=name or id,premium=premium,deductible=deductible,coinsurance=coinsurance,oopMax=oopMax,hsaEligible=hsa,employerHsa=deposit)

def generate():
    cases=[]
    def add(id,plans):
        spends=[0,500,2000,20000,100000]
        cases.append(dict(id=id,plans=plans,expected=reference(plans),worstCosts=[worst(p) for p in plans],scenarios=[dict(spend=s,costs=[float(cost(p,F(s))) for p in plans],planIds=winners(plans,F(s))) for s in spends]))
    a=plan("hdhp",premium=500,deductible=5000,coinsurance=.2,oopMax=6000,hsa=True,deposit=500)
    b=plan("ppo",premium=2000,deductible=500,coinsurance=.2,oopMax=6000)
    add("two-crossings",[a,b])
    add("expensive-crossings-hidden-by-third",[a,b,plan("third",premium=0,deductible=0,coinsurance=0,oopMax=2000)])
    add("identical",[a,{**a,"id":"duplicate"}])
    add("single",[a])
    add("empty",[])
    add("dominated-with-low-spending-tie",[plan("first",premium=500,deductible=1000,oopMax=3000),plan("second",premium=500,deductible=2000,oopMax=4000)])
    add("point-tie-at-zero",[plan("a",deductible=0,coinsurance=.1),plan("b",deductible=1000)])
    add("zero-coinsurance-unreachable-cap",[plan("zero",premium=100,deductible=500,coinsurance=0,oopMax=9000),plan("other",premium=500,deductible=1000,oopMax=2000)])
    add("zero-deductible-and-cap",[plan("free",deductible=0,coinsurance=0,oopMax=0),plan("b",premium=1)])
    add("zero-deductible-positive-coinsurance",[plan("a",premium=300,deductible=0,coinsurance=.1,oopMax=2000),a])
    add("negative-cost-with-hsa",[plan("hsa",premium=0,deposit=1500,hsa=True),b])
    add("non-hsa-deposit-ignored",[plan("not-hsa",deposit=9000,hsa=False),b])
    add("three-way-tie",[plan("a",deductible=1000),plan("b",deductible=1000),plan("c",deductible=1000)])
    add("fractional-boundary",[plan("a",premium=801,deductible=2800,coinsurance=.17,oopMax=6000),plan("b",premium=1799,deductible=600,coinsurance=.09,oopMax=3500)])
    add("point-touch-at-kink",[plan("a",premium=800,deductible=0,coinsurance=.2,oopMax=10000),plan("b",premium=0,deductible=1000,coinsurance=.1,oopMax=10000)])
    add("nearby-boundaries",[plan("a",premium=0,deductible=1000,coinsurance=0,oopMax=2000),plan("b",premium=1,deductible=0,coinsurance=.999,oopMax=998.99)])
    rng=random.Random(59213)
    for case in range(12):
        plans=[]
        for j in range(3+case%4):
            d=rng.choice([0,300,1000,2500,5000])
            plans.append(plan(f"plan-{j+1}",premium=rng.randint(0,50)*100,deductible=d,coinsurance=rng.choice([0,.1,.15,.2,.35,.5,1]),oopMax=d+rng.choice([0,1000,3000,6000]),hsa=j%2==0,deposit=rng.choice([0,300,800,1500])))
        add(f"varied-{case+1}",plans)
    target=Path(__file__).resolve().parents[1]/"fixtures"/"health-comparison-expected.json"
    target.write_text(json.dumps(dict(cases=cases),indent=2)+"\n")
    print(f"wrote {len(cases)} fictional medical comparisons")

if __name__=="__main__": generate()
