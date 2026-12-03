// Local reference tests: actual JS rating functions and independent JS model of SQL Elo math.
// This is not a PostgreSQL integration test.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({console,POSITIONS:{CAM:{group:'MID'},CM:{group:'MID'},CB:{group:'DEF'},ST:{group:'FWD'},GK:{group:'GK'}}});
vm.runInContext(fs.readFileSync(__dirname+'/smart-rating.js','utf8'),ctx);
const card=(base,dynamic)=>ctx.eaGetPlayerCard({positionPrimary:'CAM',manualAttrs:Object.fromEntries(['PAC','SHO','PAS','DRI','DEF','PHY'].map(k=>[k,base])),dynamicRating:dynamic});
const eq=(a,b)=>assert.ok(Math.abs(a-b)<.00001,`${a} != ${b}`);
const expected=(a,b)=>1/(1+10**((b-a)/20)),delta=(a,b,result,k=2)=>k*(result-expected(a,b));
const cap=(v)=>Math.max(-20,Math.min(20,v));
eq(delta(65,63,0),-1.1146232675245855);eq(delta(65,65,1),1);eq(delta(65,63,1),.8853767324754145);eq(delta(65,65,.5),0);assert.ok(delta(60,70,.5)>0);
const a=card(65,6);assert.equal(a.baseOVR,65);assert.equal(a.currentOVR,71);assert.equal(a.attrs.PAC,65);eq(a.effectiveOVR,71);
assert.equal(card(65,100).dynamicRating,20);assert.equal(card(65,-100).dynamicRating,-20);assert.equal(card(95,20).currentOVR,99);assert.equal(card(10,-20).currentOVR,1);eq(card(65,-1.114623).effectiveOVR,63.885377);assert.equal(ctx.arenaDynamicText(.00001),'0');
function replay(rows){const base=[65,65,63],dyn=[0,0,0],seen=new Set();for(const r of rows){if(seen.has(r.id))continue;seen.add(r.id);const d=delta(base[r.a]+dyn[r.a],base[r.b]+dyn[r.b],r.result);dyn[r.a]=cap(dyn[r.a]+d);dyn[r.b]=cap(dyn[r.b]-d);}return dyn;}
let m={id:1,a:0,b:2,result:0};let res=replay([m]);eq(res[0],-1.1146232675245855);eq(res[1],0);eq(res[2],1.1146232675245855);assert.deepEqual(replay([m,m]),res);assert.deepEqual(replay([]),[0,0,0]);assert.ok(replay([{...m,result:1}])[0]>0);const long=replay(Array.from({length:1000},(_,i)=>({...m,id:i})));assert.ok(long.every(v=>v>=-20&&v<=20));
// 10 minutes for winning side + 5 for losing side, 65 vs 63.
const keeper=(10*delta(63,65,1)+5*delta(65,63,0))/15;eq(keeper,1.1146232675245855/3);
// Balance snapshot uses exact decimals, no change to manual attrs.
console.log('PASS: formula, surprise, draws, inactive team, caps, duplicate reference replay, correction/deletion, keeper weighted adjustment, actual card base/effective/attributes.');
