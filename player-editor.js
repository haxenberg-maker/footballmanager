/* Arena player editor — one draft and one database update per save. */
const ArenaPlayerEditor=(()=>{
 const labels={STA:'Rezistență',WRK:'Implicare',IQ:'Inteligență tactică',TMW:'Joc colectiv',PAC:'Viteză',SHO:'Șut',PAS:'Pase',DRI:'Dribling',DEF:'Apărare',PHY:'Fizic',DIV:'Plonjon',HAN:'Prindere',KIC:'Degajare',REF:'Reflexe',POS:'Poziționare',SPD:'Viteză portar'};
 const days=['Lu','Ma','Mi','Jo','Vi','Sâ','Du'], full=['Luni','Marți','Miercuri','Joi','Vineri','Sâmbătă','Duminică'];
 const normDays=a=>[...new Set((Array.isArray(a)?a:[]).map(Number).filter(x=>Number.isInteger(x)&&x>=1&&x<=7))].sort((a,b)=>a-b);
 const clamp=n=>Math.max(1,Math.min(99,Math.round(Number(n))));
 const makeDraft=p=>({name:p.name,positionPrimary:getPlayerPrimaryPos(p)||null,positionSecondary:p.positionSecondary||null,role:p.role||null,manualAttrs:{...(p.manualAttrs||{})},preferredDays:normDays(p.preferredDays),playstyles:normalizePlaystyles(p.playstyles)});
 function changes(p,d){
  const patch={}; const orig=makeDraft(p);
  if(d.name.trim()!==orig.name)patch.name=d.name.trim();
  if(d.positionPrimary!==orig.positionPrimary){patch.position_primary=d.positionPrimary; if(!d.positionPrimary)patch.role=null;}
  if(d.positionSecondary!==orig.positionSecondary)patch.position_secondary=d.positionSecondary;
  if(JSON.stringify(d.manualAttrs)!==JSON.stringify(orig.manualAttrs))patch.manual_attrs=d.manualAttrs;
  if(JSON.stringify(normDays(d.preferredDays))!==JSON.stringify(orig.preferredDays))patch.preferred_days=normDays(d.preferredDays);
  if(JSON.stringify(normalizePlaystyles(d.playstyles))!==JSON.stringify(orig.playstyles))patch.playstyles=normalizePlaystyles(d.playstyles);
  return patch;
 }
 async function persist(sb,p,d){
  const patch=changes(p,d); if(!Object.keys(patch).length)return null;
  if(!d.name.trim())throw Error('Numele nu poate fi gol.');
  if(patch.name){const check=await sb.from('players').select('id,name_aliases').eq('id',p.id).single();if(check.error)throw Error('Rulează întâi identitate_jucatori.sql: '+check.error.message);}
  const {data,error}=await sb.from('players').update(patch).eq('id',p.id).select('*').single();if(error)throw error;
  return data;
 }
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
 function button(text,cls,fn){const b=el('button',cls,text);b.type='button';b.onclick=fn;return b;}
 function mount(root,p,options){
  const admin=!!options.admin;let draft=makeDraft(p),busy=false,errorMessage='';
  root.replaceChildren();root.classList.add('ape');
  const overview=el('div','ape-overview'),big=el('strong','ape-ovr'),meta=el('div','ape-ovr-meta'),delta=el('small','ape-delta');
  meta.append(el('span','ape-kicker','RATING INDIVIDUAL'),el('strong','','Calculat din atribute'),delta);overview.append(big,meta);root.append(overview);
  const fieldset=el('fieldset','ape-fields');fieldset.disabled=!admin;root.append(fieldset);
  const section=(title,desc)=>{const s=el('section','ape-section');s.append(el('h3','',title));if(desc)s.append(el('p','ape-help',desc));fieldset.append(s);return s;};
  const profile=section('Profil','ID permanent: '+p.id),name=el('input','ape-input');name.type='text';name.value=draft.name;name.maxLength=120;name.autocomplete='off';
  const named=el('label','ape-label','Nume');named.append(name);profile.append(named);name.oninput=()=>{draft.name=name.value;refresh();};
  const conf=el('p','ape-help');profile.append(conf);if(draft.manualAttrs._guest_for){const promote=button('Transformă invitatul în jucător permanent','ape-step',()=>{delete draft.manualAttrs._guest_for;promote.hidden=true;refresh();});promote.style.width='auto';profile.append(promote);}const posgrid=el('div','ape-pos-grid');profile.append(posgrid);
  function selectPos(title,key){const l=el('label','ape-label',title),s=el('select','ape-input');s.append(new Option('Nesetată',''));Object.entries(POSITIONS).forEach(([k,v])=>s.append(new Option(k+' · '+v.label,k)));s.value=draft[key]||'';s.onchange=()=>{draft[key]=s.value||null;if(key==='positionPrimary'){draft.role=null;draft.playstyles=getPlayerPlaystyles({...p,...draft});renderAttrs();renderStyles();}refresh();};l.append(s);posgrid.append(l);return s;}
  selectPos('Poziție principală','positionPrimary');selectPos('Poziție secundară','positionSecondary');
  const attrSection=section('Atribute','Trage cursorul, tastează valoarea sau folosește − / +.');const attrs=el('div','ape-attrs');attrSection.append(attrs);
  const attrTitle=attrSection.querySelector('h3');
  const stylesSection=section('PlayStyles','Selectează stilurile reale de joc. Nu adaugă puncte OVR; ajută doar la repartizarea echipelor. La schimbarea între portar și câmp, stilurile incompatibile sunt eliminate din schiță.');
  const stylesGrid=el('div','ape-styles');stylesSection.append(stylesGrid);let styleBtns=[];
  function renderStyles(){stylesGrid.replaceChildren();styleBtns=[];const group=getPlayerPrimaryGroup({...p,...draft})==='GK'?'GK':'field';for(const [id,s] of Object.entries(ARENA_PLAYSTYLES)){if(s.group!==group)continue;const b=button('','ape-style',()=>{draft.playstyles=draft.playstyles.includes(id)?draft.playstyles.filter(x=>x!==id):normalizePlaystyles([...draft.playstyles,id]);refresh();});b.append(el('span','ape-style-icon',s.icon));const copy=el('span','ape-style-copy');copy.append(el('strong','',s.label),el('small','',s.desc));b.append(copy);stylesGrid.append(b);styleBtns.push([id,b]);}}
  const availability=section('Zile preferate','Preferințele nu marchează automat prezența.');const dayGrid=el('div','ape-days');availability.append(dayGrid);
  const dayBtns=days.map((label,i)=>{const b=button(label,'ape-day',()=>{draft.preferredDays=draft.preferredDays.includes(i+1)?draft.preferredDays.filter(x=>x!==i+1):normDays([...draft.preferredDays,i+1]);refresh();});b.title=full[i];b.setAttribute('aria-label',full[i]);dayGrid.append(b);return b;});
  const footer=el('div','ape-footer'),status=el('span','ape-save-status'),save=button('Salvează modificările','ape-save',async()=>{
   if(busy||!admin)return; if(!draft.name.trim()){name.focus();return;}
   busy=true;errorMessage='';refresh();try{await options.onSave(draft);}catch(e){errorMessage=e.message||String(e);options.onError?.(e);}finally{busy=false;refresh();}
  });
  if(admin){footer.append(status,save);root.append(footer);}
  const initial=getSmartRating(p);let controls=[];
  function renderAttrs(){attrs.replaceChildren();controls=[];const gk=getPlayerPrimaryGroup({...p,...draft})==='GK';attrTitle.textContent=gk?'Atribute portar':'Atribute jucător de câmp';const values={...eaGetManualAttrs({...p,...draft},gk),...(!gk?arenaExtraAttrs({...p,...draft}):{})};
   for(const [k,v] of Object.entries(values)){
    const row=el('div','ape-attr'),head=el('div','ape-attr-head'),title=el('span','ape-attr-name',labels[k]),code=el('small','ape-attr-code',k);head.append(title,code);const slider=el('input','ape-range');slider.type='range';slider.min=1;slider.max=99;slider.step=1;slider.value=v;slider.setAttribute('aria-label',labels[k]);
    const ctrl=el('div','ape-attr-control'),num=el('input','ape-number');num.type='number';num.inputMode='numeric';num.min=1;num.max=99;num.value=v;num.setAttribute('aria-label','Valoare '+labels[k]);
    const update=n=>{if(!Number.isFinite(Number(n))||n==='')return;const x=clamp(n);draft.manualAttrs[k]=x;num.value=x;slider.value=x;refresh();};
    const minus=button('−','ape-step',()=>update(Number(slider.value)-1)),plus=button('+','ape-step',()=>update(Number(slider.value)+1));minus.setAttribute('aria-label','Scade '+labels[k]);plus.setAttribute('aria-label','Crește '+labels[k]);
    slider.oninput=()=>update(slider.value);num.oninput=()=>{if(num.value!==''&&Number(num.value)>=1&&Number(num.value)<=99){draft.manualAttrs[k]=clamp(num.value);slider.value=draft.manualAttrs[k];refresh();}};num.onchange=()=>{if(num.value==='')num.value=slider.value;else update(num.value);};
    ctrl.append(minus,num,plus);row.append(head,ctrl,slider);attrs.append(row);controls.push({slider,num,minus,plus});
   }
  }
  function refresh(){const keys=getPlayerPrimaryGroup({...p,...draft})==='GK'?GK_ATTR_KEYS:[...EA_ATTR_KEYS,'STA','WRK','IQ','TMW'];const filled=keys.filter(k=>draft.manualAttrs[k]!=null&&Number.isFinite(Number(draft.manualAttrs[k]))).length;conf.textContent=`Atribute completate: ${filled}/${keys.length} · ${p.games||0} meciuri înregistrate${draft.manualAttrs._guest_for?' · Invitat temporar':''}. Valorile implicite nu sunt evaluări confirmate.`;const rating=getSmartRating({...p,...draft});big.textContent=rating;const diff=rating-initial;delta.textContent=diff?`${initial} → ${rating} (${diff>0?'+':''}${diff})`:'OVR · 1–99';delta.dataset.direction=diff>0?'up':diff<0?'down':'same';styleBtns.forEach(([id,b])=>b.setAttribute('aria-pressed',String(draft.playstyles.includes(id))));dayBtns.forEach((b,i)=>b.setAttribute('aria-pressed',String(draft.preferredDays.includes(i+1))));controls.forEach(({slider,num,minus,plus})=>{slider.style.setProperty('--value',`${(Number(slider.value)-1)/98*100}%`);minus.disabled=Number(slider.value)<=1;plus.disabled=Number(slider.value)>=99;});const count=Object.keys(changes(p,draft)).length;fieldset.disabled=!admin||busy;save.disabled=busy||!count||!draft.name.trim();save.textContent=busy?'Se salvează…':'Salvează modificările';if(!busy)status.textContent=errorMessage?'Eroare: '+errorMessage:count?'Modificări nesalvate':'Totul este salvat';options.onPreview?.(rating);}
  renderAttrs();renderStyles();refresh();return {dirty:()=>Object.keys(changes(p,draft)).length>0,busy:()=>busy};
 }
 return {mount,persist,changes,makeDraft,normDays};
})();
