/* Arena Insights 1.0: read-only analytics; no changes to Dynamic Rating or match records. */
const ArenaInsights=(()=>{
 const colors=['orange','green','black'], labels={orange:'Portocaliu',green:'Verde',black:'Negru'}, ids={teamA:'orange',teamB:'green',teamC:'black'};
 const num=v=>v==null||v===''?null:Number.isFinite(Number(v))?Number(v):null;
 const avg=a=>a.length?a.reduce((s,n)=>s+n,0)/a.length:null;
 const pairKey=(a,b)=>JSON.stringify([String(a),String(b)].sort());
 const norm=v=>String(v||'').trim().toLowerCase();
 const side=v=>Object.keys(labels).find(k=>[k,norm(labels[k])].includes(norm(v)))||ids[v]||null;
 const order=(h)=>{const t=Date.parse(h.createdAt||h.startedAt||'');if(Number.isFinite(t))return t;const a=String(h.date||'').split('.');return a.length===3?Date.parse(`${a[2]}-${a[1]}-${a[0]}T12:00:00Z`):Date.parse(h.date)||0;};
 const teams=h=>colors.map(k=>({key:k,names:[...new Set(h[k+'Players']||[])]})).filter(t=>t.names.length);
 const scores=(h,r)=>{let a=ids[h.teamAId],b=ids[h.teamBId];const ts=teams(h);if(!a||!b||a===b||!ts.some(t=>t.key===a)||!ts.some(t=>t.key===b))return null;const x=num(r.score_a),y=num(r.score_b);if(x==null||y==null||x<0||y<0||!Number.isInteger(x)||!Number.isInteger(y))return null;return {[a]:x,[b]:y};};
 const goalCount=g=>g.is_penalty?0:Math.max(0,Number(g.goals??1)||0);
 const win=h=>side(h.winner);
 const result=(h,k)=>win(h)?Number(win(h)===k):['egal','draw'].includes(norm(h.winner))?.5:null;
 function ledgerIndex(rows){const out=new Map();for(const r of rows||[]){const key=String(r.match_id);if(!out.has(key))out.set(key,new Map());out.get(key).set(String(r.player_id),r);}return out;}
 function build(history,ledger,players){
  const nameMap=new Map(), byId=new Map(), pstats=new Map(), pairStats=new Map();
  for(const p of players||[]){if(p.id==null)continue;const id=String(p.id);byId.set(id,p);if(!nameMap.has(p.name))nameMap.set(p.name,id);else nameMap.set(p.name,null);pstats.set(id,{games:0,goals:0,assists:0,streak:0,longest:0,clean:0,cleanSamples:0,clutch:0,clutchSamples:0,giant:0,giantSamples:0,peak:null,comeback:0,residuals:[],positions:{},mates:new Map(),opps:new Map(),recent:[],bestEvening:0,allGoals:0,allAssists:0});}
  const index=ledgerIndex(ledger), stat=n=>pstats.get(nameMap.get(n)), hist=[...(history||[])].sort((a,b)=>order(a)-order(b)||String(a._dbId).localeCompare(String(b._dbId)));
  const obs=(map,key,residual,s)=>{let o=map.get(key);if(!o)map.set(key,o={n:0,w:0,weighted:0,sum:0,approx:0,results:0});o.results++;o.w+=s===1?1:0;if(residual!=null){const w=residual.approx?.5:1;o.n++;o.weighted+=w;o.sum+=w*residual.v;o.approx+=residual.approx?1:0;}};
  const roles=(st,role,s)=>{if(!role)return;const x=st.positions[role]||(st.positions[role]={n:0,sum:0});x.n++;x.sum+=s;};
  for(const h of hist){const ts=teams(h), lr=index.get(String(h._dbId))||new Map();if(ts.length!==2)continue;
   const duplicate=ts[0].names.some(n=>ts[1].names.includes(n));if(duplicate)continue;
   for(const t of ts){const s=result(h,t.key);if(s==null)continue;const opp=ts.find(o=>o!==t), ownIds=t.names.map(n=>nameMap.get(n)).filter(Boolean);const expectedRows=ownIds.map(id=>lr.get(id)).filter(r=>r&&!r.fixed_keeper&&num(r.expected)!=null&&num(r.outcome)===s);const ex=expectedRows.length?num(expectedRows[0].expected):null;const valid=ex!=null&&expectedRows.every(r=>Math.abs(Number(r.expected)-ex)<.00001);const residual=valid?{v:s-ex,approx:expectedRows.some(r=>r.approximate)}:null;
    for(const n of t.names){const st=stat(n);if(!st)continue;st.games++;st.goals+=Number(h.playerGoals?.[n])||0;st.assists+=Number(h.playerAssists?.[n])||0;st.streak=s===1?st.streak+1:0;st.longest=Math.max(st.longest,st.streak);if(residual){st.residuals.push(residual.v);st.recent.push(residual.v);if(valid&&ex<=.4){st.giantSamples++;if(s===1)st.giant++;}}
      for(const m of t.names)if(m!==n&&nameMap.get(m))obs(st.mates,nameMap.get(m),residual,s);
      for(const m of opp.names)if(nameMap.get(m))obs(st.opps,nameMap.get(m),residual,s);
      const pos=h.playedPositions?.[String(nameMap.get(n))];if(typeof pos==='string'&&['ST','FW','LW','RW','CAM','CM','CDM','CB','LB','RB','LM','RM','GK'].includes(pos))roles(st,pos,s);
    }
    for(let i=0;i<ownIds.length;i++)for(let j=i+1;j<ownIds.length;j++)obs(pairStats,pairKey(ownIds[i],ownIds[j]),residual,s);
   }
   const fixedSeen=new Set();for(const r of h.roundsDetail||[])for(const k of r.fixed_keepers||[]){const id=String(k.player_id),st=pstats.get(id);if(st&&Number(k.seconds)>0&&!fixedSeen.has(id)&&!ts.some(t=>t.names.some(n=>nameMap.get(n)===id))){fixedSeen.add(id);st.games++;const o=num(lr.get(id)?.outcome);st.streak=o===1?st.streak+1:0;st.longest=Math.max(st.longest,st.streak);}}
   for(const r of h.roundsDetail||[]){const sc=scores(h,r);if(!sc||!Array.isArray(r.goals)||!(Number(r.duration_sec)>0))continue;const g=r.goals.filter(x=>!x.is_penalty), totals=Object.fromEntries(ts.map(t=>[t.key,0]));let good=true;for(const x of g){if(!Object.hasOwn(totals,x.team)){good=false;break;}totals[x.team]+=goalCount(x);}if(!good||ts.some(t=>totals[t.key]!==sc[t.key]))continue;
    const [a,b]=ts.map(t=>t.key);for(const t of ts){const opposite=t.key===a?b:a;for(const n of t.names){const st=stat(n);if(st){st.cleanSamples++;if(sc[opposite]===0)st.clean++;}}}
    for(const k of r.fixed_keepers||[]){const st=pstats.get(String(k.player_id));if(!st||ts.some(t=>t.names.some(n=>nameMap.get(n)===String(k.player_id))))continue;const c=num(k.conceded),secs=num(k.seconds);if(c!=null&&secs>0){st.cleanSamples++;if(c===0)st.clean++;if(['W','D','L'].includes(k.result))roles(st,'GK',k.result==='W'?1:k.result==='D'?.5:0);}}
    if(g.some(x=>x._reconstructed||goalCount(x)!==1)||Math.abs(sc[a]-sc[b])!==1||r.end_reason==='penalty')continue;
    const winner=sc[a]>sc[b]?a:b;let lead=0, decisive=null;for(const x of g){const before=lead;lead+=x.team===winner?1:-1;if(before===0&&lead===1)decisive=x;else if(lead<=0)decisive=null;}if(!decisive)continue;
    const eligible=new Set(ts.flatMap(t=>t.names));for(const n of eligible){const st=stat(n);if(st)st.clutchSamples++;}for(const n of new Set([decisive.player_name,decisive.assist_name].filter(Boolean))){const st=stat(n);if(st&&eligible.has(n))st.clutch++;}
   }
  }
  // Career goal/assist counts include actual recorded fixed-keeper contributions; shootouts excluded.
  for(const h of hist){for(const [n,g] of Object.entries(h.playerGoals||{})){const st=stat(n);if(st)st.allGoals+=Number(g)||0;}for(const [n,a] of Object.entries(h.playerAssists||{})){const st=stat(n);if(st)st.allAssists+=Number(a)||0;}}
  const allIds=new Set(hist.map(h=>String(h._dbId))), grouped=new Map();for(const r of ledger||[]){if(!allIds.has(String(r.match_id)))continue;const id=String(r.player_id);if(!grouped.has(id))grouped.set(id,[]);grouped.get(id).push(r);}
  for(const [id,st] of pstats){let trough=null;const rr=(grouped.get(id)||[]).sort((a,b)=>Number(a.sequence_no)-Number(b.sequence_no));for(const r of rr){const before=num(r.before_value),after=num(r.after_value),base=num(r.base);if(before==null||after==null)continue;trough=trough==null?before:Math.min(trough,before);st.comeback=Math.max(st.comeback,after-trough);trough=Math.min(trough,after);if(base!=null)st.peak=Math.max(st.peak??1,Math.min(99,Math.max(1,base+after)),Math.min(99,Math.max(1,base+before)));}const a=st.residuals.slice(-30),m=avg(a);st.consistency=a.length>=8?Math.round(100*(1-Math.min(1,Math.sqrt(avg(a.map(v=>(v-m)**2)))))):null;st.consistencyN=a.length;st.recentAvg=avg(st.recent.slice(-10));st.comeback=Math.round(st.comeback*100)/100;}
  const summarize=(map)=>[...map.entries()].filter(([,v])=>v.n>=5).map(([id,v])=>({id,...v,adjusted:v.sum/(v.weighted+8),wr:v.w/v.results}));
  const chemistry=Object.fromEntries([...pairStats].filter(([,v])=>v.n>=5).map(([k,v])=>[k,v.sum/(v.weighted+8)]));
  return {pstats,pairStats,chemistry,byId,summarize,index};
 }
 function prediction(squads){if(squads.length<2||squads.some(t=>!t.length))return [];const means=squads.map(t=>avg(t.map(p=>Number(p.rating)||0))),power=means.map(v=>Math.exp((v-Math.max(...means))/(20/Math.log(10))));const total=power.reduce((s,x)=>s+x,0);return means.map((mean,i)=>({mean,p:power[i]/total}));}
 function calibration(rows){const rr=(rows||[]).slice().sort((a,b)=>Number(a.sequence_no)-Number(b.sequence_no)).slice(-30);if(rr.length<20)return null;const a=rr.map(r=>num(r.after_value)).filter(x=>x!=null);if(a.length<20)return null;const m=avg(a);const same=a.filter(x=>Math.sign(x)===Math.sign(m)&&Math.abs(x)>=10).length;return Math.abs(m)>=12&&same>=a.length*.75?{mean:m,n:a.length,approx:rr.filter(r=>r.approximate).length}:null;}
 function report(rows,ledger,players,opts={}){const ts=new Set(),people=new Set(),g=new Map(),a=new Map(),wins=new Map(),rounds=rows.flatMap(h=>h.roundsDetail||[]);for(const h of rows){const t=teams(h);for(const k of t){ts.add(k.key);k.names.forEach(n=>people.add(n));}for(const [n,v] of Object.entries(h.playerGoals||{}))g.set(n,(g.get(n)||0)+Number(v));for(const [n,v] of Object.entries(h.playerAssists||{}))a.set(n,(a.get(n)||0)+Number(v));for(const r of h.roundsDetail||[]){for(const k of r.fixed_keepers||[])if(k.player_name)people.add(k.player_name);const lose=side(r.loser_name),w=side(r.penalty_winner_name)||(lose?t.find(k=>k.key!==lose)?.key:null);if(w)wins.set(w,(wins.get(w)||0)+1);}if(!rounds.length&&win(h))wins.set(win(h),(wins.get(win(h))||0)+1);}
 const best=(map)=>{const l=[...map].sort((x,y)=>y[1]-x[1]);return l.length&&l[0][1]>0?l.filter(x=>Math.abs(x[1]-l[0][1])<.00001).map(x=>x[0]).join(', ')+' · '+Math.round(l[0][1]*100)/100:null;};
 const winners=[...wins].sort((x,y)=>y[1]-x[1]);const victor=winners.length&&(!winners[1]||winners[0][1]>winners[1][1])?labels[winners[0][0]]:'Egalitate / fără lider unic';const idsSet=new Set(rows.map(h=>String(h._dbId))), deltas=new Map();const names=new Map((players||[]).map(p=>[String(p.id),p.name]));for(const r of ledger||[])if(idsSet.has(String(r.match_id))&&names.has(String(r.player_id))){const n=names.get(String(r.player_id));deltas.set(n,(deltas.get(n)||0)+Number(r.delta||0));}
 const out=[`*BÂRLADUL PE FUGĂ · MATCHDAY REPORT*`,rows[0]?.date||'',`${people.size} jucători · ${rows.length} confruntări${rounds.length?' · '+rounds.length+' ture':''} · ${[...g.values()].reduce((s,n)=>s+n,0)} goluri`, `🏆 ${victor}`];if(rounds.length)out.push(...[...ts].map(k=>`${labels[k]}: ${wins.get(k)||0} ture câștigate`));else for(const h of rows)out.push(`${teams(h).map(t=>labels[t.key]).join(' – ')}: ${h.score||'—'}`);if(opts.mvp)out.push('👑 MVP: '+opts.mvp);if(opts.potm)out.push('⭐ POTM: '+opts.potm);if(best(g))out.push('⚽ Golgheter: '+best(g));if(best(a))out.push('🅰️ Assisturi: '+best(a));if(best(deltas))out.push('📈 Cea mai mare creștere: '+best(deltas));if(opts.feedback)out.push('⚖️ Echilibrare: '+opts.feedback);if(opts.link)out.push('\n'+opts.link);return out.join('\n');}
 return {build,prediction,calibration,report,order,pairKey,side,teams,avg};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ArenaInsights;
