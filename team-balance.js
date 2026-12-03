/* Arena Balance v3 — independent of DOM and database. Inputs are immutable snapshots. */
const ArenaBalance = (()=>{
 const spread=a=>a.length?Math.max(...a)-Math.min(...a):0;
 const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
 const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
 const key=(a,b)=>JSON.stringify([String(a),String(b)].sort());
 function evaluate(teams,pairs={},options={}){
  const weights={rating:1.6,positions:5,attributes:1.0,keepers:1,pace:2.5,mobility:1.5,playstyles:5,collective:1.8,depth:3,diversity:.8,impact:1.6,complement:2.2,endurance:1.2,antistack:2,...options.weights};
  const stats=teams.map(t=>{
   const tactical=profile(t);
   const roles={GK:0,DEF:0,MID:0,FWD:0};t.forEach(p=>{if(p.group in roles)roles[p.group]++;});
   const field=t.filter(p=>p.group!=='GK');
   const attrs=['PAC','SHO','PAS','DRI','DEF','PHY'].map(k=>field.length?avg(field.map(p=>p.attrs[k]??40)):null);
   const keepers=t.filter(p=>p.group==='GK');
   const gkAttrs=['DIV','HAN','KIC','REF','POS','SPD'].map(k=>keepers.length?avg(keepers.map(p=>p.attrs[k]??40)):null);
   const a=(p,k)=>p.attrs?.[k]??(['STA','WRK','IQ','TMW'].includes(k)?50:40);
   const pace=field.length?avg(field.map(p=>a(p,'PAC'))):null;
   const mobility=field.length?avg(field.map(p=>.25*a(p,'PAC')+.25*a(p,'STA')+.25*a(p,'WRK')+.15*a(p,'DEF')+.10*a(p,'PAS'))):null;
   const fast=field.filter(p=>a(p,'PAC')>=80).length;
   const styles={};t.forEach(p=>new Set(p.playstyles||[]).forEach(k=>{styles[k]=(styles[k]||0)+1;}));
   const caps=field.length?[avg(field.map(p=>a(p,'STA'))),avg(field.map(p=>a(p,'WRK'))),avg(field.map(p=>a(p,'IQ'))),avg(field.map(p=>a(p,'TMW'))),avg(field.map(p=>.5*a(p,'SHO')+.3*a(p,'DRI')+.2*a(p,'PAC'))),avg(field.map(p=>.5*a(p,'DEF')+.3*a(p,'IQ')+.2*a(p,'PHY'))),avg(field.map(p=>.5*a(p,'PAS')+.3*a(p,'IQ')+.2*a(p,'TMW')))]:Array(7).fill(null);
   const tiers=[0,0,0,0];field.forEach(p=>{if(Number.isInteger(p.tier))tiers[p.tier]++;});
   const ratings=field.map(p=>p.rating).sort((a,b)=>b-a); const reliance=ratings.length?ratings[0]-avg(ratings):0;
   let repeat=0,pairN=0,chem=0;for(let i=0;i<t.length;i++)for(let j=i+1;j<t.length;j++){const pk=key(t[i].id,t[j].id);repeat+=pairs[pk]||0;chem+=Number(options.chemistry?.[pk])||0;pairN++;}
   return {tactical,n:t.length,ovr:avg(t.map(p=>p.rating)),roles,attrs,gkAttrs,pace,mobility,fast,styles,boxToBox:styles.box_to_box||0,caps,tiers,reliance,chemistry:t.length?chem/t.length:0,repeat:pairN?repeat/pairN:0};
  });
  const empty=stats.filter(t=>!t.n).length;
  const sizeGap=spread(stats.map(t=>t.n)), ratingGap=spread(stats.filter(t=>t.n).map(t=>t.ovr));
  const gks=stats.map(t=>t.roles.GK),gkTotal=gks.reduce((s,n)=>s+n,0),gkGap=spread(gks);
  const gkExcess=Math.max(0,gkGap-1),missingGK=gks.filter(n=>!n).length;
  const roleGap=['DEF','MID','FWD'].reduce((s,k)=>s+Math.max(0,spread(stats.map(t=>t.roles[k]))-1),0);
  const attrGaps=Array.from({length:6},(_,i)=>spread(stats.map(t=>t.attrs[i]).filter(x=>x!==null)));
  const attrGap=avg(attrGaps), maxAttrGap=Math.max(...attrGaps);
  const keeperGap=avg(Array.from({length:6},(_,i)=>spread(stats.map(t=>t.gkAttrs[i]).filter(x=>x!==null))));
  const paceGap=spread(stats.map(t=>t.pace).filter(x=>x!==null));
  const mobilityGap=spread(stats.map(t=>t.mobility).filter(x=>x!==null));
  const fastGap=Math.max(0,spread(stats.map(t=>t.fast))-1);
  const boxGap=Math.max(0,spread(stats.map(t=>t.boxToBox))-1);
  const styleKeys=[...new Set(stats.flatMap(t=>Object.keys(t.styles)))];
  const styleGap=styleKeys.filter(k=>k!=='box_to_box').reduce((s,k)=>s+Math.max(0,spread(stats.map(t=>t.styles[k]||0))-1),0)+boxGap*1.6;
  const collectiveGap=avg(Array.from({length:7},(_,i)=>spread(stats.map(t=>t.caps[i]).filter(x=>x!==null))));
  const tierGap=[0,1,2,3].reduce((s,k)=>s+Math.max(0,spread(stats.map(t=>t.tiers[k]))-1),0);
  const coverageGap=['box_to_box','anchor','playmaker','finisher'].reduce((s,k)=>{const counts=stats.map(t=>t.styles[k]||0);return s+(counts.reduce((x,y)=>x+y,0)>=teams.length?counts.filter(n=>!n).length:0);},0);
  const relianceGap=spread(stats.map(t=>t.reliance));const diversity=avg(stats.map(t=>t.repeat));
  const impactGap=spread(stats.map(t=>t.tactical.impact).filter(x=>x!=null));
  const endGap=spread(stats.map(t=>t.tactical.endurance).filter(x=>x!=null));
  const complementGap=spread(stats.map(t=>t.tactical.combos));
  const eliteGap=Math.max(0,spread(stats.map(t=>t.tactical.elite))-1);
  const topGap=spread(stats.map(t=>t.tactical.top2).filter(x=>x!=null));
  const chemistryGap=spread(stats.map(t=>t.chemistry));
  const penalties={chemistry:chemistryGap*12,impact:impactGap*weights.impact,endurance:endGap*weights.endurance,complement:complementGap*weights.complement,antistack:(eliteGap*5+topGap*.45)*weights.antistack,collective:collectiveGap*weights.collective,depth:(tierGap*4+coverageGap*3+relianceGap*.25)*weights.depth,diversity:diversity*weights.diversity,pace:(paceGap+fastGap*4)*weights.pace,mobility:mobilityGap*weights.mobility,playstyles:styleGap*weights.playstyles,rating:ratingGap*weights.rating,positions:roleGap*weights.positions,attributes:attrGap*weights.attributes,keeperAttributes:keeperGap*weights.keepers,size:Math.max(0,sizeGap-1)*25+empty*35,keepers:gkExcess*20};
  const cost=Object.values(penalties).reduce((s,n)=>s+n,0);
  return {stats,score:clamp(Math.round(100*Math.exp(-(cost-penalties.diversity)/100)),0,100),cost,sizeGap,ratingGap,gkTotal,gkGap,gkExcess,missingGK,roleGap,attrGap,maxAttrGap,attrGaps,keeperGap,paceGap,mobilityGap,fastGap,boxGap,styleGap,empty,penalties,collectiveGap,tierGap,coverageGap,relianceGap,diversity};
 }
 function shuffle(a,rng){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
 function generate(players,count,pairs={},options={},rng=Math.random){
  if(![2,3,4].includes(count)||players.length<count)throw Error('Nu sunt suficienți jucători pentru formatul selectat.');
  if(new Set(players.map(p=>String(p.id))).size!==players.length)throw Error('ID-uri duplicate în lot.');
  const mode=options.mode||'smart', opts={...options,weights:{...options.weights}};
  if(mode==='physical'){opts.weights.pace=(opts.weights.pace??2.5)*1.7;opts.weights.mobility=(opts.weights.mobility??1.5)*2;opts.weights.collective=(opts.weights.collective??1.8)*1.5;}
  if(mode==='tactical'){opts.weights.playstyles=(opts.weights.playstyles??5)*1.6;opts.weights.depth=(opts.weights.depth??3)*1.5;opts.weights.positions=(opts.weights.positions??5)*1.5;}
  const locks=options.locks||{};const locked=p=>Object.hasOwn(locks,String(p.id));
  for(const p of players)if(locked(p)&&(!Number.isInteger(locks[p.id])||locks[p.id]<0||locks[p.id]>=count))throw Error('Echipă blocată invalidă.');
  if(mode==='roles')opts.weights.positions=(opts.weights.positions??5)*2;
  let best=null, bestQ=null;
  const starts=options.deep?(players.length>24?8:players.length>12?16:12):(players.length>24?4:players.length>16?6:9), iterations=options.deep?(players.length>24?14:22):(players.length>24?7:players.length>16?10:14);
  // Every team has a fixed capacity. Keepers are assigned first, one per team before a second.
  for(let trial=0;trial<starts;trial++){
   const teams=Array.from({length:count},()=>[]);players.filter(locked).forEach(p=>teams[locks[p.id]].push(p));
   const floor=Math.floor(players.length/count), extra=players.length%count;
   const priority=teams.map((t,i)=>i).sort((a,b)=>teams[b].length-teams[a].length||((a+trial)%count)-((b+trial)%count));
   const caps=teams.map(()=>floor);priority.slice(0,extra).forEach(i=>caps[i]++);
   if(teams.some((t,i)=>t.length>caps[i]))throw Error('Prea mulți jucători blocați într-o echipă.');
   const ordered=mode==='surprise'||trial>0?shuffle(players,rng):[...players].sort((a,b)=>b.rating-a.rating);
   const keepers=ordered.filter(p=>p.group==='GK'&&!locked(p)),field=ordered.filter(p=>p.group!=='GK'&&!locked(p));
   keepers.forEach(p=>{const indexes=teams.map((t,i)=>i).filter(i=>teams[i].length<caps[i]);indexes.sort((a,b)=>teams[a].filter(x=>x.group==='GK').length-teams[b].filter(x=>x.group==='GK').length||teams[a].length-teams[b].length);teams[indexes[0]].push(p);});
   field.forEach(p=>{const indexes=teams.map((t,i)=>i).filter(i=>teams[i].length<caps[i]);indexes.sort((a,b)=>teams[a].reduce((s,x)=>s+x.rating,0)-teams[b].reduce((s,x)=>s+x.rating,0));teams[indexes[0]].push(p);});
   let q=evaluate(teams,pairs,opts);
   // Random mode is a bounded shuffle; still optimizes a few swaps, not blind random.
   const limit=mode==='surprise'?Math.min(5,iterations):iterations;
   for(let step=0;step<limit;step++){
    let move=null, candidate=q;
    for(let a=0;a<count;a++)for(let b=a+1;b<count;b++)for(let i=0;i<teams[a].length;i++)for(let j=0;j<teams[b].length;j++){
     const x=teams[a][i],y=teams[b][j];if(locked(x)||locked(y))continue;teams[a][i]=y;teams[b][j]=x;
     const test=evaluate(teams,pairs,opts);teams[a][i]=x;teams[b][j]=y;
     if(test.gkExcess<candidate.gkExcess || (test.gkExcess===candidate.gkExcess && test.cost<candidate.cost-1e-8)){candidate=test;move=[a,b,i,j];}
    }
    if(!move)break;const [a,b,i,j]=move;[teams[a][i],teams[b][j]]=[teams[b][j],teams[a][i]];q=candidate;
   }
   if(!bestQ||q.gkExcess<bestQ.gkExcess||(q.gkExcess===bestQ.gkExcess&&q.cost<bestQ.cost)){best=teams.map(t=>[...t]);bestQ=q;}
  }
  // Exhaustive search for small two-team lots; otherwise bounded multi-start search.
  let exact=false;
  if(options.deep&&count===2&&players.length<=12){
   const min=Math.floor(players.length/2),max=Math.ceil(players.length/2),a=[],b=[];
   function walk(i){if(a.length>max||b.length>max)return;if(i===players.length){if(a.length<min||b.length<min)return;const q=evaluate([a,b],pairs,opts);if(q.gkExcess<bestQ.gkExcess||(q.gkExcess===bestQ.gkExcess&&q.cost<bestQ.cost)){best=[a.slice(),b.slice()];bestQ=q;}return;}const p=players[i];if(!locked(p)||locks[p.id]===0){a.push(p);walk(i+1);a.pop();}if(!locked(p)||locks[p.id]===1){b.push(p);walk(i+1);b.pop();}}
   walk(0);exact=true;
  }
  return {teams:best,quality:evaluate(best,pairs,options),exact};
 }
 const attr=(p,k)=>{const n=Number(p.attrs?.[k]);return Number.isFinite(n)&&p.attrs?.[k]!=null?clamp(n,1,99):(['STA','WRK','IQ','TMW'].includes(k)?50:40);};
 function individual(p){if(p.group==='GK')return {impact:p.rating,versatility:null};const a=k=>attr(p,k);const impact=.16*a('PAC')+.16*a('STA')+.18*a('WRK')+.13*a('IQ')+.13*a('TMW')+.10*a('DEF')+.09*a('PAS')+.05*a('SHO');const facets=[.6*a('DEF')+.4*a('PHY'),.6*a('PAS')+.4*a('IQ'),.6*a('SHO')+.4*a('DRI')];return {impact,versatility:.65*avg(facets)+.35*Math.min(...facets)};}
 const combinations=[['playmaker','finisher','Construcție + finalizare'],['box_to_box','anchor','Acoperire defensivă'],['quick_step','target','Tranziție ofensivă'],['pressing','box_to_box','Recuperare + tranziție']];
 function fatigue(p,minute){const sta=attr(p,'STA'),wrk=attr(p,'WRK');return clamp(100-(minute/90)*(11+(100-sta)*.43+wrk*.11),0,100);}
 const metricCache=new WeakMap();function playerMetrics(p){let m=metricCache.get(p);if(!m){m={...individual(p),endurance:fatigue(p,90)};metricCache.set(p,m);}return m;}
 function profile(t){const f=t.filter(p=>p.group!=='GK');const impacts=f.map(p=>playerMetrics(p).impact).sort((a,b)=>b-a);const combos=combinations.filter(([a,b])=>f.some(p=>p.playstyles?.includes(a)&&f.some(q=>String(q.id)!==String(p.id)&&q.playstyles?.includes(b)))).length;
 const metric=keys=>f.length?avg(f.map(p=>avg(keys.map(k=>attr(p,k))))):null;
 return {impact:f.length?avg(impacts):null,versatility:f.length?avg(f.map(p=>playerMetrics(p).versatility)):null,endurance:f.length?avg(f.map(p=>playerMetrics(p).endurance)):null,elite:f.filter(p=>p.tier===0).length,top2:impacts.length?avg(impacts.slice(0,2)):null,combos,attack:metric(['SHO','DRI','PAC']),defense:metric(['DEF','IQ','PHY']),build:metric(['PAS','IQ','TMW']),press:metric(['PAC','STA','WRK']),fatigue:[0,15,30,45,60,75,90].map(m=>f.length?100-(100-avg(f.map(p=>playerMetrics(p).endurance)))*m/90:null)};}
 function shares(stats){const mean=avg(stats.map(t=>t.n));const powers=stats.map(t=>Math.exp((t.ovr+7*(t.n-mean))/15));const total=powers.reduce((s,n)=>s+n,0);const raw=powers.map(x=>100*x/total), out=raw.map(Math.floor);let rest=100-out.reduce((s,n)=>s+n,0);raw.map((x,i)=>({i,f:x-out[i]})).sort((a,b)=>b.f-a.f).slice(0,rest).forEach(x=>out[x.i]++);return out;}
 return {evaluate,generate,shares,key,individual,profile,fatigue,combinations,attr};
})();
