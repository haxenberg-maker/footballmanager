importScripts('team-balance.js?v=20261203i1');
self.onmessage=({data:{pool,count,pairs,opts,modes}})=>{try{self.postMessage({variants:modes.map(([label,mode])=>({...ArenaBalance.generate(pool,count,pairs,{...opts,mode}),label}))});}catch(e){self.postMessage({error:e.message||String(e)});}};
