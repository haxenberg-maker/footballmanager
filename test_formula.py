"""Independent numerical tests of V2 math, not a PostgreSQL execution test."""
from math import isclose

def expected(a,b):return 1/(1+10**((b-a)/20))
def clamp(x,lo=-20,hi=20):return max(lo,min(hi,x))
def delta(a,b,outcome,individual=0,influence=0,confidence=0,k=2,before=0):
    return round(clamp(before+.5*k*(outcome-expected(a,b))+k*(.35*individual+.15*clamp(2*influence,-1,1)*confidence))-before,6)
def confidence(n,mates,opps,repeat):
    return min(1,n/20)*min(1,mates/8)*min(1,opps/8)*(1-.75*max(0,(repeat-.6)/.4))
assert delta(63,65,1)==0.557312
assert delta(63,65,1,1)==1.257312
assert delta(63,65,1,-1)==-0.142688
assert delta(65,65,.5)==0
assert delta(65,63,0)<0
assert delta(65,65,1,1,before=19.9)==.1
assert delta(65,65,0,-1,before=-19.9)==-.1
assert delta(65,65,1,0,1,0)==.5
assert delta(65,65,1,0,1,1)==.8
assert confidence(20,8,8,1)==.25
assert confidence(2,2,2,1)<.01
# Fixed GK: result and expectancy weighted by round duration, no APM.
weighted=(300*1+100*0)/(300+100)
assert isclose(.5*2*(weighted-.5),.25)
# Online APM: players on consistently opposing sides receive opposite signals.
model={'A':0.,'B':0.,'C':0.,'D':0.}
for _ in range(30):
    x={'A':.5,'B':.5,'C':-.5,'D':-.5};res=.5-sum(x[p]*model[p] for p in x)
    model={p:clamp(.985*model[p]+.6*x[p]*res/1.25,-1,1) for p in x}
assert model['A']>0 and model['C']<0 and isclose(model['A'],model['B'])
print('13 numerical checks passed; no database execution.')
