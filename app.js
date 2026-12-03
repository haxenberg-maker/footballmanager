const SUPABASE_URL      = 'https://lfnumwbjikiyngdxsgrk.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxmbnVtd2JqaWtpeW5nZHhzZ3JrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ1MDQ1MzEsImV4cCI6MjA5MDA4MDUzMX0.BrrmEHnOwa66hDqN-GhYCyqHqOqTAV7dswjcOVxx-wc';
const VAPID_PUBLIC_KEY  = 'YOUR_VAPID_PUBLIC_KEY';
const ADMIN_EMAIL       = 'evoluttionofall@gmail.com';

// ── Versiune build — trebuie să coincidă mereu cu ?v=... din <script src="app.js?v=...">
// din index.html. La fiecare modificare, actualizează AMBELE (aici + index.html) cu
// aceeași valoare, ca să poți confirma din consolă (F12) exact ce build a încărcat
// telefonul, fără să ghicești dacă a prins din cache versiunea veche.
const APP_VERSION = '20261202v81';
console.log(`%c⚽ app.js ${APP_VERSION} încărcat`, 'background:#1b7a43;color:#fff;font-weight:700;padding:3px 8px;border-radius:4px;');

// ── Supabase Client ──
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ── Auth State ──
let currentUser = null;
let currentProfile = null;

// ── Constants ──
const CATS = ['general','viteza','tehnica','strategie','aparare'];
const CAT_LABELS = {general:'⚽ General',viteza:'⚡ Viteză',tehnica:'🎯 Tehnică',strategie:'🧠 Strategie',aparare:'🛡️ Apărare'};
const CAT_COLORS = {general:'#8a6800',viteza:'#9c4f00',tehnica:'#3d5afe',strategie:'#00bcd4',aparare:'#2e7d32'};

// ── Player Tags System ───────────────────────────────────────────
// ── Dynamic Tags System (loaded from Supabase tags_config) ──────
let tagsConfig = []; // populated by loadTagsConfig()

// Default tags — seeded if table is empty
const DEFAULT_TAGS_CONFIG = [
    // Atac
    {label:'Șut Bun',         emoji:'🎯', type:'pos', category:'atac',    impact_attribute:'tehnica',   sort_order:1},
    {label:'Pasează Mult',    emoji:'🎭', type:'pos', category:'atac',    impact_attribute:'strategie', sort_order:2},
    {label:'Driblează',       emoji:'🌪️', type:'pos', category:'atac',    impact_attribute:'viteza',    sort_order:3},
    {label:'Finalizator',     emoji:'🥅', type:'pos', category:'atac',    impact_attribute:'tehnica',   sort_order:4},
    // Apărare
    {label:'Stă în Spate',    emoji:'🏰', type:'pos', category:'aparare', impact_attribute:'aparare',   sort_order:5},
    {label:'Pune Corpul',     emoji:'🧱', type:'pos', category:'aparare', impact_attribute:'aparare',   sort_order:6},
    {label:'Interceptează',   emoji:'✋', type:'pos', category:'aparare', impact_attribute:'strategie', sort_order:7},
    {label:'Dur',             emoji:'🔥', type:'neg', category:'aparare', impact_attribute:'aparare',   sort_order:8},
    // Efort
    {label:'Aleargă Mult',    emoji:'💪', type:'pos', category:'efort',   impact_attribute:'viteza',    sort_order:9},
    {label:'Rapid',           emoji:'⚡', type:'pos', category:'efort',   impact_attribute:'viteza',    sort_order:10},
    {label:'Static',          emoji:'🪨', type:'neg', category:'efort',   impact_attribute:'viteza',    sort_order:11},
    {label:'Pivot',           emoji:'🔄', type:'pos', category:'efort',   impact_attribute:'tehnica',   sort_order:12},
    // Portar
    {label:'Reflexe',         emoji:'🧤', type:'pos', category:'portar',  impact_attribute:'aparare',   sort_order:13},
    {label:'Iese pe Inter.',  emoji:'🎮', type:'pos', category:'portar',  impact_attribute:'strategie', sort_order:14},
    {label:'Spectaculos',     emoji:'🌟', type:'neu', category:'portar',  impact_attribute:'tehnica',   sort_order:15},
    // Negative
    {label:'Nu pasează',      emoji:'🤡', type:'neg', category:'negativ', impact_attribute:'strategie', sort_order:16},
    {label:'Picior de lemn',  emoji:'🦵', type:'neg', category:'negativ', impact_attribute:'tehnica',   sort_order:17},
    {label:'Obosește repede', emoji:'🪫', type:'neg', category:'negativ', impact_attribute:'aparare',   sort_order:18},
];

const CAT_LABELS_CONFIG = {atac:'⚽ Atac',aparare:'🛡️ Apărare',efort:'🏃 Efort',portar:'🧤 Portar',mentalitate:'💡 Mentalitate / IQ',fizic:'💪 Profil Fizic',executie:'🎯 Execuție',pozitionare:'📍 Poziționare',negativ:'❌ Negative'};

async function loadTagsConfig(){
    // Always fetch from Supabase (no localStorage cache) so tw_weight is always fresh
    try{
        const{data,error}=await sb.from('tags_config').select('*').order('sort_order');
        if(error) throw error;
        if(data?.length){
            tagsConfig=data;
        } else {
            const{data:seeded}=await sb.from('tags_config').insert(DEFAULT_TAGS_CONFIG).select();
            tagsConfig=seeded||DEFAULT_TAGS_CONFIG.map((t,i)=>({...t,id:i+1}));
        }
    }catch(e){
        console.warn('tags_config load failed, using defaults:',e.message);
        tagsConfig=DEFAULT_TAGS_CONFIG.map((t,i)=>({...t,id:i+1}));
    }
    buildPTById();
}

let PT_BY_ID = {};
function buildPTById(){ PT_BY_ID=Object.fromEntries(tagsConfig.map(t=>[String(t.id),t])); }

function tagById(id){ return PT_BY_ID[String(id)] || null; }

// Map selected tag IDs → old numeric columns for DB compat
function tagsToColumns(tagIds, general){
    const cols={viteza:general,tehnica:general,strategie:general,aparare:general};
    (tagIds||[]).forEach(id=>{
        const t=tagById(id); if(!t) return;
        const attr=t.impact_attribute;
        // 'general' impact → affects all attributes equally
        const targets = (!attr || attr==='general')
            ? ['viteza','tehnica','strategie','aparare']
            : [attr];
        targets.forEach(a=>{
            if(t.type==='pos') cols[a]=Math.max(cols[a],8);
            else if(t.type==='neg') cols[a]=Math.min(cols[a],3);
        });
    });
    return cols;
}

// getPlayerActiveTagObjects → definit în smart-rating.js

// Returns array of tag IDs (backward compat)
function getPlayerTags(p){
    return getPlayerActiveTagObjects(p).map(t=>t.id);
}

// Render tag badges (👑 = status setat de admin)
function renderTagBadges(tagObjsOrIds){
    if(!tagObjsOrIds?.length) return '';
    return tagObjsOrIds.map(item=>{
        // Accept both objects {id,tag,adminSet} and plain strings
        const isObj = typeof item === 'object';
        const id = isObj ? item.id : String(item);
        const t = isObj ? item.tag : tagById(id);
        if(!t) return '';
        const cls = t.type==='pos'?'tag-pos':t.type==='neg'?'tag-neg':'tag-neu';
        return `<span class="ptag ${cls} crown">👑 ${t.emoji} ${t.label}</span>`;
    }).join('');
}

// ── Archetype System (kept for backward compat) ───────────────────
const ARCHETYPES_STRENGTH = {
    viteza:    {icon:'⚡', label:'Vitezoman'},
    aparare:   {icon:'🛡️', label:'Zid'},
    tehnica:   {icon:'🎯', label:'Playmaker'},
    strategie: {icon:'🧠', label:'Creierul'},
};
const ARCHETYPES_WEAKNESS = {
    viteza:    {icon:'🐌', label:'Lent'},
    tehnica:   {icon:'🧱', label:'Picior de lemn'},
    strategie: {icon:'👤', label:'Solist'},
    aparare:   {icon:'🪫', label:'Fără condiție'},
};
// Map from status id → archetype definition
const ARCH_STR_BY_ID = {
    vitezoman:  {icon:'⚡',label:'Vitezoman'},
    zid:        {icon:'🛡️',label:'Zid'},
    playmaker:  {icon:'🎯',label:'Playmaker'},
    creierul:   {icon:'🧠',label:'Creierul'},
    finalizator:{icon:'🥅',label:'Finalizator'},
};
const ARCH_WEAK_BY_ID = {
    lent:       {icon:'🐌',label:'Lent'},
    piciorlemn: {icon:'🧱',label:'Picior de lemn'},
    solist:     {icon:'👤',label:'Solist'},
    fara_cond:  {icon:'🪫',label:'Fără condiție'},
};
// Map from category → strength/weakness (for auto-calc)
const CAT_TO_STR  = {viteza:'vitezoman',aparare:'zid',tehnica:'playmaker',strategie:'creierul'};
const CAT_TO_WEAK = {viteza:'lent',tehnica:'piciorlemn',strategie:'solist',aparare:'fara_cond'};

function getPlayerArchetype(p){
    // Admin-set has priority
    if(p.mainStatus || p.negativeStatus){
        return {
            strength: p.mainStatus    ? ARCH_STR_BY_ID[p.mainStatus]    : null,
            weakness: p.negativeStatus? ARCH_WEAK_BY_ID[p.negativeStatus]: null,
            adminSet: true
        };
    }
    // Auto-compute from ratings
    if(p.ratings.length < 2) return null;
    const cats = ['viteza','tehnica','strategie','aparare'];
    const avgs = {};
    cats.forEach(c => avgs[c] = p.ratings.reduce((s,r)=>s+(r[c]||5),0)/p.ratings.length);
    const sorted = cats.slice().sort((a,b)=>avgs[b]-avgs[a]);
    const maxCat = sorted[0], minCat = sorted[sorted.length-1];
    const spread = avgs[maxCat] - avgs[minCat];
    if(spread < 1.2) return null;
    return {
        strength: ARCH_STR_BY_ID[CAT_TO_STR[maxCat]],
        weakness: ARCH_WEAK_BY_ID[CAT_TO_WEAK[minCat]],
        adminSet: false
    };
}
// EA_TAG_BONUS_CAP, EA_TAG_BONUS_SCALE, GOAL_BONUS_WEIGHT, EA_FORM_* —
// toate definite (mutabile) în smart-rating.js, în registrul ALGO_FIELDS.
// Panoul din Setări generează UI-ul automat din acel registru, ca toate
// "cadranele" formulei OVR (Tag-uri, Win Rate, Chimie, POTM, MVP,
// Activitate, Dezechilibru, Goluri) să fie vizibile și reglabile
// dintr-un singur loc — atributele de bază (PAC/SHO/PAS/DRI/DEF/PHY)
// rămân manuale, per jucător, din modalul lui.
async function loadAlgoSettings(){
    try{
        const {data} = await sb.from('algo_settings').select('key,value');
        applyAlgoSettingsRows(data);
    }catch(e){ console.warn('loadAlgoSettings:', e.message); }
}
// buildTWFromConfig/saveTagWeights au fost eliminate — tw_weight
// (coeficientul vechi "doar rating" per tag) nu mai e citit de
// formulă; `tag.effects` (in-line, fără profil extern) e acum SINGURUL
// lucru care contează din tag-uri, și alimentează direct atributele EA.
function t_cfg_find(id){ return tagsConfig.find(t=>t.id===id); }
let siteTitle = localStorage.getItem('site_title') || 'Arena Friends FC';
const DEFAULT_PLAYERS = ["Vlad Galatanu","Cristi Stan","Potirniche Ionut","Andrei Magazin Dez","Vlad Stan","Gabi Balan","Tudor","Andrei Rascu","Andrei Stan","Adrian Prisecaru","Om Vlad Stan 1","Om Vlad Stan 2"];
const today = new Date().toLocaleDateString('ro-RO');

// ── App State ──
// ── 2 meciuri programate în paralel: slot 1 / slot 2, fiecare cu data + prezența lui.
// db.nextMatch rămâne un alias către meciul ACTIV (db.matches[db.activeMatch]), deci tot
// codul vechi (lobby, prezență, echipe, scenarii) lucrează automat pe meciul selectat.
function blankMatch(){ return {date:null,time:null,location:null,confirmedIds:[],absentIds:[],teams:null,planning:null}; }
function rowToMatch(r){ return r ? {date:r.match_date,time:r.match_time,location:r.location,confirmedIds:r.confirmed_ids||[],absentIds:r.absent_ids||[],teams:r.teams||null,planning:r.planning||null} : blankMatch(); }
function makeDb(base){
    const d = Object.assign({players:[],history:[]}, base||{});
    const m = d.matches || {};
    d.matches = {1: m[1] || d.nextMatch || blankMatch(), 2: m[2] || blankMatch()};
    d.activeMatch = d.activeMatch===2 ? 2 : 1;
    delete d.nextMatch;
    Object.defineProperty(d,'nextMatch',{enumerable:false,configurable:true,
        get(){ return this.matches[this.activeMatch]; }, set(v){ this.matches[this.activeMatch]=v; }});
    return d;
}
let db = makeDb();
// ⭐ Rating trend (clasament.html → profil jucător) — ultimul rating salvat per
// jucător, ca să nu inserăm un rând nou în player_rating_history dacă nu s-a
// schimbat nimic (evită umplerea tabelului la fiecare recalculare/load).
let lastRatingSnapshot = {};
let lobbySearchQuery = ''; // filtrul de căutare din secțiunea de prezență
const WEEKDAYS = ['Luni','Marți','Miercuri','Joi','Vineri','Sâmbătă','Duminică'];
const WEEKDAY_SHORT = ['Lu','Ma','Mi','Jo','Vi','Sâ','Du'];
const lobbyAllDays = new Map(); // override temporar, separat pentru fiecare slot și dată
let weekdayDraft = new Map();
let weekdaySaving = false;
let profileWeekdayDraft = [];
let profileWeekdaySaving = false;
let currentPlayerId = null;
let selectedCats = {general:null,viteza:null,tehnica:null,strategie:null,aparare:null};
let activeCatTab = 'general', ratingChartInstance = null, csvParsed = null;
let detailsOpen=false, ratingsListOpen=false;
let qvVotes = {}, confirmCallback = null;
let statsVisible = localStorage.getItem('dash_stats_visible') !== 'false';
let wrStatsVisible = localStorage.getItem('dash_wrstats_visible') !== 'false';
let tagsVisible  = localStorage.getItem('dash_tags_visible')  !== 'false';
let rolesVisible = localStorage.getItem('dash_roles_visible') !== 'false';
let milestonesVisible = localStorage.getItem('dash_milestones_visible') !== 'false';
let speedVisible = localStorage.getItem('dash_speed_visible') !== 'false';
// Atributele EA (PAC/SHO/PAS/DRI/DEF/PHY) pe cardurile mici — vizibile
// implicit (cerute explicit), admin poate ascunde din buton dacă aglomerează.
// V8.1: restore attributes once, then respect the user's explicit choice.
if(localStorage.getItem('arena-index-attrs-v81')!=='1'){localStorage.setItem('dash_attrs_visible','true');localStorage.setItem('arena-index-attrs-v81','1');}
let attrsVisible = localStorage.getItem('dash_attrs_visible') !== 'false';
let pushPlayerName = localStorage.getItem('pushPlayerName') || null;


function isAdmin() {
    if (!currentUser) return false;
    if (currentUser.email === ADMIN_EMAIL) return true;
    if (currentProfile?.role === 'admin') return true;
    return false;
}

function applyRoleUI() {
    // Apply site title
    const titleEl = document.getElementById('clubTitle');
    if (titleEl && siteTitle) titleEl.textContent = siteTitle;
    document.title = siteTitle || 'Arena Friends FC';
    const admin = isAdmin();
    document.body.classList.toggle('is-admin', admin);
    document.body.classList.toggle('is-player', !admin);

    // User bar
    const bar = document.getElementById('userBar');
    bar.style.display = 'flex';
    document.getElementById('userBarEmail').textContent = currentUser?.email || '';
    const roleEl = document.getElementById('userBarRole');
    roleEl.textContent = admin ? '👑 Admin' : '⚽ Jucător';
    roleEl.className = 'user-bar-role ' + (admin ? 'role-admin' : 'role-player');

    // Show linked player name
    const playerEl = document.getElementById('userBarPlayer');
    if (!admin && currentProfile?.player_id) {
        const p = db.players.find(x => x.id == currentProfile.player_id);
        playerEl.textContent = p ? '→ ' + p.name : '';
    } else {
        playerEl.textContent = '';
    }

    // Show Conturi tab only for admin
    document.getElementById('tabAccounts').style.display = admin ? 'block' : 'none';
}

// Auth tab switch
function switchAuthTab(tab) {
    document.getElementById('tabLogin').classList.toggle('active', tab==='login');
    document.getElementById('tabRegister').classList.toggle('active', tab==='register');
    document.getElementById('authLoginPanel').style.display = tab==='login' ? 'block' : 'none';
    document.getElementById('authRegisterPanel').style.display = tab==='register' ? 'block' : 'none';
    document.getElementById('authError').classList.remove('show');
}

function showAuthError(msg) {
    const el = document.getElementById('authError');
    el.textContent = msg; el.classList.add('show');
}

async function doLogin() {
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    if (!email || !password) { showAuthError('Completează email și parolă.'); return; }
    showLoading(true);
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    showLoading(false);
    if (error) { showAuthError(error.message); return; }
    await onAuthSuccess(data.user);
}

async function doRegister() {
    const name = document.getElementById('regName').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const password = document.getElementById('regPassword').value;
    if (!name || !email || !password) { showAuthError('Completează toate câmpurile.'); return; }
    if (password.length < 6) { showAuthError('Parola trebuie să aibă minim 6 caractere.'); return; }
    showLoading(true);
    const { data, error } = await sb.auth.signUp({ email, password });
    showLoading(false);
    if (error) { showAuthError(error.message); return; }
    if (data.user) {
        // Create profile
        await sb.from('profiles').insert({
            id: data.user.id, email, display_name: name,
            role: email === ADMIN_EMAIL ? 'admin' : 'player'
        });
        await onAuthSuccess(data.user);
        showToast('✅ Cont creat! Bine ai venit, ' + name + '!');
    } else {
        showAuthError('Verifică emailul pentru confirmare.');
    }
}

async function doLogout() {
    await sb.auth.signOut();
    currentUser = null; currentProfile = null;
    document.getElementById('userBar').style.display = 'none';
    document.body.classList.remove('is-admin','is-player');
    document.getElementById('authOverlay').classList.remove('hidden');
}

async function onAuthSuccess(user) {
    currentUser = user;
    // Load or create profile
    let { data: profile } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (!profile) {
        // Auto-create profile if missing (e.g. first login after manual DB insert)
        const role = user.email === ADMIN_EMAIL ? 'admin' : 'player';
        const { data: newProfile } = await sb.from('profiles').insert({
            id: user.id, email: user.email, role, display_name: user.email
        }).select().single();
        profile = newProfile;
    }
    // Force admin role for admin email regardless of DB
    if (user.email === ADMIN_EMAIL && profile) profile.role = 'admin';
    currentProfile = profile;
    document.getElementById('authOverlay').classList.add('hidden');
    await loadAll();
    setupRealtime();
    applyRoleUI();
    initMobile();
    initSwipe();
    applyThreeTeamUI();
    setTimeout(async () => {
        await checkPresenceModal();
    }, 800);
}


let arenaDynamicInFlight=null;
let arenaInsightRevision=null,arenaInsightLedger=[],arenaInsightCache=null;
async function arenaInsightRefresh(revision){
 if(arenaInsightRevision===revision)return;
 try{const rows=[];for(let from=0;from<2500;){const {data,error}=await sb.from('arena_dynamic_history').select('match_id,player_id,sequence_no,expected,outcome,approximate,fixed_keeper').order('sequence_no',{ascending:false}).order('player_id').range(from,from+499);if(error)throw error;if(!data?.length)break;rows.push(...data);from+=data.length;}
 arenaInsightLedger=rows;arenaInsightRevision=revision;arenaInsightCache=null;}catch(e){console.warn('Chemistry 2.0 indisponibilă:',e.message);arenaInsightLedger=[];arenaInsightCache=null;}
}
function arenaInsightChemistry(){if(!arenaInsightCache||arenaInsightCache.history!==db.history||arenaInsightCache.players!==db.players){arenaInsightCache={history:db.history,players:db.players,chemistry:ArenaInsights.build(db.history,arenaInsightLedger,db.players).chemistry};}return arenaInsightCache.chemistry;}
function arenaPredictionHtml(groups,has3){const keys=has3?['orange','green','bench']:['orange','green'];const snap=arenaBalanceSnapshot();const pred=ArenaInsights.prediction(keys.map(k=>snap.players.filter(p=>p.status===k&&!arenaIsFixedGK(p.id))));if(!pred.length)return '';return '<div style="padding:9px;border:1px solid #d5c6a9;border-radius:9px;margin:8px 0;background:#fffaf0;color:#3a2f1f"><b style="font-size:.77rem">Predicție înainte de joc</b>'+pred.map((p,i)=>'<div style="display:flex;justify-content:space-between;font-size:.73rem;margin:5px 0"><span>'+groups[keys[i]].name+' · '+p.mean.toFixed(1)+' OVR</span><strong>'+ (100*p.p).toFixed(1)+'%</strong></div>').join('')+'<small style="font-size:.62rem">Estimare orientativă a primului loc, din OVR efectiv; presupune loturi comparabile. Nu este probabilitate calibrată. Portarii ficși sunt comuni.</small></div>';}

async function arenaDynamicRefresh(quiet=false){
 if(!db.players.some(p=>p.dynamicAvailable))return true;
 if(arenaDynamicInFlight)return arenaDynamicInFlight;
 arenaDynamicInFlight=(async()=>{try{
  const state=await sb.from('arena_dynamic_state').select('revision,applied_revision').eq('id',1).maybeSingle();
  if(state.error||!state.data)throw Error(state.error?.message||'Stare rating indisponibilă');
  if(state.data.revision!==state.data.applied_revision){if(!isAdmin())throw Error('Recalculare necesară');const retry=await sb.rpc('arena_dr_refresh');if(retry.error||retry.data?.ok===false)throw Error(retry.error?.message||retry.data?.error||'Recalculare eșuată');}
  await arenaInsightRefresh(state.data.revision);
  const updated=await sb.from('players').select('id,arena_dynamic_rating,arena_dynamic_last_delta');if(updated.error)throw updated.error;
  const dm=new Map((updated.data||[]).map(r=>[String(r.id),r]));db.players.forEach(p=>{const r=dm.get(String(p.id));if(r){p.dynamicRating=Number(r.arena_dynamic_rating)||0;p.dynamicLastDelta=Number(r.arena_dynamic_last_delta)||0;}});return true;
 }catch(e){console.warn('Dynamic Rating:',e.message);if(!quiet)showToast('⚠️ Dynamic Rating neactualizat. Verifică Setări → Algoritm.');return false;}finally{arenaDynamicInFlight=null;}})();return arenaDynamicInFlight;
}
async function loadAll() {
    showLoading(true);
    try {
        // Legacy status definitions are no longer loaded or seeded.
        await loadMilestoneConfig();
        await loadAlgoSettings();
        _algoSnapshot = snapshotAlgoFields(); // baseline pt preview "înainte/după"
        await loadScenarios();
        await loadTeamConfigs(); // ← load team names + colors from Supabase

        // Ultimul rating salvat per jucător (player_rating_history) — folosit de
        // snapshotPlayerRatings() ca să insereze un rând nou DOAR dacă ratingul
        // s-a schimbat efectiv față de ultima recalculare. Best-effort: dacă
        // tabelul nu există încă, doar dezactivăm snapshot-ul, nu blocăm loadAll.
        try {
            const { data: ratingHistRows, error: rhErr } = await sb
                .from('player_rating_history')
                .select('player_id,rating,created_at')
                .order('created_at', { ascending:false });
            if (rhErr) throw rhErr;
            lastRatingSnapshot = {};
            (ratingHistRows||[]).forEach(r => {
                if (!(r.player_id in lastRatingSnapshot)) lastRatingSnapshot[r.player_id] = r.rating;
            });
        } catch(e){ console.warn('player_rating_history load:', e.message); }

        // Players + Ratings (joined)
        const { data: playersRaw, error: pe } = await sb
            .from('players')
            .select('*, ratings(*)')
            .order('id');
        if (pe) throw pe;

        db.players = (playersRaw || []).map(rowToPlayer);
        if (isAdmin() && db.players.some(p=>p.dynamicAvailable)) await arenaDynamicRefresh(false);
        const pushIdentity=identityPlayer(pushPlayerName,localStorage.getItem('pushPlayerId'));
        if(pushIdentity){pushPlayerName=pushIdentity.name;localStorage.setItem('pushPlayerName',pushIdentity.name);localStorage.setItem('pushPlayerId',String(pushIdentity.id));}


        // If empty DB — seed default players
        if (db.players.length === 0) {
            await seedDefaultPlayers();
            const { data: seeded } = await sb.from('players').select('*, ratings(*)').order('id');
            db.players = (seeded || []).map(rowToPlayer);
        }

        // Match history — doar sezonul curent (nearhivat); sezoanele salvate se
        // încarcă separat, la cerere, din viewSeasons()/openSeasonArchive()
        let histRaw = null;
        {
            const r = await sb.from('match_history').select('*').is('season', null).order('created_at', { ascending: false });
            if (r.error) {
                // Coloana 'season' probabil nu există încă (migrare SQL neefectuată) — fallback la toate meciurile
                const r2 = await sb.from('match_history').select('*').order('created_at', { ascending: false });
                histRaw = r2.data;
            } else {
                histRaw = r.data;
            }
        }

        // Load match_goals in bulk — one query for all matches
        // IMPORTANT: select('*') aici, NU o listă explicită de coloane — o listă
        // explicită (ex. 'match_id,player_name,team,goals,is_penalty') cădea cu
        // eroare 400 (cache de schemă PostgREST neactualizat pentru coloanele nou
        // adăugate). select('*') e sigur indiferent ce coloane există.
        let goalsPerMatch = {};
        try {
            const { data: allGoals, error } = await sb.from('match_goals').select('*');
            if (error) throw error;
            (allGoals || []).forEach(g => {
                if (!goalsPerMatch[g.match_id]) goalsPerMatch[g.match_id] = [];
                goalsPerMatch[g.match_id].push(g);
            });
        } catch(e) { console.warn('match_goals load:', e.message); }

        // Funcție reutilizabilă — mapează un rând brut din match_history (+ golurile
        // lui din match_goals) în forma internă folosită de db.history. Extrasă aici
        // ca să nu se DUPLICE mai jos, la calculul realizărilor istorice (care rulează
        // pe TOATĂ istoria, nu doar sezonul curent — vezi blocul "Realizări istorice").
        function mapMatchHistoryRow(h, goalsPerMatchLocal){
            const goals = (goalsPerMatchLocal[h.id] || []).map(identityGoal);
            // Aggregate goals per player for top scorer — golurile de penalty (is_penalty:true)
            // se țin STRICT separat, nu se adună la golurile normale.
            const playerGoals = {};
            const playerPenaltyGoals = {};
            const playerConceded = {}; // { playerName: goluri primite (manual, per jucător — de obicei portar) }
            const playerAssists = {}; // pentru MVP (goluri + asisturi + minute)
            goals.forEach(g => {
                if (g.is_penalty) {
                    playerPenaltyGoals[g.player_name] = (playerPenaltyGoals[g.player_name]||0) + (g.goals||1);
                } else {
                    playerGoals[g.player_name] = (playerGoals[g.player_name]||0) + (g.goals||1);
                }
                if (g.assist_name && !g.is_penalty) {
                    playerAssists[g.assist_name] = (playerAssists[g.assist_name]||0) + 1;
                }
                if ((g.goals_conceded||0) > 0) {
                    playerConceded[g.player_name] = (playerConceded[g.player_name]||0) + g.goals_conceded;
                }
            });
            const topEntries = Object.entries(playerGoals).sort((a,b)=>b[1]-a[1]);
            const topScorer = topEntries[0] ? { name: topEntries[0][0], goals: topEntries[0][1] } : null;
            // Goals per team (goluri normale — fără penalty)
            const teamGoals = { orange:0, green:0, black:0 };
            goals.forEach(g => { if(!g.is_penalty && teamGoals[g.team]!==undefined) teamGoals[g.team] += (g.goals||1); });
            return {
                _dbId: h.id, balanceSnapshotId:h.balance_snapshot_id||null, liveSessionKey:h.live_session_key||null, goalsTotalA:h.goals_total_a??null, goalsTotalB:h.goals_total_b??null,
                createdAt: h.created_at || null, // pentru ordonarea cronologică a sesiunilor de 3 echipe
                manualMvpId: h.manual_mvp_player_id!=null ? h.manual_mvp_player_id : null, // suprascriere/ștergere MVP din setari.html — necesar pentru sincronizarea mvpCount cu Smart Rating
                mvpCleared: !!h.mvp_cleared, // "Niciun MVP" setat explicit (coloană separată, nu mai e -1 în manual_mvp_player_id — vezi computeSessionMvpWinner)
                manualPotmId: h.manual_potm_player_id!=null ? h.manual_potm_player_id : null, // suprascriere POTM din setari.html — necesar pentru numărarea per sesiune (nu per pereche) mai jos
                date: h.date, winner: h.winner, score: h.score,
                imbalanced: h.imbalanced||false,
                startedAt: h.started_at||null, endedAt: h.ended_at||null,
                orangePlayers: identityTeam(h.orange_players,h.identity_roster?.orange_players),
                greenPlayers: identityTeam(h.green_players,h.identity_roster?.green_players),
                blackPlayers: identityTeam(h.black_players,h.identity_roster?.black_players),
                roundsDetail: identityRounds(h.rounds_detail) || null, // istoric ture (doar meciuri mod 3 echipe)
                playerGoals,   // { playerName: goalsScored } — folosit la editarea meciului
                playerAssists, // { playerName: assists } — pentru MVP (goluri + asisturi + minute)
                playerPenaltyGoals, // { playerName: goluriPenalty } — SEPARAT de playerGoals
                playerConceded, // { playerName: goluriPrimite } — manual, per jucător (de obicei portar)
                topScorer,   // { name, goals } or null
                teamGoals,   // { orange, green, black }
            };
        }

        db.history = (histRaw || []).map(h => mapMatchHistoryRow(h, goalsPerMatch))
            .sort((a, b) => parseDateToObj(b.date) - parseDateToObj(a.date));

        // ── POTM & MVP per jucător — pentru componentele noi din Smart Rating.
        // Scopate automat la sezonul curent, pentru că se calculează din histRaw
        // (deja filtrat cu .is('season', null) mai sus) — meciurile arhivate nu
        // contribuie, la fel ca restul statisticilor.
        try {
            const currentSeasonIds = new Set((histRaw||[]).map(h=>h.id));

            // POTM: câștigătorul fiecărei SESIUNI (nu al fiecărei perechi) —
            // suprascrierea manuală are prioritate, altfel jucătorul cu cele mai
            // multe voturi adunate din toate perechile sesiunii. La o sesiune de
            // 3 echipe (3 perechi), numărarea veche (per rând din histRaw) putea
            // da 2 POTM-uri pentru ACEEAȘI sesiune dacă același jucător câștiga
            // votul pe 2 din cele 3 perechi — inconsecvent cu mvpCount (deja
            // grupat pe sesiune, mai jos) și cu potmCount din clasament.html.
            const { data: potmRaw } = await sb.from('potm_votes').select('match_id,voted_player_id');
            const potmVotesByMatch = {};
            (potmRaw||[]).forEach(v=>{
                if(!currentSeasonIds.has(v.match_id)) return;
                if(!potmVotesByMatch[v.match_id]) potmVotesByMatch[v.match_id] = {};
                potmVotesByMatch[v.match_id][v.voted_player_id] = (potmVotesByMatch[v.match_id][v.voted_player_id]||0)+1;
            });
            const potmCountById = {};
            groupHistoryForDisplay(db.history).forEach(item => {
                const votes = {};
                let manualId = null;
                item.rows.forEach(h => {
                    if (manualId == null && h.manualPotmId != null) manualId = h.manualPotmId;
                    const c = potmVotesByMatch[h._dbId] || {};
                    Object.entries(c).forEach(([pid,n]) => { votes[pid] = (votes[pid]||0) + n; });
                });
                let winnerId = manualId;
                if (winnerId == null) {
                    const sorted = Object.entries(votes).sort((a,b)=>b[1]-a[1]);
                    if (sorted.length) winnerId = parseInt(sorted[0][0]);
                }
                if (winnerId != null) potmCountById[winnerId] = (potmCountById[winnerId]||0)+1;
            });
            db.players.forEach(p=>{ p.potmCount = potmCountById[p.id] || 0; });
        } catch(e){ console.warn('potm count load:', e.message); db.players.forEach(p=>{ p.potmCount = p.potmCount||0; }); }

        try {
            // MVP: NU mai e din voturile colegilor (mvp_votes, sistem eliminat) —
            // e "MVP din meciuri" (goluri + minute/90), calculat per sesiune, cu
            // suprascrierea/ștergerea manuală din setari.html respectată. Înainte,
            // acest calcul rămânea legat de mvp_votes, deci schimbarea sau ștergerea
            // unui MVP din setari.html nu se reflecta niciodată în OVR (Form Rating).
            const mvpCountByName = {};
            groupHistoryForDisplay(db.history).forEach(item => {
                const winner = computeSessionMvpWinner(item.rows);
                if (winner) mvpCountByName[winner.name] = (mvpCountByName[winner.name]||0) + 1;
            });
            db.players.forEach(p=>{ p.mvpCount = mvpCountByName[p.name] || 0; });
        } catch(e){ console.warn('mvp count load:', e.message); db.players.forEach(p=>{ p.mvpCount = p.mvpCount||0; }); }

        // ── Realizări istorice (TOATE sezoanele) — pentru bonusul separat
        // "🏆 Realizări istorice" din Form Rating (eaComputeCareerAchievementsDelta,
        // smart-rating.js). Spre deosebire de p.potmCount/p.mvpCount de mai sus
        // (strict sezonul curent), aici recalculăm POTM/MVP pe ÎNTREAGA istorie
        // (fără filtrul .is('season', null)) + numărăm premiile custom din
        // player_awards (tabel neseasonat — deja acoperă toate sezoanele).
        try {
            const { data: allHistRaw } = await sb.from('match_history').select('*').order('created_at', { ascending: false });
            const careerHistory = (allHistRaw || []).map(h => mapMatchHistoryRow(h, goalsPerMatch))
                .sort((a, b) => parseDateToObj(b.date) - parseDateToObj(a.date));

            const { data: allPotmRaw } = await sb.from('potm_votes').select('match_id,voted_player_id');
            const potmVotesByMatchAll = {};
            (allPotmRaw||[]).forEach(v=>{
                if(!potmVotesByMatchAll[v.match_id]) potmVotesByMatchAll[v.match_id] = {};
                potmVotesByMatchAll[v.match_id][v.voted_player_id] = (potmVotesByMatchAll[v.match_id][v.voted_player_id]||0)+1;
            });
            const careerPotmById = {};
            groupHistoryForDisplay(careerHistory).forEach(item => {
                const votes = {}; let manualId = null;
                item.rows.forEach(h => {
                    if (manualId == null && h.manualPotmId != null) manualId = h.manualPotmId;
                    const c = potmVotesByMatchAll[h._dbId] || {};
                    Object.entries(c).forEach(([pid,n]) => { votes[pid] = (votes[pid]||0) + n; });
                });
                let winnerId = manualId;
                if (winnerId == null) {
                    const sorted = Object.entries(votes).sort((a,b)=>b[1]-a[1]);
                    if (sorted.length) winnerId = parseInt(sorted[0][0]);
                }
                if (winnerId != null) careerPotmById[winnerId] = (careerPotmById[winnerId]||0)+1;
            });

            const careerMvpByName = {};
            groupHistoryForDisplay(careerHistory).forEach(item => {
                const winner = computeSessionMvpWinner(item.rows);
                if (winner) careerMvpByName[winner.name] = (careerMvpByName[winner.name]||0) + 1;
            });

            const { data: awardsRaw } = await sb.from('player_awards').select('player_id');
            const careerAwardsById = {};
            (awardsRaw||[]).forEach(a => { careerAwardsById[a.player_id] = (careerAwardsById[a.player_id]||0) + 1; });

            db.players.forEach(p => {
                p.careerPotmCount = careerPotmById[p.id] || 0;
                p.careerMvpCount = careerMvpByName[p.name] || 0;
                p.careerAwardsCount = careerAwardsById[p.id] || 0;
            });
        } catch(e){
            console.warn('career achievements load:', e.message);
            db.players.forEach(p=>{ p.careerPotmCount=p.careerPotmCount||0; p.careerMvpCount=p.careerMvpCount||0; p.careerAwardsCount=p.careerAwardsCount||0; });
        }

        // Next match
        const { data: nms,error:nmErr } = await sb.from('next_match').select('*').in('id',[1,2]);
        if(nmErr)throw nmErr;
        arenaSyncAvailable=(nms||[]).some(r=>Object.hasOwn(r,'planning'));arenaSyncVerified=true;
        applyMatchRows(nms);
        await checkLiveStatus();

        setConnected(true);
        _antiSynergyPairs = getAntiSynergyPairs();
        _nemesisPairs = getNemesisPairs();
        render();

        // 📈 Istoric rating (graficul din clasament.html → profil jucător).
        // Înainte, snapshotPlayerRatings() rula DOAR din recalculateAllPlayerStats()
        // — adică doar la editarea/ștergerea unui meci sau la apăsarea manuală
        // pe „Recalculează statistici". Un meci jucat normal (salvat din
        // live.html) sau o notă nouă de la un jucător NU declanșau nimic, deci
        // fiecare jucător ajungea cu 0-1 rânduri și graficul rămânea gol. Acum
        // înregistrăm și la fiecare încărcare a paginii, DOAR pentru admin (ca
        // să nu scrie în tabel toți invitații deodată). Funcția inserează un
        // rând doar dacă ratingul s-a schimbat față de ultimul salvat.
        if (isAdmin()) snapshotPlayerRatings();
    } catch (err) {
        arenaSyncVerified=false;setConnected(false);
        showToast('❌ Eroare conectare DB: ' + (err.message||err), '');
        // Fallback la localStorage dacă există
        const local = localStorage.getItem('fb_club_v6');
        if (local) { try { db = makeDb(JSON.parse(local)); render(); } catch(_){} }
    } finally {
        showLoading(false);
    }
}

// Identitate permanentă: ID prioritar, alias exact unic pentru istoricul vechi.
function identityPlayer(name, id){
    if(id != null && id !== ''){
        const p=db.players.find(x=>String(x.id)===String(id));
        if(p) return p;
    }
    if(typeof name!=='string' || !name.trim()) return null;
    const matches=db.players.filter(p=>p.name===name || (p.nameAliases||[]).includes(name));
    return matches.length===1 ? matches[0] : null;
}
function identityName(name,id){return identityPlayer(name,id)?.name ?? name;}
function identityTeam(names, ids){
    return (Array.isArray(names)?names:[]).map((n,i)=>identityName(n,Array.isArray(ids)&&ids.length===names.length?ids[i]:null));
}
function identityGoal(g){return {...g,player_name:identityName(g.player_name,g.identity_player_id),assist_name:identityName(g.assist_name,g.identity_assist_id)};}
function identityRounds(rounds){
    if(!Array.isArray(rounds)) return rounds;
    return rounds.map(r=>({...r,goals:Array.isArray(r.goals)?r.goals.map(identityGoal):r.goals,penalty_shots:Array.isArray(r.penalty_shots)?r.penalty_shots.map(identityGoal):r.penalty_shots}));
}

function rowToPlayer(p) {
    return {
        id: p.id, name: p.name, nameAliases: Array.isArray(p.name_aliases) ? p.name_aliases : [], status: p.status||'bench', role: p.role||null,
        preferredDays: normalizePreferredDays(p.preferred_days),
        playstyles: normalizePlaystyles(p.playstyles),
        positionPrimary: p.position_primary || null,
        positionSecondary: p.position_secondary || null,
        wins: p.wins||0, games: p.games||0,
        matchHistory: p.match_history||[],
        mainStatus: p.main_status||null,
        negativeStatus: p.negative_status||null,
        speedStatus: p.speed_status||null,
        adminTags: p.admin_tags ? p.admin_tags.split(',').filter(Boolean) : [],
        adminRating: p.admin_rating != null ? parseFloat(p.admin_rating) : null,
        manualAttrs: p.manual_attrs || null,
        dynamicRating: Number(p.arena_dynamic_rating)||0, dynamicLastDelta: Number(p.arena_dynamic_last_delta)||0, dynamicAvailable: Object.hasOwn(p,'arena_dynamic_rating'),
        totalGoals: p.total_goals||0,
        totalGoalsConceded: p.total_goals_conceded||0,
        totalPenaltyGoals: p.total_penalty_goals||0,
        lastImbalanceLoss: p.last_imbalance_loss||0,
        ratings: (p.ratings||[]).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)).map(r=>({
            _dbId: r.id, rater:r.rater, date:r.date, tags:r.tags||'',
            general:r.general||5, viteza:r.viteza||5, tehnica:r.tehnica||5,
            strategie:r.strategie||5, aparare:r.aparare||5
        }))
    };
}

async function seedDefaultPlayers() {
    const rows = DEFAULT_PLAYERS.map((name,i) => ({
        id: i+1, name, status:'bench', wins:0, games:0, match_history:[]
    }));
    await sb.from('players').upsert(rows);
    // Add default rating for each
    const ratingRows = rows.map(p => ({
        player_id:p.id, rater:'Default', date:today,
        general:5,viteza:5,tehnica:5,strategie:5,aparare:5
    }));
    await sb.from('ratings').insert(ratingRows);
}

async function dbUpdatePlayer(p, isNew=false) {
    const payload={status:p.status,wins:p.wins,games:p.games,match_history:p.matchHistory,
        total_goals:p.totalGoals||0,total_goals_conceded:p.totalGoalsConceded||0,
        last_imbalance_loss:p.lastImbalanceLoss||0,speed_status:p.speedStatus||null};
    const {error}=isNew
        ? await sb.from('players').insert({id:p.id,name:p.name,...payload})
        : await sb.from('players').update(payload).eq('id',p.id);
    if(error){console.error('dbUpdatePlayer:',p.id,error.message);throw error;}
}

async function dbInsertRating(playerId, r) {
    const { data, error } = await sb.from('ratings').insert({
        player_id:playerId, rater:r.rater, date:r.date,
        general:r.general, viteza:r.viteza, tehnica:r.tehnica,
        strategie:r.strategie, aparare:r.aparare
    }).select().single();
    if (error) throw error;
    return data.id; // UUID for future deletion
}

async function dbDeleteRating(dbId) {
    const { error } = await sb.from('ratings').delete().eq('id', dbId);
    if (error) throw error;
}

function applyMatchRows(rows){
    rows = rows || [];
    [1,2].forEach(i=>{ db.matches[i] = rowToMatch(rows.find(r=>r.id===i)); });
    const act = rows.find(r=>r.is_active);
    if(act) db.activeMatch = act.id===2 ? 2 : 1;
    arenaApplyPlanning();
    arenaRestoreBoard();
}

// Salvează unul sau mai multe sloturi (implicit meciul activ) într-un singur upsert.
async function dbSaveNextMatch(slots) {
    slots = slots ? [].concat(slots) : [db.activeMatch];
    const rows = slots.map(s=>{
        const nm = db.matches[s];
        return { id:s, match_date:nm.date||null, match_time:nm.time||null, location:nm.location||null,
                 confirmed_ids:nm.confirmedIds||[], absent_ids:nm.absentIds||[] };
    });
    if(!isAdmin()){
        for(const r of rows){const {error}=await sb.from('next_match').update({confirmed_ids:r.confirmed_ids,absent_ids:r.absent_ids}).eq('id',r.id);if(error)throw error;}return;
    }
    const full = rows.map(r=>({ ...r, is_active: r.id===db.activeMatch, teams: db.matches[r.id].teams||null }));
    const {data,error} = await sb.from('next_match').upsert(full).select('*');
    if(error)throw error;
    for(const r of data||[]){const nm=db.matches[r.id];if(nm){nm.planning=r.planning||null;}}
    if(slots.includes(db.activeMatch)){arenaApplyPlanning();}

}

function snapshotBoard(){
    const t = {};
    ['orange','green','bench','white'].forEach(k=>{ t[k] = db.players.filter(p=>p.status===k).map(p=>p.id); });
    return t;
}

// Schimbă meciul „pe masă": echipele se salvează pe meciul vechi, iar tabla
// (status jucători) se reconstruiește din prezența + echipele meciului nou.
async function switchMatchSlot(n){
    if(n===db.activeMatch || arenaAttendanceBusy || arenaMoveBusy || arenaSyncPending || arenaSyncFailed) return;
    arenaPresenceFilter='all'; arenaTeamFilter='all';
    if(!isAdmin()){ showToast('⚠️ Doar adminul schimbă meciul organizat.'); return; }
    const old = db.activeMatch;
    if(!window._isLive){db.matches[old].teams = snapshotBoard();db.matches[old].teams.active=db.players.filter(p=>p.status==='active'&&db.matches[old].confirmedIds.map(String).includes(String(p.id))).map(p=>p.id);}
    db.activeMatch = n;
    arenaApplyPlanning();
    const nm = db.matches[n], t = nm.teams || {};
    const changed = [];
    db.players.forEach(p=>{
        let s = 'active';
        if(!nm.absentIds.map(String).includes(String(p.id))){
            s = nm.confirmedIds.map(String).includes(String(p.id))?'bench':'active';
            ['orange','green','bench','white','active'].forEach(k=>{ if((t[k]||[]).map(String).includes(String(p.id))) s = k; });
        }
        if(p.status!==s){ p.status = s; changed.push(p); }
    });
    arenaMoveBusy=true;render(); renderLobby(); updateScenarioBadge();
    try{
        await Promise.all(changed.map(p=>sb.from('players').update({status:p.status}).eq('id',p.id).then(({error})=>{if(error)throw error;})));
        await dbSaveNextMatch([old,n]);
        await checkLiveStatus();
        if(!window._isLive)await arenaSyncBoard();
        showToast(`📅 Meciul ${n} e acum cel organizat`);
    }catch(e){ showToast('⚠️ '+e.message); }finally{arenaMoveBusy=false;render();}
}

function renderMatchTabs(){
    const el = document.getElementById('matchTabs'); if(!el) return;
    const both = db.matches[1].confirmedIds.filter(id=>db.matches[2].confirmedIds.includes(id)).length;
    el.innerHTML = [1,2].map(i=>{
        const m = db.matches[i], on = i===db.activeMatch, live = (window._liveSlots||{})[i];
        let when = 'neprogramat';
        if(m.date){
            const d = new Date(m.date+'T'+(m.time||'00:00'));
            when = d.toLocaleDateString('ro-RO',{weekday:'short',day:'numeric',month:'short'}) + (m.time?' · '+m.time:'');
        }
        return `<button type="button" class="arena-slot ${on?'selected':''}" aria-pressed="${on}" onclick="switchMatchSlot(${i})" style="flex:1;min-width:0;padding:8px 10px;border-radius:10px;cursor:pointer;text-align:left;touch-action:manipulation;`
            + (on ? 'background:#dde9ff;border:1px solid #2979ff;color:#1554b3;' : 'background:#fdf3df;border:1px solid #dcc89a;color:#7d6849;') + `">`
            + `<div style="font-family:'Bebas Neue',sans-serif;font-size:.95rem;letter-spacing:2px;">Meci ${i}${on?' · activ':''}${live?' · 🔴 LIVE':''}</div>`
            + `<div style="font-size:.68rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${when} · ✅ ${m.confirmedIds.length}</div></button>`;
    }).join('') + (both ? `<div style="flex:1 1 100%;font-size:.72rem;color:#b71c1c;">⚠️ ${both} jucători sunt confirmați la AMBELE meciuri — un jucător nu poate fi în două meciuri live simultan.</div>` : '');
}

async function dbInsertMatchHistory(entry) {
    const { data, error } = await sb.from('match_history').insert({
        date: entry.date, winner: entry.winner, score: entry.score,
        orange_players: entry.orangePlayers, green_players: entry.greenPlayers,
        imbalanced: entry.imbalanced||false
    }).select().single();
    if (error) throw error;
    if(data) entry._dbId = data.id;
    if(isAdmin())await arenaDynamicRefresh();
    return entry;
}

// ── Realtime: sync lobby across all devices ──
function setupRealtime() {
    sb.channel('next_match_realtime')
        .on('postgres_changes', { event:'*', schema:'public', table:'next_match' }, () => arenaSyncRefresh())
        .subscribe();
    setupScenariosRealtime();
    // Subscribe to live state for live banner
    sb.channel('live_state_idx')
        .on('postgres_changes',{event:'UPDATE',schema:'public',table:'live_state'},()=>checkLiveStatus())
        .subscribe();
}


// ── Roluri jucători ───────────────────────────────────────────────
// ── POZIȚII STANDARD — Primary + Secondary, grupate pentru echilibrare ──
const POSITIONS = {
    GK:  { label: 'Portar',           group: 'GK',  emoji: '🧤', color: '#8e3a9e' },
    CB:  { label: 'Fundaș Central',   group: 'DEF', emoji: '🛡️', color: '#1b7a43' },
    LB:  { label: 'Fundaș Stânga',    group: 'DEF', emoji: '🛡️', color: '#1b7a43' },
    RB:  { label: 'Fundaș Dreapta',   group: 'DEF', emoji: '🛡️', color: '#1b7a43' },
    CDM: { label: 'Mijlocaș Defensiv',group: 'MID', emoji: '🎯', color: '#1554b3' },
    CM:  { label: 'Mijlocaș Central', group: 'MID', emoji: '🎯', color: '#1554b3' },
    CAM: { label: 'Mijlocaș Ofensiv', group: 'MID', emoji: '🎯', color: '#1554b3' },
    LM:  { label: 'Mijlocaș Stânga',  group: 'MID', emoji: '🎯', color: '#1554b3' },
    RM:  { label: 'Mijlocaș Dreapta', group: 'MID', emoji: '🎯', color: '#1554b3' },
    LW:  { label: 'Extremă Stânga',   group: 'FWD', emoji: '⚽', color: '#9c4f00' },
    RW:  { label: 'Extremă Dreapta',  group: 'FWD', emoji: '⚽', color: '#9c4f00' },
    ST:  { label: 'Vârf',             group: 'FWD', emoji: '⚽', color: '#9c4f00' },
    FW:  { label: 'Atacant',          group: 'FWD', emoji: '⚽', color: '#9c4f00' },
};
const POSITION_GROUPS = { GK:'Portar', DEF:'Fundași', MID:'Mijlocași', FWD:'Atacanți' };

// LEGACY_ROLE_MAP, getPlayerPrimaryPos, getPlayerPrimaryGroup → definite în smart-rating.js
function getPlayerSecondaryPos(p) {
    return (p.positionSecondary && POSITIONS[p.positionSecondary]) ? p.positionSecondary : null;
}
// EFFECT_KEYS, getPlayerDirectEaProfile → definite în smart-rating.js

/**
 * computeTeamAttrProfile — suma `tag.effects` (per atribut EA:
 * PAC/SHO/PAS/DRI/DEF/PHY) pentru o echipă.
 */
function computeTeamAttrProfile(teamPlayers){
    const profile = {};
    EA_DIRECT_KEYS.forEach(k=>{ profile[k]=0; });
    // getPlayerDirectEaProfile → definit în smart-rating.js (sursă unică);
    // aici doar însumăm peste toată echipa (fără clamp-ul per-jucător
    // aplicat în eaComputeTagBonus, ca să nu tăiem artificial suma de grup).
    teamPlayers.forEach(p=>{
        const pProfile = getPlayerDirectEaProfile(p);
        EA_DIRECT_KEYS.forEach(k=>{ profile[k]+=(pProfile[k]||0); });
    });
    return profile;
}

// getGroupAvgGoalsPerGame, getGoalsScoreRelative, getWinrateShrunk,
// getCurrentTeammates, eaGetPlayerCard, getSmartRating,
// getSynergyScore, getTeamSynergyBonus, getActivityMultiplier
// → toate definite acum în smart-rating.js (sursă unică de adevăr).
// (getCatScoreShrunk/RATING_PRIOR_VOTES au fost eliminate complet — erau
// cod mort, rămas de când "Voturi colegi" mai conta în formulă.)

/**
 * #6 ANTI-SINERGIE
 * Perechi cu win-rate împreună < 33% din >= 3 meciuri comune.
 */
function getAntiSynergyPairs() {
    const pairs = [];
    const players = db.players.filter(p => p.games > 0);
    for (let i = 0; i < players.length; i++) {
        for (let j = i + 1; j < players.length; j++) {
            const a = players[i].name, b = players[j].name;
            let together = 0, wins = 0;
            db.history.forEach(h => {
                const inOrange = h.orangePlayers.includes(a) && h.orangePlayers.includes(b);
                const inGreen  = h.greenPlayers.includes(a)  && h.greenPlayers.includes(b);
                const inBlack  = (h.blackPlayers||[]).includes(a) && (h.blackPlayers||[]).includes(b);
                if (!inOrange && !inGreen && !inBlack) return;
                together++;
                // Folosim playerWonMatch (cu winner string) pentru corectitudine cu 3 echipe
                const won = playerWonMatch(h, a) === true;
                if (won) wins++;
            });
            if (together >= 3 && wins / together < 0.33) {
                pairs.push({ a, b, wr: wins/together, together });
            }
        }
    }
    return pairs;
}

// Cache anti-synergy pairs (recomputed when doBalance runs)
let _antiSynergyPairs = [];

function hasAntiSynergy(nameA, nameB) {
    return _antiSynergyPairs.some(p =>
        (p.a === nameA && p.b === nameB) || (p.a === nameB && p.b === nameA)
    );
}

function countAntiSynergyInTeam(team) {
    let count = 0;
    for (let i = 0; i < team.length; i++)
        for (let j = i + 1; j < team.length; j++)
            if (hasAntiSynergy(team[i].name, team[j].name)) count++;
    return count;
}

// ── Nemesis (rivalitate reală, ca adversari) — folosit de echilibrarea
// echipelor ca să-i țină pe rivali DESPĂRȚIȚI ca și coechipieri (implicit,
// bonus discret mereu activ), sau, dacă e activat "⚔️ Mod Rivalitate" din
// popup-ul de echilibrare, cu o penalizare mult mai puternică pentru
// coechipieri + un mic bonus de "spectacol" când ajung adversari.
// Definiție identică cu computeNemesis() din clasament.html: min. 3 meciuri
// unul-împotriva-celuilalt, rată de înfrângere >50%.
function getNemesisPairs() {
    const pairs = [];
    const players = db.players.filter(p => p.games > 0);
    const teamOf = (h, name) =>
        (h.orangePlayers||[]).includes(name) ? 'orange' :
        (h.greenPlayers ||[]).includes(name) ? 'green'  :
        (h.blackPlayers ||[]).includes(name) ? 'black'  : null;
    for (let i = 0; i < players.length; i++) {
        for (let j = i + 1; j < players.length; j++) {
            const a = players[i].name, b = players[j].name;
            let games = 0, aLosses = 0, bLosses = 0;
            db.history.forEach(h => {
                const ta = teamOf(h, a), tb = teamOf(h, b);
                if (!ta || !tb || ta === tb) return; // trebuie să fie adversari, nu coechipieri
                games++;
                const wonA = playerWonMatch(h, a);
                if (wonA === false) aLosses++;
                if (wonA === true) bLosses++;
            });
            if (games < 3) continue;
            if (aLosses/games > 0.5) pairs.push({ loser:a, winner:b, games, lossRate:aLosses/games });
            else if (bLosses/games > 0.5) pairs.push({ loser:b, winner:a, games, lossRate:bLosses/games });
        }
    }
    return pairs;
}
let _nemesisPairs = [];
let rivalryMode = false; // "⚔️ Mod Rivalitate" — bifă din popup-ul de echilibrare
function isNemesisPair(nameA, nameB){
    return _nemesisPairs.some(p => (p.loser===nameA && p.winner===nameB) || (p.loser===nameB && p.winner===nameA));
}
function countNemesisAsTeammates(team){
    let count = 0;
    for (let i = 0; i < team.length; i++)
        for (let j = i + 1; j < team.length; j++)
            if (isNemesisPair(team[i].name, team[j].name)) count++;
    return count;
}
function countNemesisAsOpponents(teamA, teamB){
    let count = 0;
    teamA.forEach(pa => teamB.forEach(pb => { if (isNemesisPair(pa.name, pb.name)) count++; }));
    return count;
}
// Combină anti-sinergie + nemesis-ca-și-coechipieri într-un singur cost de
// "perechi proaste" — folosit atât la plasare cât și la rafinarea 2-opt, ca
// să nu existe două căi de calcul separate care se pot dezacorda.
function countBadPairsInTeam(team){
    const nemWeight = rivalryMode ? 0.6 : 0.15;
    return countAntiSynergyInTeam(team) + countNemesisAsTeammates(team) * nemWeight;
}
// Bonus mic pt. plasarea care pune nemesis-ii adversari (doar "Mod Rivalitate").
function nemesisSpectacleBonus(candidateTeam, otherTeams){
    if (!rivalryMode) return 0;
    let count = 0;
    otherTeams.forEach(t => count += countNemesisAsOpponents(candidateTeam, t));
    return -count * 0.4; // scădem costul (favorizăm) plasarea care creează rivalitate
}

/**
 * #5 DETECȚIE DEZECHILIBRU
 * Jucători cu streak de W >= 3. Returnează lista cu numele și streak-ul.
 */
function detectImbalancedPlayers() {
    return db.players
        .map(p => {
            const { count, type } = getStreak(p);
            return { p, streak: type === 'W' ? count : 0 };
        })
        .filter(x => x.streak >= 3)
        .sort((a, b) => b.streak - a.streak);
}

/**
 * #7 THRESHOLD DINAMIC
 * Dacă diferența de rating medie e mare, echipa slabă primește +1 toleranță.
 */
function getDynamicThreshold(base, oPlayers, gPlayers) {
    if (!oPlayers.length || !gPlayers.length) return base;
    const oAvg = oPlayers.reduce((s,p) => s + getSmartRating(p), 0) / oPlayers.length;
    const gAvg = gPlayers.reduce((s,p) => s + getSmartRating(p), 0) / gPlayers.length;
    const diff = Math.abs(oAvg - gAvg);
    return diff >= 1.5 ? base + 1 : base;
}

/**
 * #9 PONDERARE DURATĂ
 * Meciul cu durată mai mică e mai puțin reprezentativ pentru rating.
 * Returnează multiplicator 0.5..1.0 bazat pe durată în secunde.
 */
function getDurationWeight(durationSec) {
    if (!durationSec || durationSec <= 0) return 1.0;
    const minutes = durationSec / 60;
    return Math.min(1.0, Math.max(0.5, minutes / 15));
}

// ── END SMART ALGORITHMS v2.0 ──────────────────────────────────────
function getCatAvg(p,cat){return p.ratings?.length?p.ratings.reduce((s,r)=>s+(r[cat]||5),0)/p.ratings.length:5;}
function getGeneralAvg(p){return getCatAvg(p,'general');}
function getStreak(p){
    if(!p.matchHistory?.length)return{count:0,type:null};
    const last=p.matchHistory[p.matchHistory.length-1];let count=0;
    for(let i=p.matchHistory.length-1;i>=0;i--){if(p.matchHistory[i]===last)count++;else break;}
    return{count,type:last};
}

// ── 🔥 Pe val / 🥶 În cădere — cea mai lungă serie ACTIVĂ (nu all-time) ──
function playerLastMatchDate(p){
    for(const h of db.history){ // db.history e deja sortat descrescător după dată
        if((h.orangePlayers||[]).includes(p.name) || (h.greenPlayers||[]).includes(p.name) || (h.blackPlayers||[]).includes(p.name)){
            return parseDateToObj(h.date);
        }
    }
    return null;
}
const STREAK_RECENCY_DAYS = 21; // doar jucători activi în ultimele 3 săptămâni intră în calcul
function renderStreakBanner(){
    const el = document.getElementById('streakBanner');
    if(!el) return;
    const cutoff = new Date(Date.now() - STREAK_RECENCY_DAYS*24*60*60*1000);
    const withGames = db.players.filter(p=>{
        if(!p.games) return false;
        const lastDate = playerLastMatchDate(p);
        return lastDate && lastDate >= cutoff;
    });
    let hot=null;
    withGames.forEach(p=>{
        const s = getStreak(p);
        if(!s.count || s.count<2) return; // sub 2 nu e "serie"
        if(s.type==='W' && (!hot || s.count>hot.count)) hot = {p, count:s.count};
    });
    const topScorer = computeWeekTopScorer();
    if(!hot && !topScorer){ el.style.display='none'; el.innerHTML=''; return; }
    el.style.display='block';
    el.innerHTML = `<div class="streak-banner-grid">
        ${hot ? `<div class="streak-banner-card hot" onclick="openModal(${hot.p.id})">
            <div class="streak-banner-icon">🔥</div>
            <div>
                <div class="streak-banner-lbl">Pe val</div>
                <div class="streak-banner-name">${hot.p.name}</div>
                <div class="streak-banner-sub">${hot.count} victorii la rând</div>
            </div>
        </div>` : ''}
        ${topScorer ? `<div class="streak-banner-card goal" onclick="${topScorer.players.length===1 && topScorer.players[0].player ? `openModal(${topScorer.players[0].player.id})` : ''}">
            <div class="streak-banner-icon">⚽</div>
            <div>
                <div class="streak-banner-lbl">Golgheterul Săptămânii</div>
                <div class="streak-banner-name">${topScorer.players.map(s=>s.name).join(', ')}</div>
                <div class="streak-banner-sub">${topScorer.goals} gol${topScorer.goals!==1?'uri':''} în ultima săptămână</div>
            </div>
        </div>` : ''}
    </div>`;
}

// ── ⚔️ Nemesis — adversarul împotriva căruia jucătorul pierde cel mai des ──
// Prag minim 3 meciuri directe, și doar dacă rata de înfrângere e peste 50%.
function computeNemesis(p){
    const opponents = {}; // name -> {games, losses}
    db.history.forEach(h=>{
        const inOrange = (h.orangePlayers||[]).includes(p.name);
        const inGreen  = (h.greenPlayers||[]).includes(p.name);
        const inBlack  = (h.blackPlayers||[]).includes(p.name);
        if(!inOrange && !inGreen && !inBlack) return;
        const won = playerWonMatch(h, p.name);
        if(won===null) return;
        let oppList = [];
        if(inOrange) oppList = [...(h.greenPlayers||[]), ...(h.blackPlayers||[])];
        else if(inGreen) oppList = [...(h.orangePlayers||[]), ...(h.blackPlayers||[])];
        else oppList = [...(h.orangePlayers||[]), ...(h.greenPlayers||[])];
        oppList.forEach(name=>{
            if(name===p.name) return;
            if(!opponents[name]) opponents[name]={games:0,losses:0};
            opponents[name].games++;
            if(won===false) opponents[name].losses++;
        });
    });
    let nemesis=null;
    Object.entries(opponents).forEach(([name,st])=>{
        if(st.games<3) return;
        const lossRate = st.losses/st.games;
        if(lossRate<=0.5) return;
        if(!nemesis || lossRate>nemesis.lossRate || (lossRate===nemesis.lossRate && st.games>nemesis.games)){
            nemesis = {name, games:st.games, losses:st.losses, lossRate};
        }
    });
    return nemesis;
}

// ── 🎖️ Insigne / Milestone-uri — apar automat la praguri, editabile din Setări ──
function getLongestWinStreak(p){
    let longest=0, cur=0;
    (p.matchHistory||[]).forEach(r=>{
        if(r==='W'){ cur++; longest=Math.max(longest,cur); } else cur=0;
    });
    return longest;
}
function getBestSingleMatchGoals(p){
    let max=0;
    db.history.forEach(h=>{ const g=(h.playerGoals&&h.playerGoals[p.name])||0; if(g>max) max=g; });
    return max;
}

// Praguri implicite — folosite doar dacă tabela milestone_config e goală (prima
// rulare) sau dacă încărcarea din Supabase eșuează. Editabile din Setări → Milestone-uri.
const DEFAULT_MILESTONE_CONFIG = [
    {category:'goals',  threshold:10,  emoji:'⚽',   label:'10 Goluri',              sort_order:1},
    {category:'goals',  threshold:25,  emoji:'🎯',   label:'25 Goluri',              sort_order:2},
    {category:'goals',  threshold:50,  emoji:'🔱',   label:'50 Goluri',              sort_order:3},
    {category:'goals',  threshold:100, emoji:'💯',   label:'100 Goluri',             sort_order:4},
    {category:'wins',   threshold:10,  emoji:'🏆',   label:'10 Victorii',            sort_order:1},
    {category:'wins',   threshold:25,  emoji:'🥇',   label:'25 Victorii',            sort_order:2},
    {category:'wins',   threshold:50,  emoji:'👑',   label:'50 Victorii',            sort_order:3},
    {category:'games',  threshold:25,  emoji:'📅',   label:'25 Meciuri',             sort_order:1},
    {category:'games',  threshold:50,  emoji:'🏟️',  label:'50 Meciuri',             sort_order:2},
    {category:'games',  threshold:100, emoji:'💼',   label:'100 Meciuri',            sort_order:3},
    {category:'streak', threshold:5,   emoji:'🔥',   label:'5 Victorii la rând',     sort_order:1},
    {category:'streak', threshold:10,  emoji:'🚀',   label:'10 Victorii la rând',    sort_order:2},
    {category:'best_match_goals', threshold:3, emoji:'🎩',  label:'Hat-trick',       sort_order:1},
    {category:'best_match_goals', threshold:4, emoji:'🎩🎩', label:'Poker de goluri', sort_order:2},
];

let milestoneConfig = []; // populat de loadMilestoneConfig(), din tabela milestone_config

async function loadMilestoneConfig(){
    try{
        const { data, error } = await sb.from('milestone_config').select('*').order('category').order('threshold');
        if(error) throw error;
        if(!data || !data.length){
            const { data:seeded } = await sb.from('milestone_config').insert(DEFAULT_MILESTONE_CONFIG).select();
            milestoneConfig = seeded || DEFAULT_MILESTONE_CONFIG.map((t,i)=>({...t,id:i+1}));
        } else {
            milestoneConfig = data;
        }
    }catch(e){
        console.warn('milestone_config load failed, using defaults (ai rulat migrarea SQL?):', e.message);
        milestoneConfig = DEFAULT_MILESTONE_CONFIG.map((t,i)=>({...t,id:i+1}));
    }
}

function _pickTier(arr,val){ let best=null; arr.forEach(t=>{ if(val>=t.threshold) best=t; }); return best; }
function _milestoneTiersFor(category){
    return milestoneConfig.filter(t=>t.category===category).sort((a,b)=>a.threshold-b.threshold);
}
function getPlayerMilestones(p){
    const badges=[];
    let b;
    b=_pickTier(_milestoneTiersFor('goals'),(p.totalGoals||0));      if(b) badges.push(b);
    b=_pickTier(_milestoneTiersFor('wins'),(p.wins||0));              if(b) badges.push(b);
    b=_pickTier(_milestoneTiersFor('games'),(p.games||0));            if(b) badges.push(b);
    b=_pickTier(_milestoneTiersFor('streak'),getLongestWinStreak(p)); if(b) badges.push(b);
    b=_pickTier(_milestoneTiersFor('best_match_goals'), getBestSingleMatchGoals(p)); if(b) badges.push(b);
    return badges;
}
function renderMilestoneBadges(p, big){
    const badges = getPlayerMilestones(p);
    if(!badges.length) return '';
    return `<div class="milestone-row">${badges.map(b=>`<span class="milestone-badge${big?' big':''}" title="${b.label}">${b.emoji} ${b.label}</span>`).join('')}</div>`;
}

// ── 💨 Status de viteză (admin-set, 6 trepte) ───────────────────────
const SPEED_TIERS = [
    { key:'slow-',  label:'Slow-',  emoji:'🐌', color:'#8d6e63' },
    { key:'slow',   label:'Slow',   emoji:'🐢', color:'#a1887f' },
    { key:'normal', label:'Normal', emoji:'🚶', color:'#78909c' },
    { key:'fast',   label:'Fast',   emoji:'🏃', color:'#43a047' },
    { key:'fast+',  label:'Fast+',  emoji:'💨', color:'#fb8c00' },
    { key:'fast++', label:'Fast++', emoji:'⚡', color:'#e53935' },
];
function getSpeedTier(key){ return SPEED_TIERS.find(t=>t.key===key) || null; }
function renderSpeedBadge(p){
    const tier = getSpeedTier(p.speedStatus);
    if(!tier) return '';
    return `<div class="speed-badge" style="display:inline-flex;align-items:center;gap:3px;font-size:.6rem;font-weight:700;padding:2px 7px;border-radius:6px;background:${tier.color}22;border:1px solid ${tier.color}66;color:${tier.color};white-space:nowrap;margin-top:3px;">${tier.emoji} ${tier.label}</div>`;
}

// ── EA FC-style card (UI) ──────────────────────────────────────────
// Randare pură — TOT calculul vine din eaGetPlayerCard(p), definit în
// smart-rating.js (sursă unică de adevăr). Acest fișier doar desenează.
const EA_ATTR_LABELS = { PAC:'PAC', SHO:'SHO', PAS:'PAS', DRI:'DRI', DEF:'DEF', PHY:'PHY' };
const EA_GK_LABELS   = { DIV:'DIV', HAN:'HAN', KIC:'KIC', REF:'REF', POS:'POS', SPD:'SPD' };
function eaAttrColor(v){ return v>=80?'#1b7a43':v>=65?'#8bc34a':v>=50?'#8a6800':v>=35?'#9c4f00':'#e57373'; }
function eaStars(n){ return '★'.repeat(n)+'☆'.repeat(5-n); }
function renderEaCard(p){
    const card = eaGetPlayerCard(p);
    const labels = card.isGk ? EA_GK_LABELS : EA_ATTR_LABELS;
    const admin = isAdmin();
    const attrHtml = Object.keys(labels).map(k=>{
        const v = card.attrs[k];
        const manual = card.attrs._manual?.[k] ?? v;
        const bonus = card.attrs._bonus?.[k]||0;
        const bonusStr = bonus!==0 ? `<span style="font-size:.5rem;color:${bonus>0?'#1b7a43':'#b71c1c'};">${bonus>0?'+':''}${bonus} tag</span>` : '';
        const steppers = admin ? `<div style="display:flex;align-items:center;justify-content:center;gap:2px;margin-top:3px;">
                <button onclick="adjustManualAttr(${p.id},'${k}',-1)" style="width:18px;height:20px;line-height:18px;padding:0;border-radius:5px;background:#fdf3df;border:1px solid #d3bd8c;color:#7d6849;font-size:.75rem;cursor:pointer;">−</button>
                <input type="number" value="${manual}" min="1" max="99" step="1"
                    onkeydown="if(event.key==='Enter')this.blur();"
                    onchange="setManualAttr(${p.id},'${k}',this.value)"
                    style="width:30px;height:20px;text-align:center;font-size:.65rem;padding:0;border-radius:4px;border:1px solid #d3bd8c;background:#fff;color:#3a2f1f;-moz-appearance:textfield;">
                <button onclick="adjustManualAttr(${p.id},'${k}',+1)" style="width:18px;height:20px;line-height:18px;padding:0;border-radius:5px;background:#fdf3df;border:1px solid #d3bd8c;color:#7d6849;font-size:.75rem;cursor:pointer;">+</button>
            </div>` : '';
        return `<div style="text-align:center;min-width:44px;">
            <div style="font-size:.95rem;font-weight:800;color:${eaAttrColor(v)};">${v}</div>
            <div style="font-size:.55rem;color:#7d6849;letter-spacing:.5px;">${labels[k]}</div>
            ${bonusStr}
            ${steppers}
        </div>`;
    }).join('');
    const formStr = card.formDelta === 0 ? '' :
        `<span style="font-size:.65rem;font-weight:700;color:${card.formDelta>0?'#1b7a43':'#b71c1c'};margin-left:6px;">${card.formDelta>0?'▲':'▼'}${arenaDynamicText(card.formDelta)} dyn.</span>`;
    return `
    <div class="ea-card" style="background:rgba(255,255,255,.55);border:1px solid rgba(58,47,31,.12);border-radius:12px;padding:10px 12px;margin-top:8px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
            <div style="display:flex;align-items:baseline;gap:6px;">
                <span style="font-size:1.4rem;font-weight:900;color:${eaAttrColor(card.currentOVR)};">${card.currentOVR}</span>
                <span style="font-size:.65rem;color:#7d6849;font-weight:600;">OVR · ${card.group}</span>
                ${formStr}
            </div>
            <div style="font-size:.6rem;color:#7d6849;font-weight:600;">
                Base ${card.baseOVR}${!card.isGk?` · WF ${eaStars(card.weakFoot)} · SM ${eaStars(card.skillMoves)}`:''}
            </div>
        </div>
        <div style="display:flex;justify-content:space-between;gap:4px;margin-top:8px;flex-wrap:wrap;">${attrHtml}</div>
        ${admin?'<div style="font-size:.55rem;color:#9c7a4a;text-align:center;margin-top:6px;">Numărul mare = atribut final (manual + bonus tag-uri). Cifra editabilă de jos = valoarea MANUALĂ.</div>':''}
    </div>`;
}

/** refreshPlayerModalRatings — reactualizează TOT ce arată un rating în
 * modalul deschis (cardul EA + numărul mare din header), plus tab-ul
 * de breakdown și cardurile din spate. Un singur loc de apelat după
 * orice schimbare de atribut/tag, ca nimic să nu rămână desincronizat
 * vizual (bug-ul de dinainte: adjustManualAttr chema doar
 * buildModalStats, care nu atinge deloc #modalEaCard). */
function refreshPlayerModalRatings(p){
    const eaEl = document.getElementById('modalEaCard');
    if(eaEl) eaEl.replaceChildren();
    if(true){
        const card = eaGetPlayerCard(p);
        const bigEl = document.getElementById('modalRatingBig');
        if(bigEl){
            bigEl.textContent = card.currentOVR;
            bigEl.style.color = card.currentOVR>=80?'#1b7a43':card.currentOVR>=65?'#8a6800':card.currentOVR>=50?'#9c4f00':'#e57373';
        }
    }
    buildModalStats(p);
    render();
}

/** saveManualAttr — scrie DIRECT o valoare (nu doar +/−1) pt. un
 * atribut manual al jucătorului. Actualizează UI-ul INSTANT (optimist),
 * apoi salvează în fundal — dacă salvarea eșuează, revine la valoarea
 * dinainte și arată eroarea. */
async function saveManualAttr(playerId, key, newValue){
    const p = db.players.find(x=>x.id==playerId); if(!p) return;
    const isGk = getPlayerPrimaryGroup(p) === 'GK';
    const current = eaGetManualAttrs(p, isGk);
    const clamped = Math.max(1, Math.min(99, Math.round(newValue)));
    if(clamped === (current[key]||EA_MANUAL_DEFAULT)) return; // fără schimbare reală
    const previous = p.manualAttrs;
    const updated = { ...current, [key]: clamped };
    p.manualAttrs = updated;
    refreshPlayerModalRatings(p); // instant, înainte să aștepți răspunsul serverului
    try{
        await sb.from('players').update({ manual_attrs: updated }).eq('id', playerId);
    }catch(e){
        p.manualAttrs = previous;
        refreshPlayerModalRatings(p);
        showToast('⚠️ '+e.message);
    }
}
/** adjustManualAttr — +/−1 pe un atribut manual. */
async function adjustManualAttr(playerId, key, delta){
    const p = db.players.find(x=>x.id==playerId); if(!p) return;
    const isGk = getPlayerPrimaryGroup(p) === 'GK';
    const current = eaGetManualAttrs(p, isGk);
    await saveManualAttr(playerId, key, (current[key]||EA_MANUAL_DEFAULT) + delta);
}
/** setManualAttr — admin tastează direct o valoare în input, nu mai
 * apasă +/− de zeci de ori. */
function setManualAttr(playerId, key, rawValue){
    const v = parseInt(rawValue, 10);
    if(isNaN(v)){ showToast('⚠️ Valoare invalidă'); return; }
    saveManualAttr(playerId, key, v);
}

// ── 📅 Echipa Săptămânii + 🎬 Derby-ul săptămânii ──────────────────
// Fereastră: ultimele 7 zile; dacă nu s-a jucat nimic recent, cad back pe ultimele 5 meciuri.
function getRecentMatchesWindow(){
    if(!db.history.length) return [];
    const cutoff = new Date(Date.now()-7*24*60*60*1000);
    let recent = db.history.filter(h=>parseDateToObj(h.date)>=cutoff);
    if(!recent.length) recent = db.history.slice(0,5);
    return recent;
}

function computeWeekPlayerStats(){
    const recent = getRecentMatchesWindow();
    if(!recent.length) return {};
    const stats={};
    const ensure=n=>stats[n]||(stats[n]={name:n,games:0,wins:0,goals:0});
    recent.forEach(h=>{
        const winO=h.winner==='Portocaliu', winG=h.winner==='Verde', winB=h.winner==='Negru';
        (h.orangePlayers||[]).forEach(n=>{const s=ensure(n);s.games++;if(winO)s.wins++;});
        (h.greenPlayers ||[]).forEach(n=>{const s=ensure(n);s.games++;if(winG)s.wins++;});
        (h.blackPlayers ||[]).forEach(n=>{const s=ensure(n);s.games++;if(winB)s.wins++;});
        if(h.playerGoals) Object.entries(h.playerGoals).forEach(([n,g])=>{ ensure(n).goals += (g||0); });
    });
    return stats;
}

function computeWeekTeam(){
    const stats = computeWeekPlayerStats();
    // Pregătim statisticile cu matchesPlayed explicit (=games din fereastra
    // săptămânii), apoi grupăm pe matchesPlayed și calculăm deltaGoals față
    // de media grupului — vezi computeGoalDeltaScores (smart-rating.js).
    const statsArr = Object.values(stats).map(s => ({ ...s, matchesPlayed: s.games }));
    const withGoalScore = computeGoalDeltaScores(statsArr); // adaugă groupAvgGoals/deltaGoals/goalScore

    const arr = withGoalScore.map(s=>{
        const p = db.players.find(x=>x.name===s.name);
        const wr = s.games>0 ? s.wins/s.games : 0;
        const smartBonus = p ? getSmartRating(p)/99 : 0; // normalizat 1-99 → ~0-1, ca înainte cu /10 pe scala 1-10
        // Efectele in-line ale tagurilor (tag.effects) aplicate direct pe
        // scorul final — o mică sumă a celor 6 chei EA, normalizată.
        const fx = p ? getPlayerDirectEaProfile(p) : {};
        const tagEffectScore = EA_DIRECT_KEYS.reduce((sum,k)=>sum+(fx[k]||0),0) / 10;
        return { ...s, player:p, score: wr*3 + s.goalScore + smartBonus + tagEffectScore };
    });
    arr.sort((a,b)=>b.score-a.score);
    return arr.slice(0,5);
}

// ── ⚽ Golgheterul Săptămânii — cele mai multe goluri date în fereastra recentă (7 zile / fallback 5 meciuri) ──
function computeWeekTopScorer(){
    const stats = computeWeekPlayerStats();
    const arr = Object.values(stats).filter(s=>s.goals>0).sort((a,b)=>b.goals-a.goals);
    if(!arr.length) return null;
    const topGoals = arr[0].goals;
    const top = arr.filter(s=>s.goals===topGoals);
    return { players: top, goals: topGoals };
}

function computeDerbyOfWeek(){
    const recent = getRecentMatchesWindow();
    if(!recent.length) return null;
    let best=null, bestExcitement=-Infinity;
    recent.forEach(h=>{
        if(!h.score) return;
        const parts = h.score.split(':').map(s=>parseInt(s.trim(),10));
        if(parts.length<2 || isNaN(parts[0]) || isNaN(parts[1])) return;
        const diff = Math.abs(parts[0]-parts[1]);
        const total = parts[0]+parts[1];
        // "Captivant" = multe goluri ȘI scor strâns — penalizează atât 0-0-urile cât și scorurile zdrobitoare
        const excitement = total - diff;
        if(excitement > bestExcitement){
            best={h,diff,total,excitement,a:parts[0],b:parts[1]};
            bestExcitement=excitement;
        }
    });
    return best;
}

// Marcatorul ULTIMEI PARTIDE — poate fi un meci normal (2 echipe) sau o
// sesiune întreagă de 3 echipe (mai multe perechi jucate în aceeași seară).
// Foloseste aceeași grupare pe sesiuni ca la istoricul de meciuri, ca golgheterul
// să fie corect cumulat pe toată seara, nu doar pe ultima pereche salvată.
function computeLastMatchTopScorer(){
    if(!db.history.length) return null;
    const groups = groupHistoryForDisplay(db.history);
    if(!groups.length) return null;
    const last = groups[0];
    const rows = last.rows;

    const totalGoals = {};
    rows.forEach(h => { Object.entries(h.playerGoals||{}).forEach(([n,g]) => { totalGoals[n]=(totalGoals[n]||0)+g; }); });
    const entries = Object.entries(totalGoals).sort((a,b)=>b[1]-a[1]);
    if(!entries.length) return null;
    const topGoals = entries[0][1];
    const topScorers = entries.filter(([,g])=>g===topGoals).map(([name])=>name);
    const h = rows[0]; // pentru dată — toate rândurile sesiunii au aceeași zi
    return { h, topScorers, goals: topGoals, isSession: last.type==='session' };
}

function renderWeeklyCards(){
    const wrap = document.getElementById('weeklyCards');
    if(!wrap) return;
    const weekTeam = computeWeekTeam();
    const derby = computeDerbyOfWeek();
    if(!weekTeam.length && !derby){ wrap.style.display='none'; wrap.innerHTML=''; return; }
    wrap.style.display='block';

    const teamHtml = weekTeam.length ? `<div class="week-card">
        <div class="week-card-title">📅 Echipa Săptămânii</div>
        ${weekTeam.map((s,i)=>`<div class="week-player-row" onclick="${s.player?`openModal(${s.player.id})`:''}">
            <span class="week-player-rank">${i+1}</span>
            <span class="week-player-name">${s.name}</span>
            <span class="week-player-sub">${s.wins}V/${s.games}M${s.goals?' · ⚽'+s.goals:''}</span>
        </div>`).join('')}
    </div>` : '';

    let derbyHtml = '';
    if(derby){
        const h=derby.h;
        const orangeName = teamNames?.orange || 'Portocaliu';
        const greenName  = teamNames?.green  || 'Verde';
        let summary;
        if(derby.total>=7 && derby.diff<=1)      summary = `🔥🔥 Meci nebun — plin de goluri și super strâns!`;
        else if(derby.diff===0 && derby.total>=4) summary = `⚡ Egalitate spectaculoasă, plină de goluri!`;
        else if(derby.diff===0)                   summary = `⚡ Egalitate, ${derby.a}-${derby.b}.`;
        else if(derby.total>=6)                   summary = `🎯 Meci plin de goluri!`;
        else if(derby.diff===1)                   summary = `🔥 Decis la un singur gol diferență!`;
        else                                        summary = `🎬 Cel mai captivant meci recent.`;
        derbyHtml = `<div class="week-card">
            <div class="week-card-title">🎬 Meciul Captivant al Săptămânii</div>
            <div class="derby-teams"><span>${orangeName}</span><span>${greenName}</span></div>
            <div class="derby-score">${derby.a} : ${derby.b}</div>
            <div class="derby-summary">${summary}</div>
            <div class="derby-date">${h.date||''}</div>
        </div>`;
    }

    let scorerHtml = '';
    const topScorer = computeLastMatchTopScorer();
    if(topScorer){
        const { h, topScorers, goals, isSession } = topScorer;
        const isTie = topScorers.length > 1;
        scorerHtml = `<div class="week-card">
            <div class="week-card-title">⚽ Marcatorul Ultimei Partide</div>
            ${topScorers.map(name=>{
                const p = db.players.find(x=>x.name===name);
                return `<div class="week-player-row" onclick="${p?`openModal(${p.id})`:''}">
                    <span class="week-player-rank">${isTie?'🤝':'👑'}</span>
                    <span class="week-player-name">${name}</span>
                    <span class="week-player-sub">${goals} gol${goals!==1?'uri':''}</span>
                </div>`;
            }).join('')}
            <div class="derby-date">${h.date||''}${isSession?' · sesiune 3 echipe':''}</div>
        </div>`;
    }

    wrap.innerHTML = `<div class="week-cards-grid">${teamHtml}${derbyHtml}${scorerHtml}</div>`;
}

// Form Index: last 5 results as dots, plus form label
function getFormIndex(p){
    const history = p.matchHistory || [];
    const last5 = history.slice(-5); // last 5 results
    const wins  = last5.filter(r=>r==='W').length;
    const total = last5.length;
    // Form label
    let label='', color='#555';
    if(total < 2) { label='—'; color='#555'; }
    else if(wins >= 4)       { label='🔥 În formă'; color='#2e7d32'; }
    else if(wins === 3)      { label='📈 OK'; color='#8bc34a'; }
    else if(wins === 2)      { label='😐 Mediu'; color='#ffd600'; }
    else if(wins === 1)      { label='📉 Formă slabă'; color='#9c4f00'; }
    else                      { label='❄️ În cădere'; color='#a52020'; }
    return { last5, wins, total, label, color };
}

function showLoading(v){document.getElementById('loadingOverlay').classList.toggle('hidden',!v);}
function setConnected(v){
    const b=document.getElementById('connBadge'),t=document.getElementById('connText');
    b.className='conn-badge '+(v?'online':'offline');
    t.textContent=v?'Online':'Offline';
}
function showToast(msg,type=''){
    const t=document.getElementById('toast');t.textContent=msg;t.className='toast'+(type?' toast-'+type:'');
    requestAnimationFrame(()=>{t.classList.add('show');setTimeout(()=>t.classList.remove('show'),3000);});
}
function showConfirm(icon,title,msg,yesLabel,yesBg,cb){
    document.getElementById('confirmIcon').textContent=icon;
    document.getElementById('confirmTitle').textContent=title;
    document.getElementById('confirmMsg').textContent=msg;
    const btn=document.getElementById('confirmYesBtn');btn.textContent=yesLabel;
    btn.style.background=yesBg;btn.style.color=(yesBg==='var(--orange)'||yesBg==='/orange')?'#000':'#fff';
    btn.onclick=()=>{closeConfirm();cb();};
    document.getElementById('confirmOverlay').style.display='flex';
}
function closeConfirm(){document.getElementById('confirmOverlay').style.display='none';}

function render(){
    arenaSyncStatus();
    arenaFixedGKRender();
    ['orange','green','bench','white','active'].forEach(t=>{
        const el = document.getElementById(`list-${t}`);
        if(el) el.innerHTML='';
    });
    const sorted=db.players.filter(p=>!arenaIsFixedGK(p.id)).sort((a,b)=>getSmartRating(b)-getSmartRating(a));
    const byTeam={orange:[],green:[],bench:[],white:[],active:[]};
    sorted.forEach(p=>{
        const s = p.status;
        if(byTeam[s]) byTeam[s].push(p);
        else byTeam.active.push(p); // fallback — status necunoscut → Jucători Activi
    });
    const admin = isAdmin();
    ['orange','green','bench','white','active'].forEach(team=>{
        byTeam[team].forEach((p,idx)=>{
            const smart=getSmartRating(p),general=getGeneralAvg(p).toFixed(1);
            const rankClass=idx===0?'rank-1':idx===1?'rank-2':idx===2?'rank-3':'rank-other';
            const wr=p.games>0?((p.wins/p.games)*100).toFixed(0)+'%':'—';
            const s=getStreak(p); // kept for leaderboard use
            const playerTagObjs = getPlayerActiveTagObjects(p);
            const archHtml = playerTagObjs.length
                ? `<div class="ptag-row">${renderTagBadges(playerTagObjs.slice(0,4))}</div>`
                : '';
            const card=document.createElement('div');
            card.className='player-card';
            card.id=`p-${p.id}`;
            card.onclick=()=>openModal(p.id);
            // Drag only for admin
            if(admin){
                card.draggable=arenaCanDrag();
                card.ondragstart=e=>arenaDragStart(e,p.id);
                card.ondragend=arenaDragEnd;
            }
            const form = getFormIndex(p);
            // Form dots: 5 slots, fill from left with actual results
            const dots5 = Array.from({length:5},(_,i)=>{
                const res = form.last5[i];
                if(!res) return `<div class="form-dot empty"></div>`;
                return `<div class="form-dot ${res}" title="${res==='W'?'Victorie':'Înfrângere'}"></div>`;
            }).join('');
            // OVR color based on value (1-99)
            const smartNum = smart;
            const smartColor = smartNum>=80?'#1b7a43':smartNum>=65?'#8a6800':smartNum>=50?'#9c4f00':'#e57373';
            const teamCls = p.status==='orange'?'team-orange':p.status==='green'?'team-green':p.status==='bench'?'team-bench':p.status==='white'?'team-white':'';
            // Tier de card stil EA FC, în funcție de OVR — bronze/silver/gold/special.
            const tierCls = smartNum>=85?'tier-special':smartNum>=75?'tier-gold':smartNum>=65?'tier-silver':'tier-bronze';
            card.className=`player-card ${teamCls} ${tierCls}`;

            // Active tag badges (max 6, grouped pos/neg)
            const posTagObjs = playerTagObjs.filter(t=>t.tag?.type==='pos').slice(0,3);
            const negTagObjs = playerTagObjs.filter(t=>t.tag?.type==='neg').slice(0,2);
            const tagPreviewHtml = [...posTagObjs,...negTagObjs].map(t=>{
                const cls = t.tag.type==='pos'?'tag-pos':t.tag.type==='neg'?'tag-neg':'tag-neu';
                return `<span class="ptag ${cls}" style="font-size:.55rem;padding:1px 5px;">${t.tag.emoji} ${t.tag.label}</span>`;
            }).join('');
            const goalsLine = (p.totalGoals||0)>0
                ? `<div class="fifa-stat" style="color:#1b7a43;">⚽<span>${p.totalGoals}</span>${(p.totalPenaltyGoals||0)>0?` <span style="font-size:.55rem;color:#7d6849;">(🥅${p.totalPenaltyGoals} pen)</span>`:''}</div>`
                : ((p.totalPenaltyGoals||0)>0 ? `<div class="fifa-stat" style="color:#7d6849;font-size:.55rem;">🥅${p.totalPenaltyGoals} pen</div>` : '');
            const gcLine = (p.totalGoalsConceded||0)>0
                ? `<div class="fifa-stat" style="color:#b71c1c;">🧤<span>${p.totalGoalsConceded}</span></div>` : '';
            // Rând compact cu cele 6 atribute EA (PAC/SHO/PAS/DRI/DEF/PHY,
            // sau DIV/HAN/KIC/REF/POS/SPD la portari) — ascunde/arată cu
            // butonul 📊 din bara de sus (toggleDashAttrs).
            const eaCardMini = eaGetPlayerCard(p);
            const eaMiniLabels = eaCardMini.isGk ? EA_GK_LABELS : {...EA_ATTR_LABELS,STA:'STA',WRK:'WRK',IQ:'IQ',TMW:'TMW'};
            const miniValues = eaCardMini.isGk ? eaCardMini.attrs : {...eaCardMini.attrs,...arenaExtraAttrs(p)};
            const attrNames={PAC:'Viteză',SHO:'Șut',PAS:'Pase',DRI:'Dribling',DEF:'Apărare',PHY:'Fizic',STA:'Rezistență',WRK:'Implicare',IQ:'Inteligență tactică',TMW:'Joc colectiv',DIV:'Plonjon',HAN:'Prindere',KIC:'Degajare',REF:'Reflexe',POS:'Poziționare',SPD:'Viteză'};
            const attrsRowHtml = `<div class="fifa-attrs-row v81-attributes" aria-label="Atribute jucător">
                ${Object.keys(eaMiniLabels).map(k=>`<span class="v81-attr" title="${attrNames[k]||k}"><span class="v81-attr-label">${eaMiniLabels[k]}</span><strong style="color:${miniValues[k]>=80?'#146653':miniValues[k]>=65?'#426a22':miniValues[k]>=50?'#8a6800':miniValues[k]>=35?'#9c4f00':'#a52e37'}">${miniValues[k]}</strong></span>`).join('')}
            </div>`;
            card.innerHTML=`
                <div class="player-rank-label ${rankClass}"></div>
                <div class="fifa-card-body">
                    <div class="fifa-rating-col">
                        <div class="fifa-rating-num" style="color:${smartColor};">${smart}</div>
                        <div class="fifa-rating-lbl" style="color:${smartColor};font-size:.45rem;letter-spacing:.8px;">OVR</div>
                        ${p.dynamicAvailable?`<div title="Base ${eaCardMini.baseOVR} · Dynamic ${arenaDynamicText(eaCardMini.dynamicRating)}" style="font-size:.58rem;font-weight:800;color:${arenaDynamicColor(eaCardMini.dynamicRating)};white-space:nowrap;">${arenaDynamicText(eaCardMini.dynamicRating)}</div>`:''}
                        <div class="form-row" style="margin-top:5px;justify-content:center;padding-top:4px;border-top:1px solid rgba(255,255,255,.05);">
                            ${dots5}
                        </div>
                    </div>
                    <div class="fifa-info-col">
                        <div class="player-name">${p.name}${getPlayerPrimaryPos(p)?` <span class="role-badge-inline" style="font-size:.5rem;padding:1px 4px;border-radius:3px;background:${POSITIONS[getPlayerPrimaryPos(p)].color}22;border:1px solid ${POSITIONS[getPlayerPrimaryPos(p)].color}44;color:${POSITIONS[getPlayerPrimaryPos(p)].color};">${getPlayerPrimaryPos(p)}</span>`:''}</div>
                        <div class="fifa-stats-row" style="margin:4px 0;">
                            <div class="fifa-stat">WR:<span>${wr}</span></div>
                            <div class="fifa-stat">M:<span>${p.games}</span></div>
                            ${goalsLine}${gcLine}
                        </div>
                        ${attrsRowHtml}
                        ${getPlayerPlaystyles(p).length?`<div class="arena-style-chips">${getPlayerPlaystyles(p).map(k=>`<span>${ARENA_PLAYSTYLES[k].icon} ${ARENA_PLAYSTYLES[k].label}</span>`).join('')}</div>`:''}
                        ${renderMilestoneBadges(p)}
                    </div>
                </div>`;
            if(admin){
                card.querySelector('.fifa-card-body')?.classList.add('has-move-btn');
                const move=document.createElement('button');move.type='button';move.className='move-btn';move.textContent='↔';move.title='Mută '+p.name;move.setAttribute('aria-label','Mută '+p.name);move.disabled=!!window._isLive;move.onclick=e=>{e.stopPropagation();openMoveSheet(p.id);};card.append(move);
            }
            const container = document.getElementById(`list-${team}`);
            if(container) container.appendChild(card);
        });
    });
    updateTeamStats();renderLeaderboard();renderStreakBanner();renderWeeklyCards();renderHistory();renderLobby();renderTeamTitles();applyThreeTeamUI();
    checkLiveStatus();
    localStorage.setItem('fb_club_v6',JSON.stringify(db));
    // Keep active tab (Meci Activ/Jucători/Lobby/Istoric) consistent după
    // fiecare re-randare de date — pe orice lățime, nu doar pe mobil (vezi
    // nota din switchMobileTab/initMobile pentru context complet).
    switchMobileTab(currentMobileTab || 'lobby');
    applyDashStatsVisibility();
    applyDashWrStatsVisibility();
    applyDashTagsVisibility();
    applyDashRolesVisibility();
    applyDashMilestonesVisibility();
    applyDashSpeedVisibility();
    applyDashAttrsVisibility();
    renderLiveBalanceQuality();
    if(typeof v8RefreshUI==='function')v8RefreshUI();
}

function analyzeTeamBalance(teamPlayers){
    if(!teamPlayers.length) return [{cls:'tbi-ok', msg:'—'}];
    const profile = computeTeamAttrProfile(teamPlayers);
    const warnings = [];
    const n = teamPlayers.length;
    // Threshold scales with team size
    const thr = n >= 5 ? -3 : n >= 3 ? -2 : -1;

    // BUCKET checks (sum of bucket axes vs threshold)
    const tehnicSum   = (profile.tehnica||0) + (profile.executie||0);
    const tacticSum   = (profile.strategie||0) + (profile.pozitionare||0) + (profile.mentalitate||0);
    const fizicSum    = (profile.viteza||0) + (profile.efort||0) + (profile.fizic||0);
    const defensivSum = (profile.aparare||0) + (profile.pozitionare||0);

    // Scale threshold by number of axes in bucket
    if(defensivSum < thr * 2)
        warnings.push({cls:'tbi-danger', msg:'🛡️ Apărare descoperită'});
    if(tacticSum < thr * 3)
        warnings.push({cls:'tbi-warn', msg:'🧠 Lipsă viziune / IQ tactic'});
    if(fizicSum < thr * 3)
        warnings.push({cls:'tbi-warn', msg:'💪 Profil fizic slab'});
    if(tehnicSum < thr * 2)
        warnings.push({cls:'tbi-warn', msg:'🎯 Lipsă execuție tehnică'});
    if((profile.mentalitate||0) < thr)
        warnings.push({cls:'tbi-warn', msg:'💡 Mentalitate fragilă'});
    if((profile.pozitionare||0) < thr)
        warnings.push({cls:'tbi-warn', msg:'📍 Poziționare slabă'});

    // Too many negative tags?
    const negCount = teamPlayers.flatMap(p=>getPlayerActiveTagObjects(p))
        .filter(o=>o.tag?.type==='neg').length;
    if(negCount >= n * 2)
        warnings.push({cls:'tbi-warn', msg:'☠️ Mulți factori negativi'});

    if(!warnings.length)
        return [{cls:'tbi-ok', msg:'✅ Echipă echilibrată'}];

    return warnings;
}

function updateTeamStats(){
    const oPlayers = db.players.filter(p=>!arenaIsFixedGK(p.id)&&p.status==='orange');
    const gPlayers = db.players.filter(p=>!arenaIsFixedGK(p.id)&&p.status==='green');

    ['orange','green'].forEach(team=>{
        const pl = team==='orange' ? oPlayers : gPlayers;
        const n = pl.length;
        const tot = pl.reduce((s,p)=>s+eaGetPlayerCard(p).effectiveOVR,0);
        const avg = n ? (tot/n).toFixed(1) : '—';
        document.getElementById(`avg-${team}`).textContent=`★ ${avg}`;
        document.getElementById(`count-${team}`).textContent=`${n} jucători`;
        document.getElementById(`bar-${team}`).style.width=(n?Math.min((tot/n)/99*100,100):0)+'%';
    });
    const bPlayers = db.players.filter(p=>!arenaIsFixedGK(p.id)&&p.status==='bench');
    document.getElementById('count-bench').textContent=`${bPlayers.length} jucători`;
    document.getElementById('count-active').textContent=`${db.players.filter(p=>!arenaIsFixedGK(p.id)&&p.status==='active').length} jucători`;
    // Echipa 4 (Alb) — vizibilă doar la teamFormat===4, urmează exact pattern-ul de la bench (echipa 3)
    const wPlayers = db.players.filter(p=>!arenaIsFixedGK(p.id)&&p.status==='white');
    const countWhiteEl = document.getElementById('count-white');
    if(countWhiteEl) countWhiteEl.textContent = `${wPlayers.length} jucători`;
    if(teamFormat===4 && wPlayers.length > 0){
        const wTot = wPlayers.reduce((s,p)=>s+eaGetPlayerCard(p).effectiveOVR,0);
        const wAvg = (wTot/wPlayers.length).toFixed(1);
        const avgElW = document.getElementById('avg-white');
        const barElW = document.getElementById('bar-white');
        const balElW = document.getElementById('balance-white');
        if(avgElW) avgElW.textContent = `★ ${wAvg}`;
        if(barElW) barElW.style.width = Math.min((wTot/wPlayers.length)/99*100,100)+'%';
        if(balElW){ const w=[]; balElW.className='team-balance-indicator'; balElW.innerHTML=w.map(x=>`<div class="${x.cls}" style="margin-bottom:1px;">${x.msg}</div>`).join(''); }
    } else {
        const avgElW = document.getElementById('avg-white');
        const balElW = document.getElementById('balance-white');
        if(avgElW) avgElW.textContent = '★ —';
        if(balElW){ balElW.className='team-balance-indicator'; balElW.innerHTML=''; }
    }
    // Show bench rating when 3-team mode
    if(threeTeamMode && bPlayers.length > 0){
        const bTot = bPlayers.reduce((s,p)=>s+eaGetPlayerCard(p).effectiveOVR,0);
        const bAvg = (bTot/bPlayers.length).toFixed(1);
        const avgEl = document.getElementById('avg-bench');
        const barEl = document.getElementById('bar-bench');
        const balEl = document.getElementById('balance-bench');
        if(avgEl) avgEl.textContent=`★ ${bAvg}`;
        if(barEl) barEl.style.width=Math.min((bTot/bPlayers.length)/99*100,100)+'%';
        if(balEl){const w=[];balEl.className='team-balance-indicator';balEl.innerHTML=w.map(x=>`<div class="${x.cls}" style="margin-bottom:1px;">${x.msg}</div>`).join('');}
    } else {
        const balEl=document.getElementById('balance-bench');
        if(balEl){balEl.className='team-balance-indicator';balEl.innerHTML='';}
    }

    // Team balance indicators
    function renderBalance(elId, players){
        const el=document.getElementById(elId);if(!el)return;
        const warnings=[];
        el.className='team-balance-indicator';
        el.style.display='';
        el.innerHTML=warnings.map(w=>`<div class="${w.cls}" style="margin-bottom:1px;">${w.msg}</div>`).join('');
    }
    renderBalance('balance-orange', oPlayers);
    renderBalance('balance-green', gPlayers);

    // Win probability banner
    const banner = document.getElementById('matchStatsBanner');
    if (oPlayers.length > 0 && gPlayers.length > 0) {
        const oSum = oPlayers.reduce((s,p)=>s+getSmartRating(p),0);
        const gSum = gPlayers.reduce((s,p)=>s+getSmartRating(p),0);
        const total = oSum + gSum;
        const oPct = Math.round((oSum/total)*100);
        const gPct = 100 - oPct;
        const oAvg = (oSum/oPlayers.length).toFixed(1);
        const gAvg = (gSum/gPlayers.length).toFixed(1);

        document.getElementById('probOrange').textContent     = oPct + '%';
        document.getElementById('probGreen').textContent      = gPct + '%';
        document.getElementById('probBarOrange').style.width  = oPct + '%';
        document.getElementById('probBarGreen').style.width   = gPct + '%';
        document.getElementById('avgLabelOrange').textContent = `★ ${oAvg} (${oPlayers.length} juc.)`;
        document.getElementById('avgLabelGreen').textContent  = `★ ${gAvg} (${gPlayers.length} juc.)`;
        if (banner) banner.style.display = 'none';
    } else {
        if (banner) banner.style.display = 'none';
    }
}
let currentLbTab = 'smart';
let currentLbPeriod = 'all';   // 'all' | 'month'
let lbExpanded = false;        // arată tot clasamentul, nu doar top 10
const LB_MIN_GAMES = 3;        // prag minim pt. taburi bazate pe rată (Win%, G/Meci)
const LB_PERIODLESS_TABS = ['smart','general']; // taburi bazate pe rating, nu pe perioadă

function setLeaderboardMode(m){ setLbTab(m); }
function setLbTab(tab){
    currentLbTab=tab;
    lbExpanded=false;
    document.querySelectorAll('.lb-tab').forEach(b=>b.classList.remove('active'));
    const btn=document.getElementById('lbt-'+tab);
    if(btn) btn.classList.add('active');
    const periodRow = document.getElementById('lbPeriodRow');
    if(periodRow) periodRow.style.display = LB_PERIODLESS_TABS.includes(tab) ? 'none' : 'flex';
    renderLeaderboard();
}
function setLbPeriod(period){
    currentLbPeriod=period;
    lbExpanded=false;
    document.querySelectorAll('.lb-period-btn').forEach(b=>b.classList.remove('active'));
    const btn=document.getElementById('lbp-'+period);
    if(btn) btn.classList.add('active');
    renderLeaderboard();
}
function toggleLbExpand(){ lbExpanded=!lbExpanded; renderLeaderboard(); }

// Calculează stats per jucător (meciuri/victorii/goluri/penalty-uri câștigate)
// strict din db.history, filtrat pe perioada aleasă — independent de p.wins/p.games (all-time).
function computeLbPeriodStats(period){
    const cutoff = period==='month' ? new Date(Date.now()-30*86400000) : null;
    const stats = {};
    const ensure = n => stats[n] || (stats[n] = {name:n, games:0, wins:0, goals:0, penaltyWins:0});
    db.history.forEach(h=>{
        if (cutoff){ const d=parseDateToObj(h.date); if(!d || d<cutoff) return; }
        const winO = h.winner==='Portocaliu', winG = h.winner==='Verde', winB = h.winner==='Negru';
        (h.orangePlayers||[]).forEach(n=>{ const s=ensure(n); s.games++; if(winO) s.wins++; });
        (h.greenPlayers ||[]).forEach(n=>{ const s=ensure(n); s.games++; if(winG) s.wins++; });
        (h.blackPlayers ||[]).forEach(n=>{ const s=ensure(n); s.games++; if(winB) s.wins++; });
        if (h.playerGoals) Object.entries(h.playerGoals).forEach(([n,g])=>{ ensure(n).goals += (g||0); });
        if (Array.isArray(h.roundsDetail)) h.roundsDetail.forEach(r=>{
            if (r.penalty_winner_name) ensure(r.penalty_winner_name).penaltyWins++;
        });
    });
    return stats;
}
function renderLeaderboard(){
    const medals=['🥇','🥈','🥉'];
    const content=document.getElementById('lbContent');
    if(!content) return;

    // Taburile bazate pe rating (Smart/General) rămân mereu all-time — perioada nu se aplică.
    const periodApplies = !LB_PERIODLESS_TABS.includes(currentLbTab);
    const usesPeriodStats = periodApplies && (currentLbPeriod==='month' || currentLbTab==='pen');
    const periodStats = usesPeriodStats ? computeLbPeriodStats(currentLbTab==='pen' ? currentLbPeriod : currentLbPeriod) : null;

    const gamesOf = p => usesPeriodStats ? (periodStats[p.name]?.games||0) : p.games;
    const winsOf  = p => usesPeriodStats ? (periodStats[p.name]?.wins ||0) : p.wins;
    const goalsOf = p => usesPeriodStats ? (periodStats[p.name]?.goals||0) : (p.totalGoals||0);

    const all = db.players;
    const withGames = usesPeriodStats
        ? db.players.filter(p=>(periodStats[p.name]?.games||0)>0)
        : db.players.filter(p=>p.games>0);

    let sorted=[], getValue, subLabel, bigColor='var(--star)', bigLabel;
    switch(currentLbTab){
        case 'smart':
            sorted=[...all].sort((a,b)=>getSmartRating(b)-getSmartRating(a));
            getValue=p=>getSmartRating(p);
            subLabel=p=>{const wr=p.games>0?((p.wins/p.games)*100).toFixed(0)+'%':'—';return wr+' WR · '+p.games+'M';};
            bigColor='#6b46c1'; bigLabel='★ OVR';
            break;
        case 'general':
            sorted=[...all].sort((a,b)=>getGeneralAvg(b)-getGeneralAvg(a));
            getValue=p=>getGeneralAvg(p).toFixed(1);
            subLabel=p=>{const wr=p.games>0?((p.wins/p.games)*100).toFixed(0)+'%':'—';return wr+' WR';};
            bigColor='var(--star)'; bigLabel='⭐ General';
            break;
        case 'goals':
            sorted=[...withGames].filter(p=>goalsOf(p)>0).sort((a,b)=>goalsOf(b)-goalsOf(a));
            getValue=p=>'⚽'+goalsOf(p);
            subLabel=p=>{const g=gamesOf(p);const gpg=g>0?(goalsOf(p)/g).toFixed(1):'—';return gpg+'/meci';};
            bigColor='#1b7a43'; bigLabel='⚽ Goluri';
            break;
        case 'wins':
            sorted=[...withGames].sort((a,b)=>winsOf(b)-winsOf(a));
            getValue=p=>'🏆'+winsOf(p);
            subLabel=p=>{const g=gamesOf(p);const wr=g>0?((winsOf(p)/g)*100).toFixed(0)+'%':'—';return wr+' WR';};
            bigColor='#c9820a'; bigLabel='🏆 Victorii';
            break;
        case 'games':
            sorted=[...withGames].sort((a,b)=>gamesOf(b)-gamesOf(a));
            getValue=p=>'📅'+gamesOf(p);
            subLabel=p=>winsOf(p)+'V / '+(gamesOf(p)-winsOf(p))+'P';
            bigColor='#1554b3'; bigLabel='📅 Meciuri';
            break;
        case 'wr':
            // Prag minim de meciuri, ca winrate-ul să nu fie umflat de un singur meci jucat
            sorted=[...withGames].filter(p=>gamesOf(p)>=LB_MIN_GAMES).sort((a,b)=>(winsOf(b)/gamesOf(b))-(winsOf(a)/gamesOf(a)));
            getValue=p=>((winsOf(p)/gamesOf(p))*100).toFixed(0)+'%';
            subLabel=p=>winsOf(p)+'V / '+gamesOf(p)+'M';
            bigColor='#2e7d32'; bigLabel='📈 Win Rate';
            break;
        case 'gpg':
            // Același prag minim — altfel 1 meci + 1 gol iese pe primul loc la rată
            sorted=[...withGames].filter(p=>gamesOf(p)>=LB_MIN_GAMES && goalsOf(p)>0)
                .sort((a,b)=>(goalsOf(b)/gamesOf(b))-(goalsOf(a)/gamesOf(a)));
            getValue=p=>(goalsOf(p)/gamesOf(p)).toFixed(2);
            subLabel=p=>goalsOf(p)+' goluri'+(usesPeriodStats && currentLbPeriod==='month' ? ' (30 zile)' : ' total');
            bigColor='#8a6800'; bigLabel='⚡ G/Meci';
            break;
        case 'pen':
            sorted=db.players.filter(p=>(periodStats[p.name]?.penaltyWins||0)>0)
                .sort((a,b)=>(periodStats[b.name]?.penaltyWins||0)-(periodStats[a.name]?.penaltyWins||0));
            getValue=p=>'🥅'+(periodStats[p.name]?.penaltyWins||0);
            subLabel=p=>(periodStats[p.name]?.penaltyWins||0)+' câștigate la penalty';
            bigColor='#b71c1c'; bigLabel='🥅 Penalty';
            break;
        default:
            sorted=[...all].sort((a,b)=>getSmartRating(b)-getSmartRating(a));
            getValue=p=>getSmartRating(p); subLabel=p=>p.games+'M'; bigColor='#6b46c1';
    }
    if(!sorted.length){
        const emptyMsg = usesPeriodStats && currentLbPeriod==='month'
            ? 'Niciun meci în ultimele 30 de zile.'
            : (currentLbTab==='pen' ? 'Nicio tură decisă la penalty încă.' : 'Fără date disponibile.');
        content.innerHTML=`<p style="color:#6b5840;font-size:.85rem;text-align:center;padding:14px;">${emptyMsg}</p>`;
        return;
    }
    const maxVal=parseFloat(String(getValue(sorted[0])).replace(/[^0-9.]/g,''))||1;
    const visibleCount = lbExpanded ? sorted.length : Math.min(10, sorted.length);
    content.innerHTML='<div style="display:flex;flex-direction:column;gap:4px;">'+
        sorted.slice(0,visibleCount).map((p,i)=>{
            const val=getValue(p);
            const numVal=parseFloat(String(val).replace(/[^0-9.]/g,''))||0;
            const pct=Math.round((numVal/maxVal)*100);
            const medalColors=['#ffd700','#c0c0c0','#cd7f32'];
            const bg=i===0?`rgba(167,139,250,.06)`:i===1?`rgba(192,192,192,.03)`:i===2?`rgba(205,127,50,.03)`:'transparent';
            const nameColor=i<3?'#fff':'#888';
            const form=getFormIndex(p);
            const dots=form.last5.slice(0,5).map(r=>`<span style="display:inline-block;width:5px;height:5px;border-radius:50%;background:${r==='W'?'#4caf50':'#a52020'};"></span>`).join('');
            return `<div style="display:flex;align-items:center;gap:8px;padding:7px 6px;border-radius:8px;background:${bg};border-bottom:1px solid #f5e9d4;">
                <span style="font-family:'Bebas Neue',sans-serif;font-size:${i<3?'1rem':'.8rem'};min-width:24px;text-align:center;color:${medalColors[i]||'#333'};">${medals[i]||(i+1)}</span>
                <div style="flex:1;min-width:0;">
                    <div style="font-weight:700;font-size:${i===0?'.9rem':'.82rem'};color:${nameColor};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${p.name}</div>
                    <div style="display:flex;align-items:center;gap:5px;margin-top:2px;">
                        <div style="flex:1;height:${i===0?'3px':'2px'};background:#e3d3ac;border-radius:1px;overflow:hidden;max-width:80px;"><div style="width:${pct}%;height:100%;background:${i===0?bigColor:'#d3bd8c'};border-radius:1px;"></div></div>
                        <span style="font-size:.58rem;color:#6b5840;">${subLabel(p)}</span>
                        <span style="font-size:.58rem;">${dots}</span>
                    </div>
                </div>
                <span style="font-family:'Bebas Neue',sans-serif;font-size:${i===0?'1.1rem':'.9rem'};color:${i===0?bigColor:i<3?'#aaa':'#444'};white-space:nowrap;">${val}</span>
            </div>`;
        }).join('')+
        (sorted.length>10 ? `<button class="lb-more-btn" onclick="toggleLbExpand()">${lbExpanded?'▲ Arată doar top 10':'▼ Vezi tot clasamentul ('+sorted.length+')'}</button>` : '')
        +'</div>';
}
// Returnează numele echipelor (Portocaliu/Verde/Negru) prezente într-un rând de istoric
// (fiecare rând de tip pereche are exact 2 din cele 3 populate).
function getRowTeamNames(h){
    const names = [];
    if ((h.orangePlayers||[]).length) names.push('Portocaliu');
    if ((h.greenPlayers ||[]).length) names.push('Verde');
    if ((h.blackPlayers ||[]).length) names.push('Negru');
    return names;
}

// Grupează rândurile de istoric: meciurile de 3 echipe (au roundsDetail) provenite din
// aceeași sesiune live (aceeași dată + created_at apropiat, la câteva minute distanță,
// pentru că toate perechile unei sesiuni se salvează în același apel, la rând) sunt
// puse laolaltă într-un singur "card de sesiune". Meciurile de 2 echipe rămân ca rânduri
// individuale, ca înainte.
function groupHistoryForDisplay(sorted){
    const SESSION_GAP_MS = 10*60*1000; // 10 minute — generos, dar separă sesiuni diferite din aceeași zi
    const items = [];
    let i = 0;
    while (i < sorted.length) {
        const h = sorted[i];
        const is3Team = Array.isArray(h.roundsDetail) && h.roundsDetail.length > 0;
        if (!is3Team) { items.push({type:'single', rows:[h]}); i++; continue; }
        const group = [h];
        let j = i+1;
        while (j < sorted.length) {
            const next = sorted[j];
            const nextIs3 = Array.isArray(next.roundsDetail) && next.roundsDetail.length > 0;
            if (!nextIs3 || next.date !== h.date) break;
            const tA = group[group.length-1].createdAt ? new Date(group[group.length-1].createdAt).getTime() : null;
            const tB = next.createdAt ? new Date(next.createdAt).getTime() : null;
            if (tA===null || tB===null || Math.abs(tA-tB) > SESSION_GAP_MS) break;
            group.push(next);
            j++;
        }
        items.push({type:'session', rows: group});
        i = j;
    }
    return items;
}

// "MVP din meciuri" — NU voturile colegilor (mvp_votes, sistem eliminat), ci
// golgheterul cu cele mai multe minute jucate: goluri + minute/90, calculat pe
// o sesiune întreagă sau pe un meci simplu. Aceeași logică ca în clasament.html
// și setari.html — sursă unică de adevăr pentru mvpCount (Smart Rating).
function computeSessionMvpWinner(rows){
    const manualId = rows.find(h=>h.manualMvpId!=null)?.manualMvpId ?? null;
    // cleared = "NICIUN MVP la acest meci" (setat explicit din setari.html, prin
    // coloana mvp_cleared) — diferit de manualId==null ("fără suprascriere,
    // folosește calculul"). Nu mai e -1 în manual_mvp_player_id (coloană foreign
    // key către players.id) — acel -1 era respins silențios de Postgres.
    if (rows.some(h=>h.mvpCleared)) return null;

    const totalGoals = {};
    rows.forEach(h => { Object.entries(h.playerGoals||{}).forEach(([n,g]) => { totalGoals[n]=(totalGoals[n]||0)+g; }); });
    const totalAssists = {};
    rows.forEach(h => { Object.entries(h.playerAssists||{}).forEach(([n,a]) => { totalAssists[n]=(totalAssists[n]||0)+a; }); });
    const totalSeconds = {};
    rows.forEach(h => {
        const rowSeconds = (h.roundsDetail||[]).reduce((s,r)=>s+(r.duration_sec||0),0);
        const playersInRow = new Set([...(h.orangePlayers||[]), ...(h.greenPlayers||[]), ...(h.blackPlayers||[])]);
        playersInRow.forEach(n => { totalSeconds[n] = (totalSeconds[n]||0) + rowSeconds; });
    });
    const allNames = new Set([...Object.keys(totalGoals), ...Object.keys(totalAssists), ...Object.keys(totalSeconds)]);
    const candidates = [...allNames].map(name => {
        const goals = totalGoals[name] || 0;
        const assists = totalAssists[name] || 0;
        const minutes = Math.round((totalSeconds[name]||0) / 60);
        return { name, goals, assists, minutes, score: goals + assists + minutes/90 };
    }).sort((a,b) => b.score - a.score);

    if (manualId != null) {
        const p = db.players.find(x=>x.id===manualId);
        if (p) {
            const existing = candidates.find(c=>c.name===p.name);
            return existing || { name: p.name, goals: 0, assists: 0, minutes: 0, score: 0 };
        }
    }
    return candidates[0] || null;
}

function renderHistory(){
    // Tabelul de istoric meciuri a fost scos din index.html (dublura lui
    // clasament.html, mult mai completă — meciuri, goluri, PDF etc.).
    // Gardă de siguranță: dacă elementele nu mai există, nu facem nimic
    // (restul lanțului din render() continuă normal).
    const thActions = document.getElementById('th-actions');
    if (!thActions) return;
    const admin = isAdmin();
    thActions.style.display = admin ? '' : 'none';
    document.querySelector('#match-history thead tr').lastElementChild.style.display = admin ? '' : 'none';

    const sorted = [...db.history].sort((a,b) => parseDateToObj(b.date) - parseDateToObj(a.date));

    if (!sorted.length) {
        document.querySelector('#match-history tbody').innerHTML =
            `<tr><td colspan="3" style="color:#7d6849;text-align:center;padding:20px;">Niciun meci înregistrat</td></tr>`;
        return;
    }

    const items = groupHistoryForDisplay(sorted);

    document.querySelector('#match-history tbody').innerHTML = items.map(item => {
        if (item.type === 'session') return renderSessionRow(item.rows, admin);
        return renderSingleMatchRow(item.rows[0], admin);
    }).join('');
}

// ── Un singur meci (2 echipe, sau 3 echipe fără altă pereche în aceeași sesiune) ──
function renderSingleMatchRow(h, admin){
    const origIdx = db.history.indexOf(h);
    const hasBlack = (h.blackPlayers||[]).length > 0;
    const _ws = getWinnerSideFromScore(h); // 'orange'|'green'|'black'|'draw'|null
    const winColor = _ws === 'orange' ? teamColors.orange
                   : _ws === 'green'  ? teamColors.green
                   : _ws === 'black'  ? '#3d3d3d'
                   : '#7d6849'; // draw
    const winnerBadge = `<span style="display:inline-block;padding:2px 8px;border-radius:20px;background:${winColor};color:#fff;font-size:.68rem;font-weight:700;white-space:nowrap;">${h.winner||'Egal'}</span>`;
    const imbalBadge = h.imbalanced ? `<span title="Dezechilibru 3+ goluri" style="font-size:.65rem;color:#b71c1c;margin-left:4px;">⚠️</span>` : '';

    const { teamsHTML, topScorerHTML } = renderPairBody(h);

    const adminBtns = admin ? `<button class="match-edit-btn" onclick="event.stopPropagation();openMatchEditor(${origIdx})" title="Editează">✏️</button>
        <button class="match-edit-btn" onclick="event.stopPropagation();confirmDeleteMatch(${origIdx})" title="Șterge" style="color:#c62828;">🗑️</button>` : '';

    return `<tr onclick="openMatchModal(${origIdx})" style="cursor:pointer;">
        <td style="vertical-align:top;padding-top:10px;">
            <div style="font-weight:700;font-size:.82rem;color:#3a2f1f;">${h.date||'—'}</div>
        </td>
        <td style="padding:8px 12px 8px 6px;">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:5px;">
                ${winnerBadge}${imbalBadge}
                ${h.score ? `<span style="font-size:.72rem;color:#7d6849;">ture: ${h.score}</span>` : ''}
            </div>
            <div style="background:#fffaf0;border-radius:8px;padding:6px 10px;border:1px solid #e3d3ac;min-width:220px;">
                ${teamsHTML}
            </div>
            ${topScorerHTML}
        </td>
        <td style="white-space:nowrap;vertical-align:top;padding-top:10px;">${adminBtns}</td>
    </tr>`;
}

// Construiește markup-ul comun (scoruri per echipă + golgheter) pentru o pereche —
// reutilizat atât de rândul individual, cât și de fiecare sub-secțiune dintr-o sesiune.
function renderPairBody(h){
    const hasBlack = (h.blackPlayers||[]).length > 0;
    const tg = h.teamGoals || { orange:0, green:0, black:0 };

    const penG = { orange:0, green:0, black:0 };
    if (Array.isArray(h.roundsDetail)) {
        h.roundsDetail.forEach(r=>{
            if (Array.isArray(r.penalty_shots)) {
                r.penalty_shots.forEach(s=>{
                    if (s.state==='goal' && penG[s.team]!==undefined) penG[s.team]++;
                });
            }
        });
    }

    const makeTeamScore = (names, teamKey, color, label) => {
        if (!names?.length) return '';
        const g = tg[teamKey] || 0;
        const pen = penG[teamKey] || 0;
        const isWinner = h.winner?.toLowerCase().includes(label.toLowerCase());
        return `<div style="display:flex;align-items:center;gap:6px;padding:3px 0;">
            <span style="width:8px;height:8px;border-radius:50%;background:${color};flex-shrink:0;display:inline-block;"></span>
            <span style="font-weight:700;font-size:.82rem;color:${isWinner?color:'#3a2f1f'};">${label}</span>
            <span style="font-size:.72rem;color:#7d6849;">(${names.length} juc.)</span>
            <span style="font-family:'Bebas Neue',sans-serif;font-size:1rem;margin-left:auto;color:${isWinner?color:'#3a2f1f'};min-width:18px;text-align:right;">${g}${pen>0?` <span style="font-family:'Rajdhani',sans-serif;font-size:.62rem;color:#7d6849;">(pen ${pen})</span>`:''}</span>
        </div>`;
    };

    const teamsHTML = [
        makeTeamScore(h.orangePlayers, 'orange', teamColors.orange, 'Portocaliu'),
        makeTeamScore(h.greenPlayers,  'green',  teamColors.green,  'Verde'),
        hasBlack ? makeTeamScore(h.blackPlayers, 'black', '#555', 'Negru') : '',
    ].filter(Boolean).join('<div style="height:1px;background:#e3d3ac;margin:1px 0;"></div>');

    const hattrick = h.topScorer && h.topScorer.goals >= 3;
    const topScorerHTML = h.topScorer
        ? `<div style="margin-top:5px;padding:3px 8px;background:${hattrick?'rgba(156,39,176,.1)':'#fdf3df'};border-radius:6px;border:1px solid ${hattrick?'rgba(156,39,176,.35)':'#e3d3ac'};font-size:.72rem;color:#4a3a26;display:inline-flex;align-items:center;gap:5px;">
            ${hattrick?'🎩':'⚽'} <b>${h.topScorer.name}</b> ${h.topScorer.goals} gol${h.topScorer.goals!==1?'uri':''}${hattrick?' <span style="color:#8e3a9e;font-weight:700;">HATTRICK!</span>':''}
           </div>`
        : '';

    return { teamsHTML, topScorerHTML, hattrick };
}

// ── Card de sesiune: mai multe perechi (Portocaliu vs Verde, Verde vs Negru, ...)
// din același meci de 3 echipe, agregate cu golgheter total, MVP, hattrick-uri și
// "povestea" în ordine cronologică. ──
function renderSessionRow(rows, admin){
    // Cronologic: cel mai vechi rând primul (rows vine în ordine descrescătoare)
    const chrono = [...rows].reverse();
    const first = chrono[0];
    const origIdxFirst = db.history.indexOf(first);

    // Golgheter + MVP total pe sesiune (sumă peste toate perechile, EXCLUZÂND penalty)
    const totalGoals = {};
    chrono.forEach(h => {
        Object.entries(h.playerGoals||{}).forEach(([n,g]) => { totalGoals[n]=(totalGoals[n]||0)+g; });
    });

    // Minute jucate per jucător, cumulate pe toată sesiunea — suma duratelor turelor
    // (roundsDetail[].duration_sec) din FIECARE pereche în care a fost pe teren.
    // Un jucător care a jucat mult mai multe minute e mai valoros la MVP, la goluri
    // egale sau apropiate, decât unul care a marcat similar dar a stat mult pe bancă.
    const totalSeconds = {};
    chrono.forEach(h => {
        const rowSeconds = (h.roundsDetail||[]).reduce((s,r)=>s+(r.duration_sec||0),0);
        const playersInRow = new Set([...(h.orangePlayers||[]), ...(h.greenPlayers||[])]);
        playersInRow.forEach(n => { totalSeconds[n] = (totalSeconds[n]||0) + rowSeconds; });
    });

    // Scor compus: goluri + bonus proporțional cu minutele jucate (90 min jucate =
    // echivalentul unui gol în plus). Golurile rămân factorul principal — bonusul de
    // minute contează mai ales la goluri egale sau apropiate, nu răstoarnă un
    // decalaj mare de goluri.
    const allNames = new Set([...Object.keys(totalGoals), ...Object.keys(totalSeconds)]);
    const mvpCandidates = [...allNames].map(name => {
        const goals = totalGoals[name] || 0;
        const minutes = Math.round((totalSeconds[name]||0) / 60);
        const score = goals + minutes / 90;
        return { name, goals, minutes, score };
    }).sort((a,b) => b.score - a.score);
    const sessionTop = mvpCandidates[0] || null;

    // Penalty — cel mai bun marcator la penalty pe toată sesiunea (separat, informativ)
    const totalPenGoals = {};
    chrono.forEach(h => {
        Object.entries(h.playerPenaltyGoals||{}).forEach(([n,g]) => { totalPenGoals[n]=(totalPenGoals[n]||0)+g; });
    });
    const totalPenSorted = Object.entries(totalPenGoals).sort((a,b)=>b[1]-a[1]);
    const sessionPenTop = totalPenSorted[0] ? {name:totalPenSorted[0][0], goals:totalPenSorted[0][1]} : null;

    // Hattrick-uri — orice jucător cu ≥3 goluri într-o SINGURĂ poveste de pereche
    const hattricks = [];
    chrono.forEach(h => {
        if (h.topScorer && h.topScorer.goals >= 3) {
            hattricks.push({ name: h.topScorer.name, goals: h.topScorer.goals, teams: getRowTeamNames(h) });
        }
    });

    // Bilanț per echipă în sesiune: victorii / meciuri jucate în cadrul sesiunii
    const teamPlayed = {}, teamWon = {};
    chrono.forEach(h => {
        getRowTeamNames(h).forEach(t => { teamPlayed[t]=(teamPlayed[t]||0)+1; });
        if (h.winner) teamWon[h.winner]=(teamWon[h.winner]||0)+1;
    });
    const standingColor = { Portocaliu: teamColors.orange, Verde: teamColors.green, Negru: '#555' };
    const standingHTML = Object.keys(teamPlayed).map(t =>
        `<span style="color:${standingColor[t]||'#3a2f1f'};font-weight:700;">${t}</span> <span style="color:#7d6849;">${teamWon[t]||0}/${teamPlayed[t]}</span>`
    ).join('<span style="color:#c9b587;margin:0 6px;">·</span>');

    // Poveste cronologică: "Portocaliu vs Verde → Verde vs Negru → ..."
    const storyHTML = chrono.map((h,idx) => {
        const [tA,tB] = getRowTeamNames(h);
        return `<span style="white-space:nowrap;">${idx===0?'<b>Start:</b> ':'→ '}${tA||'?'} vs ${tB||'?'} <span style="color:#7d6849;">(${h.score||'—'}, câștigă ${h.winner||'—'})</span></span>`;
    }).join(' ');

    // Sub-secțiuni pentru fiecare pereche, în ordine cronologică
    const pairSections = chrono.map((h) => {
        const origIdx = db.history.indexOf(h);
        const { teamsHTML, topScorerHTML } = renderPairBody(h);
        const [tA,tB] = getRowTeamNames(h);
        const editBtns = admin ? `<button class="match-edit-btn" onclick="event.stopPropagation();openMatchEditor(${origIdx})" title="Editează">✏️</button>
            <button class="match-edit-btn" onclick="event.stopPropagation();confirmDeleteMatch(${origIdx})" title="Șterge" style="color:#c62828;">🗑️</button>` : '';
        return `<div onclick="openMatchModal(${origIdx})" style="cursor:pointer;background:#fffaf0;border-radius:8px;padding:8px 10px;border:1px solid #e3d3ac;margin-bottom:6px;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
                <span style="font-size:.68rem;color:#7d6849;font-weight:700;text-transform:uppercase;letter-spacing:.4px;">${tA||'?'} vs ${tB||'?'} <span style="font-weight:400;text-transform:none;">· ture ${h.score||'—'}</span></span>
                <span onclick="event.stopPropagation()">${editBtns}</span>
            </div>
            ${teamsHTML}
            ${topScorerHTML}
        </div>`;
    }).join('');

    return `<tr>
        <td colspan="3" style="padding:10px 4px;">
            <div style="background:linear-gradient(135deg,#fdf3df,#f5e9d4);border:1px solid #dcc89a;border-radius:12px;padding:12px 14px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
                    <div style="display:flex;align-items:center;gap:8px;">
                        <span style="font-family:'Bebas Neue',sans-serif;font-size:1rem;letter-spacing:1px;color:#7d6849;">🎮 SESIUNE 3 ECHIPE</span>
                        <span style="font-weight:700;font-size:.82rem;color:#3a2f1f;">${first.date||'—'}</span>
                    </div>
                    <span style="font-size:.68rem;color:#7d6849;">${chrono.length} meciuri jucate</span>
                </div>

                <div style="font-size:.68rem;margin-bottom:8px;">${standingHTML}</div>

                <div style="font-size:.72rem;color:#4a3a26;margin-bottom:10px;line-height:1.6;">${storyHTML}</div>

                <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
                    ${sessionTop ? `<div style="padding:4px 10px;background:rgba(27,122,67,.1);border:1px solid rgba(27,122,67,.3);border-radius:7px;font-size:.72rem;color:#1b7a43;font-weight:700;">⭐ MVP sesiune: ${sessionTop.name} (${sessionTop.goals} goluri · ${sessionTop.minutes} min)</div>` : ''}
                    ${sessionPenTop ? `<div style="padding:4px 10px;background:rgba(125,104,73,.1);border:1px solid rgba(125,104,73,.3);border-radius:7px;font-size:.72rem;color:#7d6849;font-weight:700;">🥅 Penalty: ${sessionPenTop.name} (${sessionPenTop.goals})</div>` : ''}
                    ${hattricks.map(ht => `<div style="padding:4px 10px;background:rgba(156,39,176,.1);border:1px solid rgba(156,39,176,.3);border-radius:7px;font-size:.72rem;color:#8e3a9e;font-weight:700;">🎩 Hattrick: ${ht.name} (${ht.goals}, ${ht.teams.join(' vs ')})</div>`).join('')}
                </div>

                ${pairSections}
            </div>
        </td>
    </tr>`;
}

// Elimină diacriticele ca să caute "Stefan" -> "Ștefan", "Barbu" -> "Bărbu" etc.
function normalizeSearchStr(s){
    return (s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
}
function filterLobbySearch(value){
    lobbySearchQuery = value;
    const clearBtn = document.getElementById('lobbySearchClear');
    if(clearBtn) clearBtn.style.display = value ? 'block' : 'none';
    renderLobby();
}
function clearLobbySearch(){
    lobbySearchQuery = '';
    const input = document.getElementById('lobbySearch');
    if(input){ input.value = ''; input.focus(); }
    const clearBtn = document.getElementById('lobbySearchClear');
    if(clearBtn) clearBtn.style.display = 'none';
    renderLobby();
}

// ISO weekday: 1 = Luni ... 7 = Duminică. Data calendaristică nu depinde de fusul orar.
function normalizePreferredDays(days){
    return [...new Set((Array.isArray(days)?days:[]).map(Number).filter(n=>Number.isInteger(n)&&n>=1&&n<=7))].sort((a,b)=>a-b);
}
function weekdayFromMatchDate(date){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')) return null;
    const parsed = new Date(date+'T12:00:00Z');
    if(!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10)!==date) return null;
    return parsed.getUTCDay() || 7;
}
function weekdayLobbyKey(){ return `${db.activeMatch}:${db.nextMatch.date||''}`; }
function setLobbyWeekdayMode(all){
    lobbyAllDays.set(weekdayLobbyKey(),!!all);
    // Alegerea explicită a unui filtru încheie căutarea globală.
    lobbySearchQuery='';
    const input=document.getElementById('lobbySearch'); if(input) input.value='';
    const clear=document.getElementById('lobbySearchClear'); if(clear) clear.style.display='none';
    renderLobby();
}
function playerHasLobbyAnswer(p,nm){
    return (nm.confirmedIds||[]).some(id=>String(id)===String(p.id)) || (nm.absentIds||[]).some(id=>String(id)===String(p.id));
}
function getWeekdayLobbySelection(players,nm,showAll=false,searching=false){
    const day = weekdayFromMatchDate(nm.date);
    const configured = players.some(p=>normalizePreferredDays(p.preferredDays).length>0);
    const filtered = day && configured ? players.filter(p=>normalizePreferredDays(p.preferredDays).includes(day)||playerHasLobbyAnswer(p,nm)||!!p.manualAttrs?._guest_for) : players;
    return {day, configured, filtered, visible:showAll||searching?players:filtered};
}
function weekdayButtons(days,onToggle,disabled=false){
    const wrap=document.createElement('div'); wrap.className='weekday-buttons';
    WEEKDAY_SHORT.forEach((label,i)=>{
        const btn=document.createElement('button'); btn.type='button'; btn.className='weekday-button';
        btn.textContent=label; btn.title=WEEKDAYS[i]; btn.setAttribute('aria-label',WEEKDAYS[i]);
        btn.setAttribute('aria-pressed',String(days.includes(i+1))); btn.disabled=disabled;
        btn.onclick=()=>onToggle(i+1); wrap.appendChild(btn);
    });
    return wrap;
}
function flipWeekday(days,day){ return normalizePreferredDays(days.includes(day)?days.filter(d=>d!==day):[...days,day]); }
async function persistPreferredDays(playerId,days){
    if(!isAdmin()) throw new Error('Doar adminul poate modifica preferințele.');
    const normalized=normalizePreferredDays(days);
    // Scriem exclusiv coloana nouă, fără să suprascriem ratingul, statusul sau statisticile.
    const {data,error}=await sb.from('players').update({preferred_days:normalized}).eq('id',playerId).select('id,preferred_days').single();
    if(error) throw error;
    if(!data) throw new Error('Jucătorul nu a putut fi actualizat.');
    const p=db.players.find(x=>String(x.id)===String(playerId));
    if(p) p.preferredDays=normalizePreferredDays(data.preferred_days);
}
function refreshPreferredDaysLobby(){
    try{localStorage.setItem('fb_club_v6',JSON.stringify(db));}catch(_){}
    renderLobby();
}
function openWeekdayPreferences(){
    if(!isAdmin()) return;
    weekdayDraft=new Map();
    document.getElementById('weekdayPlayerSearch').value='';
    document.getElementById('weekdayPrefsOverlay').style.display='flex';
    renderWeekdayPreferences();
}
function closeWeekdayPreferences(){
    if(weekdaySaving) return;
    if(weekdayDraft.size && !window.confirm('Renunți la modificările nesalvate?')) return;
    weekdayDraft.clear(); document.getElementById('weekdayPrefsOverlay').style.display='none';
}
function renderWeekdayPreferences(){
    const list=document.getElementById('weekdayPrefsList'); if(!list) return;
    const q=normalizeSearchStr(document.getElementById('weekdayPlayerSearch').value.trim());
    const players=[...db.players].sort((a,b)=>a.name.localeCompare(b.name,'ro'));
    list.replaceChildren();
    const frag=document.createDocumentFragment();
    players.filter(p=>normalizeSearchStr(p.name).includes(q)).forEach(p=>{
        const days=weekdayDraft.get(p.id)||normalizePreferredDays(p.preferredDays);
        const row=document.createElement('div'); row.className='weekday-player-row';
        const info=document.createElement('div'); info.className='weekday-player-info';
        const name=document.createElement('strong'); name.textContent=p.name;
        const detail=document.createElement('small'); detail.textContent=days.length?days.map(d=>WEEKDAY_SHORT[d-1]).join(' · '):'Neconfigurat';
        info.append(name,detail); row.appendChild(info);
        row.appendChild(weekdayButtons(days,day=>{
            const next=flipWeekday(days,day);
            if(next.join(',')===normalizePreferredDays(p.preferredDays).join(',')) weekdayDraft.delete(p.id);
            else weekdayDraft.set(p.id,next);
            renderWeekdayPreferences();
        },weekdaySaving));
        frag.appendChild(row);
    });
    list.appendChild(frag);
    if(!list.childElementCount) list.textContent='Niciun jucător găsit.';
    document.getElementById('weekdayPrefsSummary').textContent=`${players.filter(p=>(weekdayDraft.get(p.id)||normalizePreferredDays(p.preferredDays)).length).length}/${players.length} configurați · ${weekdayDraft.size} modificări`;
    const save=document.getElementById('weekdayPrefsSave'); save.disabled=weekdaySaving||!weekdayDraft.size;
    save.textContent=weekdaySaving?'Se salvează…':'Salvează modificările';
}
async function saveWeekdayPreferences(){
    if(!isAdmin()||weekdaySaving||!weekdayDraft.size) return;
    weekdaySaving=true; renderWeekdayPreferences();
    const entries=[...weekdayDraft];
    const results=await Promise.allSettled(entries.map(async ([id,days])=>{
        await persistPreferredDays(id,days); weekdayDraft.delete(id);
    }));
    weekdaySaving=false; refreshPreferredDaysLobby(); renderWeekdayPreferences();
    const failures=results.filter(r=>r.status==='rejected');
    if(failures.length) showToast(`⚠️ ${failures.length} nesalvate: ${failures[0].reason.message||failures[0].reason}`);
    else showToast(`✅ Preferințe salvate pentru ${entries.length} jucători.`,'g');
}
function renderProfileWeekdays(p,reset=false){
    const panel=document.getElementById('profileWeekdays'); if(!panel) return;
    if(reset) profileWeekdayDraft=normalizePreferredDays(p.preferredDays);
    const days=isAdmin()?profileWeekdayDraft:normalizePreferredDays(p.preferredDays);
    panel.replaceChildren();
    const title=document.createElement('strong'); title.textContent='📅 Zile preferate de joc'; panel.appendChild(title);
    panel.appendChild(weekdayButtons(days,day=>{
        profileWeekdayDraft=flipWeekday(profileWeekdayDraft,day); renderProfileWeekdays(p);
    },!isAdmin()||profileWeekdaySaving));
    const hint=document.createElement('small'); hint.textContent=days.length?days.map(d=>WEEKDAYS[d-1]).join(', '):'Nicio zi configurată'; panel.appendChild(hint);
    if(isAdmin()){
        const save=document.createElement('button'); save.type='button'; save.className='weekday-save';
        save.textContent=profileWeekdaySaving?'Se salvează…':'Salvează zilele';
        save.disabled=profileWeekdaySaving||days.join(',')===normalizePreferredDays(p.preferredDays).join(',');
        save.onclick=async()=>{
            profileWeekdaySaving=true; renderProfileWeekdays(p);
            try{ await persistPreferredDays(p.id,days); refreshPreferredDaysLobby(); showToast('✅ Zile preferate salvate.','g'); }
            catch(e){showToast('⚠️ '+e.message);}
            finally{profileWeekdaySaving=false; if(String(currentPlayerId)===String(p.id)) renderProfileWeekdays(p); else {const active=db.players.find(x=>x.id==currentPlayerId);if(active) renderProfileWeekdays(active);}}
        };
        panel.appendChild(save);
    }
}
function renderScheduleWeekdayPreview(){
    const el=document.getElementById('scheduleWeekdayPreview'); if(!el)return;
    const day=weekdayFromMatchDate(document.getElementById('scheduleDate').value);
    if(!day){el.textContent='';return;}
    const count=db.players.filter(p=>normalizePreferredDays(p.preferredDays).includes(day)).length;
    el.textContent=`${WEEKDAYS[day-1]} · ${count} jucători cu această zi preferată`;
}

function renderLobby(){
    renderMatchTabs();
    const nm=db.nextMatch;
    const dtEl=document.getElementById('lobbyDatetime');
    const bd = document.getElementById('matchBannerDate');

    // Check if next match date+time is actually in the past
    const matchIsPast = nm.date && (() => {
        const dt = new Date(nm.date + 'T' + (nm.time || '23:59'));
        return dt < new Date();
    })();

    if(nm.date && !matchIsPast){
        const d=new Date(nm.date+'T'+(nm.time||'00:00'));
        let str=d.toLocaleDateString('ro-RO',{weekday:'short',day:'numeric',month:'short'});
        if(nm.time)str+=' · '+nm.time;
        if(nm.location)str+=' · '+nm.location;
        dtEl.textContent=str;dtEl.className='lobby-datetime';
        if(bd) bd.textContent='📅 ' + str;
    }else{
        dtEl.textContent='Niciun meci programat';dtEl.className='lobby-datetime no-date';
        if(bd) bd.textContent='';
    }

    const container=document.getElementById('lobbyPlayers');container.innerHTML='';
    // Prezență recentă — ultimele N meciuri (db.history e deja sortat, cel mai recent primul)
    const RECENT_WINDOW = 12;
    const recentMatches = db.history.slice(0, RECENT_WINDOW);
    const recentTotal = recentMatches.length;
    const showStats = recentTotal >= 3; // sub 3 meciuri recente, procentul e prea zgomotos
    const playedIn = (p,h) => (h.orangePlayers||[]).includes(p.name) || (h.greenPlayers||[]).includes(p.name) || (h.blackPlayers||[]).includes(p.name);
    const withRate = db.players.map(p=>{
        const recentCount = recentMatches.filter(h=>playedIn(p,h)).length;
        const rate = recentTotal>0 ? recentCount/recentTotal : 0;
        return {p, rate, recentCount};
    });
    // A. Ordine alfabetică — prezența se vede acum prin glow-ul de mai jos
    // (presence-high/presence-mid), nu prin ordinea din listă.
    let sortedPlayers = withRate
        .sort((a,b)=> a.p.name.localeCompare(b.p.name,'ro'));

    // Filtrul implicit folosește ziua meciului activ; răspunsurile existente rămân vizibile.
    const searchQ = normalizeSearchStr(lobbySearchQuery.trim());
    const allMode = lobbyAllDays.get(weekdayLobbyKey())===true;
    const selection = getWeekdayLobbySelection(db.players.filter(arenaV6GuestVisible),nm,allMode,!!searchQ);
    const visibleIds = new Set(selection.visible.map(p=>p.id));
    sortedPlayers = sortedPlayers.filter(({p})=>visibleIds.has(p.id));
    const bar=document.getElementById('lobbyWeekdayBar');
    const label=document.getElementById('lobbyWeekdayLabel');
    const dayButton=document.getElementById('lobbyWeekdayOnly');
    const allButton=document.getElementById('lobbyWeekdayAll');
    if(bar&&label&&dayButton&&allButton){
        bar.hidden=!selection.day;
        dayButton.disabled=!selection.configured;
        dayButton.textContent=selection.day?WEEKDAYS[selection.day-1]:'Ziua meciului';
        const effectiveAll=allMode||!!searchQ||!selection.configured;
        dayButton.setAttribute('aria-pressed',String(!effectiveAll));
        allButton.setAttribute('aria-pressed',String(effectiveAll));
        const preferredCount=db.players.filter(p=>normalizePreferredDays(p.preferredDays).includes(selection.day)).length;
        label.textContent=searchQ?'Căutare în toți jucătorii, inclusiv invitații.':!selection.configured?'Configurează zilele preferate pentru a activa filtrarea.':`${preferredCount} preferă ${WEEKDAYS[selection.day-1]||'această zi'} · ${selection.filtered.length} în lista zilei (inclusiv răspunsurile existente)`;
    }
    // Căutarea include toți jucătorii pentru adăugarea rapidă a invitaților.
    if (searchQ) {
        sortedPlayers = sortedPlayers.filter(({p}) => normalizeSearchStr(p.name).includes(searchQ));
    }

    if (!sortedPlayers.length) {
        const empty=document.createElement('div'); empty.className='weekday-empty';
        empty.textContent=searchQ?`Niciun jucător găsit pentru „${lobbySearchQuery.trim()}”.`:'Niciun jucător configurat pentru această zi. Selectează „Toți jucătorii” sau configurează preferințele.';
        container.appendChild(empty);
    }

    sortedPlayers.forEach(({p,rate,recentCount})=>{
        const confirmed = nm.confirmedIds.includes(p.id);
        const absent    = nm.absentIds?.includes(p.id);
        const chip=document.createElement('div');
        let chipClass = 'lobby-player-chip';
        // Prezență — fundal colorat proporțional cu rata din ultimele 12 meciuri
        // (independent de confirmed/absent, care țin doar de meciul următor).
        // 4 trepte acum (nu 2) — cu fereastra de 12 meciuri avem destulă
        // granularitate ca să separăm clar "aproape mereu prezent" de "prezent
        // ocazional", nu doar "activ / nu prea activ".
        let presenceTier = '';
        if (showStats) {
            if (rate >= 0.83)      presenceTier = 'presence-elite'; // 10+/12
            else if (rate >= 0.58) presenceTier = 'presence-high';  // 7+/12
            else if (rate >= 0.33) presenceTier = 'presence-mid';   // 4+/12
            else if (rate >= 0.15) presenceTier = 'presence-low';   // 2+/12
        }
        if (presenceTier) chipClass += ' ' + presenceTier;
        let dotHtml = '<div class="chip-dot"></div>';
        const presenceIcon = presenceTier === 'presence-elite' ? '🔥 ' : '';
        let nameHtml = `<span class="chip-name">${presenceIcon}${p.name}</span>`;
        if(confirmed){
            chipClass += ' confirmed';
            dotHtml = '<div class="chip-dot"></div>';
        } else if(absent){
            chipClass += ' absent';
            dotHtml = '<span style="font-size:0.75rem;line-height:1;">✕</span>';
        }
        chip.className = chipClass;
        // C. Badge de regularitate — câte din ultimele meciuri a jucat
        const rateBadge = showStats
            ? `<span title="${recentCount}/${recentTotal} din ultimele meciuri" style="font-size:.6rem;color:${rate>=0.58?'#1b7a43':rate>=0.33?'#9c4f00':'#b71c1c'};margin-left:3px;">${recentCount}/${recentTotal}</span>`
            : '';
        const state=confirmed?'confirmed':absent?'absent':'pending';
        if(arenaPresenceFilter!=='all'&&arenaPresenceFilter!==state)return;
        const info=document.createElement('div');info.className='arena-player-info';
        const name=document.createElement('span');name.className='chip-name';name.textContent=p.name;
        const meta=document.createElement('small');meta.textContent='Rating '+getGeneralAvg(p).toFixed(1)+(showStats?' · '+recentCount+'/'+recentTotal+' recente':'');
        const avatar=document.createElement('span');avatar.className='v8-avatar';avatar.textContent=p.name.trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();avatar.setAttribute('aria-hidden','true');chip.append(avatar);
        meta.textContent=(getPlayerPrimaryPos(p)||'Jucător')+' · '+(confirmed?'Prezent':absent?'Absent':'În așteptare');
        info.append(name,meta);chip.append(info);info.onclick=()=>openModal(p.id);info.tabIndex=0;info.setAttribute('role','button');info.setAttribute('aria-label','Profil '+p.name);info.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openModal(p.id);}};
        const statusBox=document.createElement('div');statusBox.className='v8-attendance-actions';
        if(isAdmin())for(const [target,sign,label] of [['confirmed','✓','Prezent'],['absent','×','Absent']]){
            const status=document.createElement('button');status.type='button';status.className='arena-presence-state v8-attend '+target;status.textContent=sign;status.setAttribute('aria-label',p.name+' · '+label);status.title=label;status.setAttribute('aria-pressed',String(state===target));status.disabled=arenaAttendanceBusy||!!window._isLive;status.onclick=()=>toggleLobbyPresence(p.id,state===target?'pending':target);statusBox.append(status);
        }else{const stateLabel=document.createElement('span');stateLabel.className='v8-read-state '+state;stateLabel.textContent=confirmed?'✓':absent?'×':'—';stateLabel.title=meta.textContent;statusBox.append(stateLabel);}
        chip.append(statusBox);
        container.appendChild(chip);
    });

    const cnt = nm.confirmedIds.length;
    const absCnt = nm.absentIds?.length || 0;
    // Contorul de răspunsuri restante se referă la grupul afișat, nu la alte zile.
    const countScope=allMode?db.players:selection.filtered;
    const pending = countScope.filter(p=>!playerHasLobbyAnswer(p,nm)).length;
    let countText = '';
    if(cnt > 0) countText += `✅ ${cnt} prezenți`;
    if(absCnt > 0) countText += (countText?' · ':'') + `❌ ${absCnt} absenți`;
    if(pending > 0) countText += (countText?' · ':'') + `⏳ ${pending} fără răspuns${selection.day&&selection.configured&&!allMode?' în grupul zilei':''}`;
    arenaRenderPresenceSummary(nm,pending);
    if(!container.children.length){const empty=document.createElement('div');empty.className='weekday-empty';empty.textContent='Niciun jucător cu această stare.';container.append(empty);}
    document.getElementById('lobbyCount').textContent = countText || 'Nimeni nu a răspuns încă.';

    // Diagnostic — dacă nu vezi glow-ul de prezență pe niciun chip, uită-te aici:
    // showStats trebuie să fie true (minim 3 meciuri recente în istoric) ca să
    // apară vreun glow. Sub 3 meciuri, glow-ul e dezactivat intenționat (procentul
    // ar fi prea zgomotos cu așa puține date).
    const eliteCount = withRate.filter(x=>x.rate>=0.83).length;
    const highCount  = withRate.filter(x=>x.rate>=0.58 && x.rate<0.83).length;
    const midCount   = withRate.filter(x=>x.rate>=0.33 && x.rate<0.58).length;
    const lowCount   = withRate.filter(x=>x.rate>=0.15 && x.rate<0.33).length;
    console.log(`🟡 Prezență lobby (fereastră=${RECENT_WINDOW}): showStats=${showStats} (recentTotal=${recentTotal}) · elite=${eliteCount} · high=${highCount} · mid=${midCount} · low=${lowCount}`);
}

async function toggleLobbyPresence(playerId,targetState){
    if(!isAdmin()){showToast('⚠️ Doar administratorul poate modifica lista.');return;}
    if(window._isLive){showToast('⚠️ Meciul este live.');return;}
    if(arenaAttendanceBusy||arenaMoveBusy||!arenaSyncReady())return;
    const slot=db.activeMatch,nm=db.matches[slot],p=db.players.find(x=>x.id==playerId);if(!p)return;
    const before={confirmed:[...nm.confirmedIds],absent:[...(nm.absentIds||[])],status:p.status};
    const ids=nm.confirmedIds,abs=nm.absentIds||(nm.absentIds=[]);
    const inConf=ids.indexOf(playerId),inAbs=abs.indexOf(playerId);
    if(['confirmed','absent','pending'].includes(targetState)){
        const prior=inConf!==-1?'confirmed':inAbs!==-1?'absent':'pending';
        if(prior===targetState)return;
        if(inConf!==-1)ids.splice(inConf,1);if(inAbs!==-1)abs.splice(inAbs,1);
        if(targetState==='confirmed'){ids.push(playerId);if(p.status==='active')p.status='bench';}
        else if(targetState==='absent'){abs.push(playerId);p.status='active';}
        else if(inConf!==-1)p.status='active';
    }else{
        if(inConf===-1&&inAbs===-1){ids.push(playerId);if(p.status==='active')p.status='bench';}
        else if(inConf!==-1){ids.splice(inConf,1);abs.push(playerId);p.status='active';}
        else abs.splice(inAbs,1);
    }
    arenaAttendanceBusy=true;let statusSaved=false;
    try{
        renderLobby();
        if(p.status!==before.status){const {error}=await sb.from('players').update({status:p.status}).eq('id',p.id);if(error)throw error;statusSaved=true;}
        await dbSaveNextMatch(slot);
        await arenaSyncBoard();
    }catch(e){nm.confirmedIds=before.confirmed;nm.absentIds=before.absent;p.status=before.status;if(statusSaved)try{await sb.from('players').update({status:p.status}).eq('id',p.id);}catch(_){}showToast('⚠️ Prezența nu a fost salvată: '+e.message);}
    finally{arenaAttendanceBusy=false;render();}
}

function openScheduleModal(){
    const nm=db.nextMatch;
    const stl=document.getElementById('scheduleTitle'); if(stl) stl.textContent='📅 Programează Meciul '+db.activeMatch;
    document.getElementById('scheduleDate').value=nm.date||'';
    document.getElementById('scheduleTime').value=nm.time||'';
    document.getElementById('scheduleLocation').value=nm.location||'';
    renderScheduleWeekdayPreview();
    document.getElementById('scheduleOverlay').style.display='flex';
}
function closeScheduleModal(){document.getElementById('scheduleOverlay').style.display='none';}
async function saveSchedule(){
    if(!arenaSyncReady())return;
    const oldDate=db.nextMatch.date;
    db.nextMatch.date=document.getElementById('scheduleDate').value||null;
    if(oldDate!==db.nextMatch.date)lobbyAllDays.delete(weekdayLobbyKey());
    db.nextMatch.time=document.getElementById('scheduleTime').value||null;
    db.nextMatch.location=document.getElementById('scheduleLocation').value.trim()||null;
    renderLobby();closeScheduleModal();
    try{
        await dbSaveNextMatch();
        showToast('📅 Meci programat!');
        // Send push notifications to all subscribers
        await sendPushToAll({
            title:`⚽ Meciul ${db.activeMatch} programat!`,
            body:`${db.nextMatch.date||''}${db.nextMatch.time?' · '+db.nextMatch.time:''}${db.nextMatch.location?' · '+db.nextMatch.location:''}`,
            url: window.location.origin
        });
    }catch(e){showToast('⚠️ '+e.message);}
}
async function clearSchedule(){
    if(!arenaSyncReady())return;
    db.nextMatch=blankMatch();db.players.forEach(p=>p.status='active');
    renderLobby();closeScheduleModal();
    try{await dbSaveNextMatch();await arenaSyncBoard();render();showToast('🗑️ Meci șters.');}catch(e){showToast('⚠️ '+e.message);}
}
function formTeamsFromLobby(){doBalance('smart');}

function addNewPlayer(){
    const name=prompt('Numele jucătorului nou:');if(!name||!name.trim())return;
    const newP={id:Date.now(),name:name.trim(),status:'active',wins:0,games:0,matchHistory:[],ratings:[{_dbId:null,rater:'Initial',date:today,general:5,viteza:5,tehnica:5,strategie:5,aparare:5}]};
    db.players.push(newP);render();
    dbUpdatePlayer(newP,true)
        .then(()=>sb.from('ratings').insert({player_id:newP.id,rater:'Initial',date:today,general:5,viteza:5,tehnica:5,strategie:5,aparare:5}))
        .catch(e=>showToast('⚠️ '+e.message));
    showToast(`✅ ${name.trim()} adăugat!`);
}

async function saveSeason(){
    if(!isAdmin()){ showToast('⚠️ Doar adminul poate face asta!'); return; }
    const suggested = 'Ianuarie - Iunie';
    const name = prompt('Numele sezonului care se arhivează:', suggested);
    if(name===null) return;
    const seasonName = name.trim();
    if(!seasonName){ showToast('⚠️ Numele sezonului nu poate fi gol.'); return; }
    showConfirm('💾', `Salvezi sezonul „${seasonName}"?`,
        'Meciurile curente vor fi arhivate sub acest nume, iar victoriile/golurile jucătorilor se resetează pentru un sezon nou. Meciurile NU se șterg din baza de date — le poți revedea oricând din „📂 Sezoane Anterioare". Ratingurile jucătorilor rămân neschimbate.',
        '💾 Salvează Sezon', '#1b5e20', async () => {
        try{
            const { error: upErr } = await sb.from('match_history').update({season: seasonName}).is('season', null);
            if(upErr) throw new Error('Ai rulat migrarea SQL pentru coloana "season"? Detalii: ' + upErr.message);
            db.players.forEach(p=>{p.wins=0;p.games=0;p.matchHistory=[];p.totalGoals=0;p.totalGoalsConceded=0;p.totalPenaltyGoals=0;});
            await Promise.all(db.players.map(p=>dbUpdatePlayer(p)));
            try{ await sb.from('players').update({total_penalty_goals:0}).neq('id',0); }catch(_){ /* coloana nu există încă — vezi nota de migrare */ }
            db.history = [];
            db.nextMatch.confirmedIds=[]; db.nextMatch.absentIds=[];
            await dbSaveNextMatch();
            render();
            showToast(`✅ Sezon „${seasonName}" salvat! Sezon nou început.`);
        }catch(e){ showToast('⚠️ '+e.message); }
    });
}

async function viewSeasons(){
    try{
        const { data, error } = await sb.from('match_history').select('season').not('season','is',null);
        if(error) throw new Error('Ai rulat migrarea SQL pentru coloana "season"? Detalii: ' + error.message);
        const names = [...new Set((data||[]).map(r=>r.season).filter(Boolean))];
        if(!names.length){ showToast('📂 Nu există sezoane arhivate încă.'); return; }
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
        overlay.onclick = (e)=>{ if(e.target===overlay) overlay.remove(); };
        overlay.innerHTML = `<div style="background:#f5e9d4;border-radius:14px;padding:20px;max-width:360px;width:100%;max-height:80vh;overflow:auto;">
            <h3 style="margin:0 0 12px;font-family:'Bebas Neue',sans-serif;letter-spacing:2px;color:#7d6849;">📂 Sezoane Anterioare</h3>
            <div style="display:flex;flex-direction:column;gap:8px;">
                ${names.map(n=>`<div style="display:flex;gap:6px;">
                    <button data-season="${n.replace(/"/g,'&quot;')}" style="flex:1;text-align:left;padding:11px 14px;border-radius:9px;background:#fffaf0;border:1px solid #dcc89a;color:#3a2f1f;font-weight:700;font-size:.9rem;cursor:pointer;">🗓️ ${n}</button>
                    <button data-rename="${n.replace(/"/g,'&quot;')}" title="Redenumește sezonul" style="width:40px;flex-shrink:0;border-radius:9px;background:#fdf3df;border:1px solid #dcc89a;color:#7d6849;cursor:pointer;font-size:.9rem;">✏️</button>
                </div>`).join('')}
            </div>
            <button id="seasonListCloseBtn" style="margin-top:14px;width:100%;padding:10px;border-radius:9px;background:rgba(198,40,40,.1);border:1px solid #c62828;color:#b71c1c;font-weight:700;cursor:pointer;">Închide</button>
        </div>`;
        overlay.querySelectorAll('button[data-season]').forEach(btn=>{
            btn.onclick = ()=>{ overlay.remove(); openSeasonArchive(btn.dataset.season); };
        });
        overlay.querySelectorAll('button[data-rename]').forEach(btn=>{
            btn.onclick = (e)=>{ e.stopPropagation(); renameSeason(btn.dataset.rename, names, overlay); };
        });
        overlay.querySelector('#seasonListCloseBtn').onclick = ()=>overlay.remove();
        document.body.appendChild(overlay);
    }catch(e){ showToast('⚠️ '+e.message); }
}

async function renameSeason(oldName, existingNames, overlay){
    if(!isAdmin()){ showToast('⚠️ Doar adminul poate face asta!'); return; }
    const newName = prompt('Nume nou pentru sezonul „'+oldName+'":', oldName);
    if(newName===null) return;
    const trimmed = newName.trim();
    if(!trimmed){ showToast('⚠️ Numele sezonului nu poate fi gol.'); return; }
    if(trimmed === oldName){ return; }
    if((existingNames||[]).includes(trimmed)){ showToast('⚠️ Există deja un sezon cu acest nume!'); return; }
    try{
        const { error } = await sb.from('match_history').update({season: trimmed}).eq('season', oldName);
        if(error) throw error;
        showToast(`✅ Sezon redenumit: „${oldName}" → „${trimmed}"`);
        if(overlay) overlay.remove();
        viewSeasons();
    }catch(e){ showToast('⚠️ '+e.message); }
}

async function openSeasonArchive(seasonName){
    try{
        const { data: rows, error } = await sb.from('match_history').select('*').eq('season', seasonName).order('created_at', { ascending: false });
        if(error) throw error;
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
        overlay.onclick = (e)=>{ if(e.target===overlay) overlay.remove(); };
        const rowsHtml = (rows||[]).map(h => `<div style="padding:10px 12px;background:#fffaf0;border:1px solid #dcc89a;border-radius:9px;">
                <div style="font-size:.72rem;color:#9a8663;">${h.date||''}</div>
                <div style="font-weight:700;color:#3a2f1f;">${h.score||''} ${h.winner?`— câștigă ${h.winner}`:''}</div>
            </div>`).join('') || '<div style="color:#7d6849;">Niciun meci găsit.</div>';
        overlay.innerHTML = `<div style="background:#f5e9d4;border-radius:14px;padding:20px;max-width:420px;width:100%;max-height:80vh;overflow:auto;">
            <h3 style="margin:0 0 12px;font-family:'Bebas Neue',sans-serif;letter-spacing:2px;color:#7d6849;">🗓️ ${seasonName} <span style="font-size:.7rem;color:#9a8663;font-family:inherit;letter-spacing:0;">(${(rows||[]).length} meciuri)</span></h3>
            <div style="display:flex;flex-direction:column;gap:8px;">${rowsHtml}</div>
            <button id="seasonArchiveCloseBtn" style="margin-top:14px;width:100%;padding:10px;border-radius:9px;background:rgba(198,40,40,.1);border:1px solid #c62828;color:#b71c1c;font-weight:700;cursor:pointer;">Închide</button>
        </div>`;
        overlay.querySelector('#seasonArchiveCloseBtn').onclick = ()=>overlay.remove();
        document.body.appendChild(overlay);
    }catch(e){ showToast('⚠️ '+e.message); }
}

// NOTĂ: resetSeason() ștergea definitiv (sb...delete()) tot
// match_history, fără să arhiveze nimic întâi — goluri, asisturi,
// penalty-uri, tot, distruse ireversibil (inclusiv orice cascadă spre
// match_goals, dacă schema Supabase are foreign key cu ON DELETE CASCADE
// spre match_history). saveSeason() e funcția CORECTĂ — arhivează
// (UPDATE season=nume, nu DELETE), exact ce trebuie la încheierea reală a
// unui sezon. În loc să întreținem două implementări care pot diverge,
// resetSeason() acum doar redirecționează spre saveSeason(), ca orice
// buton care-l cheamă (inclusiv cel din panoul de Setări intern) să
// folosească mereu calea sigură.
async function resetSeason(){
    await saveSeason();
}

async function resetAllGoals(){
    showConfirm('⚽','Resetezi toate golurile?',
        'Se șterg total_goals, total_goals_conceded din profilul tuturor jucătorilor și toate înregistrările din match_goals. Istoricul meciurilor rămâne.',
        '⚽ Resetează Goluri','#c62828',
        async()=>{
            try{
                // Reset player goal counters
                await sb.from('players').update({total_goals:0, total_goals_conceded:0}).neq('id',0);
                try{ await sb.from('players').update({total_penalty_goals:0}).neq('id',0); }catch(_){}
                // Delete all match_goals entries
                await sb.from('match_goals').delete().neq('id','00000000-0000-0000-0000-000000000000');
                // Also clear live_goals if any
                try{ await sb.from('live_goals').delete().neq('id','00000000-0000-0000-0000-000000000000'); }catch(_){}
                // Update local state
                db.players.forEach(p=>{ p.totalGoals=0; p.totalGoalsConceded=0; p.totalPenaltyGoals=0; });
                render();
                showToast('✅ Goluri resetate pentru toți jucătorii!');
            }catch(e){ showToast('⚠️ '+e.message); }
        }
    );
}

async function nukeAll(){
    showConfirm('💥','Șterge Tot?','TOATE datele din Supabase vor fi șterse definitiv.','Șterge Tot','#7b1010',async()=>{
        try{
            await sb.from('ratings').delete().neq('id','00000000-0000-0000-0000-000000000000');
            await sb.from('players').delete().neq('id',0);
            await sb.from('match_history').delete().neq('id','00000000-0000-0000-0000-000000000000');
            await sb.from('next_match').upsert([1,2].map(i=>({id:i,match_date:null,match_time:null,location:null,confirmed_ids:[],absent_ids:[]})));
            localStorage.removeItem('fb_club_v6');
            location.reload();
        }catch(e){showToast('⚠️ '+e.message);}
    });
}

function copyTeams(){
    document.getElementById('balancePopup').classList.remove('show');
    if(arenaFixedGKOn()){
        if(!arenaFixedGKValidate())return;
        const c=arenaFixedGKConfig(),lines=['⚽ 3 echipe · 2 portari ficși'];
        for(const [i,k] of ['orange','green'].entries())lines.push('🧤 Poarta '+(i+1)+': '+db.players.find(p=>String(p.id)===c[k])?.name);
        for(const k of ['orange','green','bench'])lines.push('',teamNames[k]||k,...db.players.filter(p=>p.status===k&&!arenaIsFixedGK(p.id)).map(p=>'• '+p.name));
        navigator.clipboard?.writeText(lines.join('\n')).then(()=>showToast('Echipe și portari copiați.')).catch(()=>showToast('Eroare clipboard.'));return;
    }

    const oP = db.players.filter(p=>p.status==='orange');
    const gP = db.players.filter(p=>p.status==='green');

    if (!oP.length && !gP.length) { showToast('⚠️ Nu există jucători în echipe!'); return; }

    // Sort each team by rating descending
    const sortBySmart   = (a,b) => getSmartRating(b)   - getSmartRating(a);
    const sortByGeneral = (a,b) => getGeneralAvg(b)     - getGeneralAvg(a);

    // Win chance calculation
    const oSmartAvg = oP.length ? oP.reduce((s,p)=>s+getSmartRating(p),0)/oP.length : 0;
    const gSmartAvg = gP.length ? gP.reduce((s,p)=>s+getSmartRating(p),0)/gP.length : 0;
    const oGenAvg   = oP.length ? oP.reduce((s,p)=>s+getGeneralAvg(p),0)/oP.length   : 0;
    const gGenAvg   = gP.length ? gP.reduce((s,p)=>s+getGeneralAvg(p),0)/gP.length   : 0;

    const totalSmart = oSmartAvg + gSmartAvg || 1;
    const totalGen   = oGenAvg   + gGenAvg   || 1;
    const oChanceSmart   = Math.round(oSmartAvg/totalSmart*100);
    const gChanceSmart   = 100 - oChanceSmart;
    const oChanceGeneral = Math.round(oGenAvg/totalGen*100);
    const gChanceGeneral = 100 - oChanceGeneral;

    // Format player line with rating
    const fmtSmart   = (p,i) => `  ${i+1}. ${p.name} (★${getSmartRating(p)})`;
    const fmtGeneral = (p,i) => `  ${i+1}. ${p.name} (⭐${getGeneralAvg(p).toFixed(1)})`;

    const oSmart = [...oP].sort(sortBySmart);
    const gSmart = [...gP].sort(sortBySmart);
    const oGen   = [...oP].sort(sortByGeneral);
    const gGen   = [...gP].sort(sortByGeneral);

    const today = new Date().toLocaleDateString('ro-RO', {day:'numeric',month:'long',year:'numeric'});

    const text = [
        `⚽ ECHIPE ${today}`,
        '',
        `━━━ V1 — OVR ━━━`,
        `${teamNames.orange} (★${oSmartAvg.toFixed(1)}) — ${oChanceSmart}% șanse câștig`,
        oSmart.map(fmtSmart).join('\n'),
        '',
        `${teamNames.green} (★${gSmartAvg.toFixed(1)}) — ${gChanceSmart}% șanse câștig`,
        gSmart.map(fmtSmart).join('\n'),
        '',
        `━━━ V2 — Rating General ━━━`,
        `${teamNames.orange} (⭐${oGenAvg.toFixed(1)}) — ${oChanceGeneral}% șanse câștig`,
        oGen.map(fmtGeneral).join('\n'),
        '',
        `${teamNames.green} (⭐${gGenAvg.toFixed(1)}) — ${gChanceGeneral}% șanse câștig`,
        gGen.map(fmtGeneral).join('\n'),
        '',
        `📱 Arena Friends FC`
    ].join('\n');

    navigator.clipboard?.writeText(text)
        .then(()=>showToast('📋 Echipe copiate cu rating și șanse!'))
        .catch(()=>showToast('❌ Eroare clipboard'));
}

// Native desktop drag-and-drop; touch devices retain the move sheet.
let arenaDraggedPlayer=null, arenaDragNeedsRefresh=false;
function arenaCanDrag(){return isAdmin()&&!window._isLive&&(window.matchMedia('(any-pointer: fine)').matches||window.matchMedia('(pointer: fine)').matches||window.innerWidth>=1000);}
function arenaDragClear(){arenaDraggedPlayer=null;document.querySelectorAll('.v81-dragging,.v81-drop-target').forEach(el=>el.classList.remove('v81-dragging','v81-drop-target'));}
function arenaDragFlush(){if(arenaDragNeedsRefresh&&!arenaMoveBusy&&!arenaDraggedPlayer){arenaDragNeedsRefresh=false;arenaSyncRefresh();}}
function arenaDragEnd(){arenaDragClear();arenaDragFlush();}
function arenaDragStart(e,id){
    if(!arenaCanDrag()||arenaMoveBusy||arenaAttendanceBusy||arenaIsFixedGK(id)||!arenaSyncReady()){e.preventDefault();return;}
    arenaDragClear();arenaDraggedPlayer=String(id);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(id));e.currentTarget.classList.add('v81-dragging');
}
function adminAllowDrop(e){
    if(!arenaCanDrag()||arenaDraggedPlayer===null||arenaMoveBusy||arenaAttendanceBusy)return;
    const col=e.currentTarget, key=col.id.replace('col-','');if(!arenaTeamKeys().includes(key))return;
    e.preventDefault();e.dataTransfer.dropEffect='move';document.querySelectorAll('.v81-drop-target').forEach(el=>{if(el!==col)el.classList.remove('v81-drop-target');});col.classList.add('v81-drop-target');
}
function adminDragLeave(e){if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.classList.remove('v81-drop-target');}
async function adminDrop(e){
    e.preventDefault();const id=e.dataTransfer.getData('text/plain')||e.dataTransfer.getData('text');const source=arenaDraggedPlayer;const key=e.currentTarget.id.replace('col-','');arenaDragClear();
    if(!arenaCanDrag()||source===null||String(id)!==source){arenaDragFlush();return;}
    try{await arenaMoveById(id,key);}finally{arenaDragFlush();}
}

// ── Editable team names ───────────────────────────────────────────
function renderTeamTitles(){
    const tO=document.getElementById('titleOrange');
    const tG=document.getElementById('titleGreen');
    const tB=document.getElementById('titleBench');
    if(tO) tO.textContent=teamNames.orange;
    if(tG) tG.textContent=teamNames.green;
    if(tB) tB.textContent=threeTeamMode ? teamNames.bench : 'Bancă'; // always update
    document.querySelectorAll('.me-team-header').forEach((el,i)=>{
        if(i===0){ el.textContent=teamNames.orange; el.style.color=teamColors.orange; }
        if(i===1){ el.textContent=teamNames.green;  el.style.color=teamColors.green;  }
    });
    const swapLblO = document.getElementById('swapLblOrange');
    const swapLblG = document.getElementById('swapLblGreen');
    if (swapLblO) swapLblO.textContent = teamNames.orange + ' ↔ ' + (teamNames.bench||'Bancă');
    if (swapLblG) swapLblG.textContent = teamNames.green  + ' ↔ ' + (teamNames.bench||'Bancă');
    applyTeamColors();
    updateAllTeamLabels();
}

function updateAllTeamLabels() {
    const o = teamNames.orange, g = teamNames.green;
    const oH = teamColors.orange, gH = teamColors.green;

    // Score display labels (goal tracking area)
    const sLblO = document.querySelector('#goalScoreO')?.previousElementSibling;
    const sLblG = document.querySelector('#goalScoreG')?.previousElementSibling;
    if (sLblO) { sLblO.textContent = o; sLblO.style.color = oH; }
    if (sLblG) { sLblG.textContent = g; sLblG.style.color = gH; }
    const gSO = document.getElementById('goalScoreO');
    const gSG = document.getElementById('goalScoreG');
    if (gSO) gSO.style.color = oH;
    if (gSG) gSG.style.color = gH;

    // Captain labels
    document.querySelectorAll('[data-team-label-o]').forEach(el => { el.textContent = 'Căpitan ' + o; el.style.color = oH; });
    document.querySelectorAll('[data-team-label-g]').forEach(el => { el.textContent = 'Căpitan ' + g; el.style.color = gH; });

    // Match editor win buttons
    const meWinO = document.getElementById('meWinO');
    const meWinG = document.getElementById('meWinG');
    if (meWinO) meWinO.textContent = o;
    if (meWinG) meWinG.textContent = g;

    // Match editor score labels
    const meScoreLbls = document.querySelectorAll('.me-score-lbl');
    if (meScoreLbls[0]) { meScoreLbls[0].textContent = o; meScoreLbls[0].style.color = oH; }
    if (meScoreLbls[1]) { meScoreLbls[1].textContent = g; meScoreLbls[1].style.color = gH; }

    // Live score / match title bars
    const mOT = document.getElementById('matchOrangeTitle');
    const mGT = document.getElementById('matchGreenTitle');
    if (mOT) { mOT.textContent = o; mOT.style.color = oH; }
    if (mGT) { mGT.textContent = g; mGT.style.color = gH; }
    const mOT2 = document.getElementById('matchOrangeTitle2');
    const mGT2 = document.getElementById('matchGreenTitle2');
    if (mOT2) mOT2.textContent = o;
    if (mGT2) mGT2.textContent = g;

    // Export/snapshot team headers in modals
    document.querySelectorAll('.snap-team-o').forEach(el => { el.textContent = o; el.style.color = oH; });
    document.querySelectorAll('.snap-team-g').forEach(el => { el.textContent = g; el.style.color = gH; });
}

function startEditTeamName(side){
    // Numele echipelor sunt FIXE — PORTOCALIU/VERDE/NEGRU — nu se editează
    showToast('ℹ️ Numele echipelor sunt standardizate: ' + teamNames[side]);
}

// ── Export teams as copyable text ─────────────────────────────────
function exportTeamsText(){
    document.getElementById('balancePopup').classList.remove('show');
    const orange = db.players.filter(p=>p.status==='orange');
    const green  = db.players.filter(p=>p.status==='green');
    if(!orange.length && !green.length){ showToast('⚠️ Nicio echipă formată!'); return; }

    const fmtEmoji = (players) => players
        .sort((a,b)=>getSmartRating(b)-getSmartRating(a))
        .map(p=>{
            const role = getPlayerPrimaryPos(p)?POSITIONS[getPlayerPrimaryPos(p)].emoji+' ':' ';
            return '  '+role+p.name;
        }).join('\n');

    const fmtRaw = (players) => players
        .sort((a,b)=>getSmartRating(b)-getSmartRating(a))
        .map(p => '  '+p.name)
        .join('\n');

    const bench3 = threeTeamMode ? db.players.filter(p=>p.status==='bench') : [];
    const team4  = teamFormat===4 ? db.players.filter(p=>p.status==='white') : [];

    const textEmoji =
        '🟠 '+teamNames.orange+' ('+orange.length+')'+'\n'+
        fmtEmoji(orange)+
        '\n\nvs\n\n'+
        '🟢 '+teamNames.green+' ('+green.length+')'+'\n'+
        fmtEmoji(green)+
        (bench3.length ? '\n\n⏳ '+(teamNames.bench||'Echipa 3')+' ('+bench3.length+')\n'+fmtEmoji(bench3) : '')+
        (team4.length ? '\n\n⚪ '+(teamNames.white||'Echipa 4')+' ('+team4.length+')\n'+fmtEmoji(team4) : '');

    const textRaw =
        teamNames.orange.toUpperCase()+' ('+orange.length+')'+'\n'+
        fmtRaw(orange)+
        '\n\nvs\n\n'+
        teamNames.green.toUpperCase()+' ('+green.length+')'+'\n'+
        fmtRaw(green)+
        (bench3.length ? '\n\nvs\n\n'+(teamNames.bench||'ECHIPA 3').toUpperCase()+' ('+bench3.length+')\n'+fmtRaw(bench3) : '')+
        (team4.length ? '\n\nvs\n\n'+(teamNames.white||'ECHIPA 4').toUpperCase()+' ('+team4.length+')\n'+fmtRaw(team4) : '');

    window._exportRaw = textRaw;
    const overlay=document.createElement('div');
    overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:300;display:flex;align-items:flex-end;justify-content:center;';
    overlay.innerHTML=`<div style="background:#fff8ed;width:100%;max-width:480px;border-radius:16px 16px 0 0;border:1px solid #d3bd8c;border-bottom:none;padding:18px;">
        <div style="font-family:'Bebas Neue',sans-serif;font-size:1.1rem;letter-spacing:2px;margin-bottom:12px;">📋 Exportă Echipe</div>
        <pre id="exportPreview" style="background:#f5e9d4;border:1px solid var(--border);border-radius:8px;padding:12px;font-family:'Rajdhani',sans-serif;font-size:.85rem;line-height:1.6;white-space:pre-wrap;word-break:break-word;margin-bottom:12px;">${textEmoji}</pre>
        <div style="display:flex;gap:6px;">
            <button onclick="this.closest('div[style*=fixed]').remove()" style="padding:10px 12px;border-radius:9px;background:#fdf3df;border:1px solid #d3bd8c;color:#7d6849;cursor:pointer;font-size:.78rem;">✕</button>
            <button id="exportBtnEmoji" onclick="navigator.clipboard.writeText(document.getElementById('exportPreview').textContent).then(()=>{this.textContent='✅ Copiat!';setTimeout(()=>this.textContent='📋 Cu Emoji',1500);})" style="flex:1;padding:10px;border-radius:9px;font-family:'Bebas Neue',sans-serif;font-size:.9rem;letter-spacing:1.5px;cursor:pointer;background:linear-gradient(135deg,#dff3df,var(--green));border:1px solid var(--green);color:#3a2f1f;">📋 Cu Emoji</button>
            <button onclick="navigator.clipboard.writeText(window._exportRaw||'').then(()=>{this.textContent='✅ Copiat!';setTimeout(()=>this.textContent='📄 RAW',1500);})" style="flex:1;padding:10px;border-radius:9px;font-family:'Bebas Neue',sans-serif;font-size:.9rem;letter-spacing:1.5px;cursor:pointer;background:linear-gradient(135deg,#dde9ff,var(--accent));border:1px solid var(--accent);color:#3a2f1f;">📄 RAW</button>
        </div>
    </div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click',e=>{if(e.target===overlay)overlay.remove();});
}

function exportTeamsTable() {
    document.getElementById('balancePopup').classList.remove('show');
    const orange = db.players.filter(p => p.status === 'orange').sort((a,b) => getSmartRating(b)-getSmartRating(a));
    const green  = db.players.filter(p => p.status === 'green').sort((a,b)  => getSmartRating(b)-getSmartRating(a));
    const bench3 = threeTeamMode ? db.players.filter(p => p.status === 'bench').sort((a,b) => getSmartRating(b)-getSmartRating(a)) : [];
    if (!orange.length && !green.length) { showToast('⚠️ Nicio echipă formată!'); return; }

    const fmtPlayer = (p) => {
        const role = getPlayerPrimaryPos(p) ? POSITIONS[getPlayerPrimaryPos(p)].emoji : '·';
        const rating = getSmartRating(p);
        return `<tr>
            <td style="padding:5px 8px;font-weight:700;">${role} ${p.name}</td>
            <td style="padding:5px 8px;text-align:right;font-family:'Bebas Neue',sans-serif;font-size:.95rem;color:#7d6849;">${rating}★</td>
        </tr>`;
    };

    const colStyle = (hex) => `background:${hex}22;border-radius:10px;overflow:hidden;border:1px solid ${hex}44;`;
    const hdStyle  = (hex) => `background:${hex};color:${getContrastColorIdx(hex)};padding:8px 12px;font-family:'Bebas Neue',sans-serif;font-size:1rem;letter-spacing:2px;`;
    const avgO = orange.reduce((s,p)=>s+getSmartRating(p),0)/Math.max(orange.length,1);
    const avgG = green.reduce((s,p)=>s+getSmartRating(p),0)/Math.max(green.length,1);
    const avgB = bench3.length ? bench3.reduce((s,p)=>s+getSmartRating(p),0)/bench3.length : 0;

    const cols = threeTeamMode
        ? [`<td style="width:33%;vertical-align:top;padding:6px;">
               <div style="${colStyle(teamColors.orange)}">
                   <div style="${hdStyle(teamColors.orange)}">${teamNames.orange} (${orange.length})</div>
                   <table style="width:100%;border-collapse:collapse;">${orange.map(fmtPlayer).join('')}</table>
                   <div style="padding:4px 8px 6px;font-size:.62rem;color:#6b5840;text-align:right;">Avg ★${avgO.toFixed(2)}</div>
               </div></td>`,
           `<td style="width:33%;vertical-align:top;padding:6px;">
               <div style="${colStyle(teamColors.green)}">
                   <div style="${hdStyle(teamColors.green)}">${teamNames.green} (${green.length})</div>
                   <table style="width:100%;border-collapse:collapse;">${green.map(fmtPlayer).join('')}</table>
                   <div style="padding:4px 8px 6px;font-size:.62rem;color:#6b5840;text-align:right;">Avg ★${avgG.toFixed(2)}</div>
               </div></td>`,
           `<td style="width:33%;vertical-align:top;padding:6px;">
               <div style="${colStyle(teamColors.bench||'#111111')}">
                   <div style="${hdStyle(teamColors.bench||'#111111')}">${teamNames.bench||'Echipa 3'} (${bench3.length})</div>
                   <table style="width:100%;border-collapse:collapse;">${bench3.map(fmtPlayer).join('')}</table>
                   <div style="padding:4px 8px 6px;font-size:.62rem;color:#6b5840;text-align:right;">Avg ★${avgB.toFixed(2)}</div>
               </div></td>`].join('')
        : [`<td style="width:50%;vertical-align:top;padding:6px;">
               <div style="${colStyle(teamColors.orange)}">
                   <div style="${hdStyle(teamColors.orange)}">${teamNames.orange} (${orange.length})</div>
                   <table style="width:100%;border-collapse:collapse;">${orange.map(fmtPlayer).join('')}</table>
                   <div style="padding:4px 8px 6px;font-size:.62rem;color:#6b5840;text-align:right;">Avg ★${avgO.toFixed(2)}</div>
               </div></td>`,
           `<td style="width:50%;vertical-align:top;padding:6px;">
               <div style="${colStyle(teamColors.green)}">
                   <div style="${hdStyle(teamColors.green)}">${teamNames.green} (${green.length})</div>
                   <table style="width:100%;border-collapse:collapse;">${green.map(fmtPlayer).join('')}</table>
                   <div style="padding:4px 8px 6px;font-size:.62rem;color:#6b5840;text-align:right;">Avg ★${avgG.toFixed(2)}</div>
               </div></td>`].join('');

    const tableHtml = `<table style="width:100%;border-collapse:collapse;font-family:'Rajdhani',sans-serif;font-size:.82rem;color:#4a3c28;"><tr>${cols}</tr></table>`;

    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.88);z-index:300;display:flex;align-items:center;justify-content:center;padding:12px;';
    overlay.innerHTML = `
        <div style="background:#fffaf0;width:100%;max-width:640px;border-radius:14px;border:1px solid #e3d3ac;overflow:hidden;max-height:90vh;display:flex;flex-direction:column;">
            <div style="padding:12px 16px;border-bottom:1px solid #e3d3ac;display:flex;align-items:center;justify-content:space-between;">
                <span style="font-family:'Bebas Neue',sans-serif;font-size:1rem;letter-spacing:2px;color:#3a2f1f;">📊 Tabelă Echipe</span>
                <button onclick="this.closest('div[style*=fixed]').remove()" style="background:none;border:1px solid #dcc89a;color:#7d6849;padding:4px 10px;border-radius:6px;cursor:pointer;">✕</button>
            </div>
            <div style="overflow-y:auto;padding:4px;">${tableHtml}</div>
        </div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
}

// ══════════════════════════════════════════════════════════════════
// MODAL "ȘANSĂ DE CÂȘTIG" — dinamic, suportă 2, 3 sau 4 echipe.
// Sursa echipelor: orange/green mereu; bench (redenumit Negru) dacă
// threeTeamMode; white (Alb) dacă teamFormat===4. O echipă e inclusă
// DOAR dacă are cel puțin 1 jucător.
// ══════════════════════════════════════════════════════════════════
function computeWinChanceData(){
    const slots = [
        { key:'orange', name: teamNames.orange, color: teamColors.orange },
        { key:'green',  name: teamNames.green,  color: teamColors.green  },
    ];
    if (threeTeamMode) slots.push({ key:'bench', name: teamNames.bench || 'Negru', color: teamColors.bench || '#111111' });
    if (teamFormat===4) slots.push({ key:'white', name: teamNames.white || 'Alb',  color: teamColors.white || '#e0e0e0' });

    const teams = slots.map(slot => {
        const players = db.players.filter(p => p.status === slot.key);
        const n = players.length;
        const ovrAvg = n ? players.reduce((s,p)=>s+eaGetPlayerCard(p).effectiveOVR,0)/n : 0;
        // Medie atribute pe echipă, cu portarii MAPAȚI corect (nu ignorați):
        // outfield → Atac=(PAC+SHO)/2, Mijloc/Pasă=(PAS+DRI)/2, Apărare=DEF, Fizic=PHY.
        // portar    → Atac=0 (nu marchează goluri), Mijloc/Pasă=KIC (degajări/distribuție),
        //             Apărare=(DIV+HAN+REF+POS)/4 (blocaje+poziționare), Fizic=SPD.
        const sums = { Atac:0, Mijloc:0, Apărare:0, Fizic:0 };
        players.forEach(p=>{
            const card = eaGetPlayerCard(p);
            const a = card.attrs;
            if (card.isGk){
                sums.Atac    += 0;
                sums.Mijloc  += (a.KIC||0);
                sums.Apărare += ((a.DIV||0)+(a.HAN||0)+(a.REF||0)+(a.POS||0))/4;
                sums.Fizic   += (a.SPD||0);
            } else {
                sums.Atac    += ((a.PAC||0)+(a.SHO||0))/2;
                sums.Mijloc  += ((a.PAS||0)+(a.DRI||0))/2;
                sums.Apărare += (a.DEF||0);
                sums.Fizic   += (a.PHY||0);
            }
        });
        const attrs = n
            ? { Atac:sums.Atac/n, Mijloc:sums.Mijloc/n, Apărare:sums.Apărare/n, Fizic:sums.Fizic/n }
            : { Atac:0, Mijloc:0, Apărare:0, Fizic:0 };
        return { ...slot, players, n, ovrAvg, attrs };
    }).filter(t => t.n > 0);

    if (teams.length < 2) return null;

    // Șanse de câștig — proporțional cu media OVR a echipei (ca la banner-ul vechi).
    const shares=ArenaBalance.shares(teams.map(t=>({ovr:t.ovrAvg,n:t.n})));teams.forEach((t,i)=>t.pct=shares[i]);

    // Match Balance Score — deviația standard a procentelor față de idealul 100/N.
    // Cu cât e mai aproape de 0, cu atât meciul e mai echilibrat.
    const idealPct = 100/teams.length;
    const variance = teams.reduce((s,t)=>s+Math.pow(t.pct-idealPct,2),0)/teams.length;
    const stdDev = Math.sqrt(variance);
    const snap=arenaBalanceSnapshot(),q=ArenaBalance.evaluate(arenaBalanceCurrent(snap),snap.pairs,arenaBalanceOptions());
    const balanceLabel=arenaBalanceLabel(q),balanceColor=q.score>=85?'#2e7d32':q.score>=70?'#8a6800':'#c62828';
    return { teams, stdDev, balanceLabel, balanceColor };
}

function openWinChanceModal(){
    const data = computeWinChanceData();
    if (!data){ showToast('⚠️ Ai nevoie de minim 2 echipe cu jucători!'); return; }
    const { teams, stdDev, balanceLabel, balanceColor } = data;

    const attrKeys = ['Atac','Mijloc','Apărare','Fizic'];
    const maxAttr = 99;

    const attrsHtml = `
        <div class="wm-attr-title">📊 Comparație Atribute Medii</div>
        <div style="font-size:.6rem;color:#9c7a4a;text-align:center;margin:-4px 0 8px;">Portarii (GK) sunt incluși: Apărare = DIV+HAN+REF+POS, Mijloc = KIC, Fizic = SPD</div>
        ${attrKeys.map(key=>`
            <div class="wm-attr-row">
                <span class="wm-attr-label">${key}</span>
                <div class="wm-attr-bars">
                    ${teams.map(t=>`<div class="wm-attr-seg" style="width:${Math.max(4,(t.attrs[key]/maxAttr)*100/teams.length)}%;background:${t.color};" title="${t.name}: ${t.attrs[key].toFixed(0)}"></div>`).join('')}
                </div>
            </div>
            <div style="display:flex;gap:6px;margin:-3px 0 6px 82px;flex-wrap:wrap;">
                ${teams.map(t=>`<span style="font-size:.6rem;color:${t.color};font-weight:700;">${t.name}: ${t.attrs[key].toFixed(0)}</span>`).join('')}
            </div>
        `).join('')}
    `;

    let bodyHtml;
    if (teams.length === 2){
        const [a,b] = teams;
        bodyHtml = `
            <div class="wm-versus">
                <div class="wm-versus-side">
                    <div class="wm-versus-pct" style="color:${a.color};">${a.pct}%</div>
                    <div class="wm-versus-name" style="color:${a.color};">${a.name}</div>
                    <div style="font-size:.62rem;color:#9c7a4a;">★ ${a.ovrAvg.toFixed(1)} · ${a.n} juc.</div>
                </div>
                <div class="wm-versus-vs">VS</div>
                <div class="wm-versus-side">
                    <div class="wm-versus-pct" style="color:${b.color};">${b.pct}%</div>
                    <div class="wm-versus-name" style="color:${b.color};">${b.name}</div>
                    <div style="font-size:.62rem;color:#9c7a4a;">★ ${b.ovrAvg.toFixed(1)} · ${b.n} juc.</div>
                </div>
            </div>
            <div class="wm-dual-bar">
                <div class="wm-dual-fill" style="width:${a.pct}%;background:${a.color};"></div>
                <div class="wm-dual-fill" style="width:${b.pct}%;background:${b.color};"></div>
            </div>`;
    } else {
        bodyHtml = `
            <div class="wm-grid ${teams.length===3?'wm-grid-3':''}">
                ${teams.map(t=>`
                    <div class="wm-team-card" style="background:${t.color};">
                        <div class="wm-team-name">${t.name}</div>
                        <div class="wm-team-pct">${t.pct}%</div>
                        <div class="wm-team-bar-wrap"><div class="wm-team-bar-fill" style="width:${t.pct}%;"></div></div>
                        <div class="wm-team-avg">★ ${t.ovrAvg.toFixed(1)} · ${t.n} juc.</div>
                    </div>
                `).join('')}
            </div>`;
    }

    const overlay = document.createElement('div');
    overlay.className = 'win-modal-overlay';
    overlay.innerHTML = `
        <div class="win-modal" style="position:relative;">
            <button class="win-modal-close" onclick="this.closest('.win-modal-overlay').remove()">✕</button>
            <div class="win-modal-title">🎲 Forță estimată</div>
            <div class="win-modal-sub">${teams.length} echipe · indicator orientativ din OVR neutru și număr de jucători, nu probabilitate de victorie</div>
            ${bodyHtml}
            <div class="wm-balance-row">
                <span class="wm-balance-label">Echilibru Meci</span>
                <span class="wm-balance-badge" style="background:${balanceColor};">${balanceLabel}</span>
                
            </div>
            ${attrsHtml}
        </div>`;
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    document.body.appendChild(overlay);
}
function openSettings(){
    buildPlayerEditList();
    if (isAdmin()) buildAccountsList();
    // Populate push player select
    const sel=document.getElementById('pushPlayerSelect');
    sel.innerHTML='<option value="">— Selectează —</option>';
    db.players.forEach(p=>{const o=document.createElement('option');o.value=p.name;o.textContent=p.name;if(p.name===pushPlayerName)o.selected=true;sel.appendChild(o);});
    document.getElementById('pushPlayerVal').textContent=pushPlayerName||'—';
    document.getElementById('pushStatusVal').textContent=Notification.permission==='granted'?'Activ':'Inactiv';
    document.getElementById('pushStatusVal').className='push-status-val '+(Notification.permission==='granted'?'active':'inactive');
    document.getElementById('settingsOverlay').style.display='flex';
}
function closeSettings(){document.getElementById('settingsOverlay').style.display='none';}
function switchSettingsTab(tab){
    const tabNames=['players','accounts','notifications','export','algorithm','season'];
    document.querySelectorAll('.settings-tab').forEach((t,i)=>t.classList.toggle('active',tabNames[i]===tab));
    document.querySelectorAll('.settings-panel').forEach(p=>p.classList.remove('active'));
    document.getElementById('panel-'+tab)?.classList.add('active');
    if(tab==='accounts') buildAccountsList();
    if(tab==='algorithm') buildAlgorithmPanel();
    if(tab==='tags') buildTagsPanel();
}
function buildPlayerEditList(){
 const root=document.getElementById('playerEditList');root.replaceChildren();
 const search=document.createElement('input');search.type='search';search.placeholder='Caută jucător…';search.className='ape-input';root.append(search);const list=document.createElement('div');root.append(list);
 const draw=()=>{list.replaceChildren();[...db.players].sort((a,b)=>a.name.localeCompare(b.name,'ro')).filter(p=>p.name.toLowerCase().includes(search.value.toLowerCase())).forEach(p=>{
 const row=document.createElement('div');row.className='ape-list-row';const info=document.createElement('div');info.className='ape-list-info';const name=document.createElement('strong');name.textContent=p.name;const meta=document.createElement('small');meta.textContent=(getPlayerPrimaryPos(p)||'Poziție nesetată')+' · ID '+p.id;info.append(name,meta);const ovr=document.createElement('span');ovr.className='ape-list-rating';ovr.textContent=getSmartRating(p);const edit=document.createElement('button');edit.textContent='Editează';edit.onclick=()=>{closeSettings();openModal(p.id);};const del=document.createElement('button');del.textContent='Șterge';del.onclick=()=>deletePlayer(p.id);if(isAdmin())row.append(info,ovr,edit,del);else row.append(info,ovr,edit);list.append(row);});};search.oninput=draw;draw();
}
// Notă: exista un bug preexistent aici — două funcții numite identic
// saveAdminRating/clearAdminRating (asta + cea din modalul jucătorului
// mai jos), a doua rescriind-o pe prima, deci inputul din lista asta
// nu funcționa deloc. Redenumite ca să meargă independent.
async function saveAdminRatingList(id){
    const p=db.players.find(x=>x.id==id);if(!p)return;
    const val=parseInt(document.getElementById(`ar-${id}`)?.value);
    const rating=(isNaN(val)||val<1||val>99)?null:Math.round(val);
    p.adminRating=rating;
    try{
        await sb.from('players').update({admin_rating:rating}).eq('id',id);
        render();buildPlayerEditList();
        showToast(rating!=null?`👑 OVR forțat: ${p.name} → ${rating}`:`↺ Override eliminat: ${p.name}`);
    }catch(e){showToast('⚠️ '+e.message);}
}

async function clearAdminRatingList(id){
    document.getElementById(`ar-${id}`).value='';
    await saveAdminRatingList(id);
}

async function saveArchetype(id){
    const p=db.players.find(x=>x.id==id);if(!p)return;
    const newStr=document.getElementById(`str-${id}`)?.value||null;
    const newWk=document.getElementById(`wk-${id}`)?.value||null;
    p.mainStatus    = newStr||null;
    p.negativeStatus= newWk||null;
    try{
        await sb.from('players').update({main_status:newStr||null,negative_status:newWk||null}).eq('id',id);
        render();
        showToast(`✅ Profil actualizat: ${p.name}`);
    }catch(e){showToast('⚠️ '+e.message);}
}
const renamingPlayerIds=new Set();
async function savePlayerName(id){
    if(!isAdmin()){showToast('⚠️ Doar administratorul poate redenumi jucătorii.');return;}
    const input=document.getElementById(`editname-${id}`);
    const p=db.players.find(x=>String(x.id)===String(id));
    if(!input||!p||renamingPlayerIds.has(String(id))) return;
    const newName=input.value.trim(),oldName=p.name;
    if(!newName){showToast('⚠️ Numele nu poate fi gol!');return;}
    if(oldName===newName)return;
    renamingPlayerIds.add(String(id));input.disabled=true;
    try{
        // Preflight: dacă migrarea lipsește, nu atingem numele.
        const schema=await sb.from('players').select('id,name_aliases').eq('id',id).single();
        if(schema.error)throw new Error('Rulează mai întâi identitate_jucatori.sql în Supabase: '+schema.error.message);
        const {data,error}=await sb.from('players').update({name:newName}).eq('id',id).select('id,name,name_aliases').single();
        if(error)throw error;
        p.name=data.name;p.nameAliases=data.name_aliases||[];
        if(pushPlayerName===oldName || String(localStorage.getItem('pushPlayerId'))===String(id)){
            pushPlayerName=data.name;localStorage.setItem('pushPlayerName',data.name);localStorage.setItem('pushPlayerId',String(id));
        }
        // Reîncarcă istoricul, golurile, ratingurile și scenariile după COMMIT.
        await loadAll();renderLobby();buildPlayerEditList();
        showToast(`✅ Redenumit: ${oldName} → ${data.name} · ID păstrat`);
    }catch(e){if(input.isConnected)input.value=oldName;showToast('⚠️ '+e.message);}
    finally{renamingPlayerIds.delete(String(id));if(input.isConnected)input.disabled=false;}
}

async function deletePlayer(id){
    const p=db.players.find(x=>x.id==id);
    showConfirm('🗑️',`Șterge ${p.name}?`,'Toate datele jucătorului vor fi șterse.','Șterge','#c62828',async()=>{
        db.players=db.players.filter(x=>x.id!=id);
        [1,2].forEach(s=>{ const m=db.matches[s]; m.confirmedIds=m.confirmedIds.filter(i=>i!=id); m.absentIds=(m.absentIds||[]).filter(i=>i!=id); });
        render();buildPlayerEditList();
        try{
            await sb.from('players').delete().eq('id',id);
            showToast(`🗑️ ${p.name} șters.`);
        }catch(e){showToast('⚠️ '+e.message);}
    });
}
function addNewPlayerFromSettings(){
    const name=prompt('Numele jucătorului nou:');if(!name||!name.trim())return;
    const newP={id:Date.now(),name:name.trim(),status:'active',wins:0,games:0,matchHistory:[],ratings:[{_dbId:null,rater:'Initial',date:today,general:5,viteza:5,tehnica:5,strategie:5,aparare:5}]};
    db.players.push(newP);render();buildPlayerEditList();
    dbUpdatePlayer(newP,true)
        .then(()=>sb.from('ratings').insert({player_id:newP.id,rater:'Initial',date:today,general:5,viteza:5,tehnica:5,strategie:5,aparare:5}))
        .catch(e=>showToast('⚠️ '+e.message));
    showToast(`✅ ${name.trim()} adăugat!`);
}

function saveSiteTitle(){
    const val = document.getElementById('siteTitleInput').value.trim();
    if (!val) { showToast('⚠️ Titlul nu poate fi gol!'); return; }
    siteTitle = val;
    localStorage.setItem('site_title', val);
    applyRoleUI();
    showToast('✅ Titlu salvat: ' + val);
}

// ── Admin Tag Toggle (from modal) ────────────────────────────────
async function adminToggleTag(playerId, tagId){
    const p = db.players.find(x=>x.id==playerId); if(!p) return;
    const tid = String(tagId);
    const adminTags = [...(p.adminTags||[]).map(String)];
    const idx = adminTags.indexOf(tid);
    if(idx>=0) adminTags.splice(idx,1);
    else adminTags.push(tid);
    p.adminTags = adminTags;
    try{
        await sb.from('players').update({admin_tags:adminTags.join(',')}).eq('id',playerId);
        render();
        // Refresh modal stats in-place
        buildModalStats(p);
        const t = tagById(tid);
        showToast(`${idx>=0?'🔓 Dezactivat':'👑 Activat manual'}: ${t?t.emoji+' '+t.label:tid}`);
    }catch(e){ showToast('⚠️ '+e.message); }
}

// ── Tags Admin CRUD ──────────────────────────────────────────────
// Intensity labels and colors
// Effect (EA attribute) labels + colors for UI — in-line, fără profil extern.
const EFFECT_META = {
    pac: {label:'PAC', color:'#9c4f00'},
    sho: {label:'SHO', color:'#b71c1c'},
    pas: {label:'PAS', color:'#1554b3'},
    dri: {label:'DRI', color:'#8e3a9e'},
    def: {label:'DEF', color:'#2e7d32'},
    phy: {label:'PHY', color:'#8a6800'},
};
const EFFECT_MIN = -3, EFFECT_MAX = 3;

// Render effect steppers (+/-) in-line into a container element.
// `effects` e obiectul salvat direct pe tag: {pac,sho,pas,dri,def,phy}.
function renderEffectSteppers(containerId, effects={}, tagId=null){
    const el = document.getElementById(containerId);
    if(!el) return;
    el.innerHTML = EFFECT_KEYS.map(k=>{
        const meta = EFFECT_META[k];
        const val = parseInt(effects[k])||0;
        const col = val>0?'#1b7a43':val<0?'#b71c1c':'#555';
        const inputId = tagId ? `fx-${tagId}-${k}` : `fx-new-${k}`;
        const onchg = tagId ? `onEffectStep('${k}','${tagId}',this.value)` : `onEffectStep('${k}',null,this.value)`;
        return `<div class="fx-row" style="display:flex;align-items:center;gap:6px;">
            <span class="fx-lbl" style="color:${meta.color};min-width:34px;font-weight:700;">${meta.label}</span>
            <button type="button" onclick="stepEffectInput('${inputId}',-1,'${k}','${tagId||''}')" style="width:24px;height:24px;border-radius:6px;border:1px solid #d3bd8c;background:#fdf3df;cursor:pointer;">−</button>
            <input class="fx-val-input" type="number" min="${EFFECT_MIN}" max="${EFFECT_MAX}" step="1" value="${val}" id="${inputId}"
                style="width:42px;text-align:center;color:${col};border:1px solid #d3bd8c;border-radius:6px;background:#fdf3df;"
                onchange="${onchg}">
            <button type="button" onclick="stepEffectInput('${inputId}',1,'${k}','${tagId||''}')" style="width:24px;height:24px;border-radius:6px;border:1px solid #d3bd8c;background:#fdf3df;cursor:pointer;">+</button>
        </div>`;
    }).join('');
}

function stepEffectInput(inputId, dir, attr, tagId){
    const input = document.getElementById(inputId);
    if(!input) return;
    const next = Math.max(EFFECT_MIN, Math.min(EFFECT_MAX, (parseInt(input.value)||0) + dir));
    input.value = next;
    onEffectStep(attr, tagId||null, next);
}

function onEffectStep(attr, tagId, rawValue){
    const val = Math.max(EFFECT_MIN, Math.min(EFFECT_MAX, parseInt(rawValue)||0));
    const inputId = tagId ? `fx-${tagId}-${attr}` : `fx-new-${attr}`;
    const input = document.getElementById(inputId);
    if(input){
        input.value = val;
        input.style.color = val>0?'#1b7a43':val<0?'#b71c1c':'#555';
    }
    // Live update DB if editing existing tag
    if(tagId){
        const t = tagsConfig.find(x=>String(x.id)===String(tagId));
        if(t){
            if(!t.effects) t.effects={};
            t.effects[attr]=val;
            clearTimeout(window._fxSaveTimer);
            window._fxSaveTimer=setTimeout(()=>saveTagEffects(tagId),600);
        }
    }
}

async function saveTagEffects(tagId){
    const t=tagsConfig.find(x=>String(x.id)===String(tagId));
    if(!t) return;
    try{
        await sb.from('tags_config').update({effects:t.effects}).eq('id',tagId);
        buildPTById(); invalidateTagsCache();
    }catch(e){ console.warn('saveTagEffects:',e.message); }
}

// Citește valorile in-line din formularul de Tag Nou.
function getNewTagEffects(){
    const fx={};
    EFFECT_KEYS.forEach(k=>{
        const el=document.getElementById('fx-new-'+k);
        fx[k]=el?parseInt(el.value)||0:0;
    });
    return fx;
}

const INT_META = {
    1:{label:'Slab',   color:'#2e7d32', icon:'🟢'},
    2:{label:'Mediu',  color:'#1554b3', icon:'🔵'},
    3:{label:'Ridicat',color:'#7a6300', icon:'🟡'},
    4:{label:'Critic', color:'#b71c1c', icon:'🔴'},
};

function selectIntensity(val){
    document.getElementById('ntIntensity').value = val;
    document.querySelectorAll('.int-btn').forEach(btn=>{
        const v = parseInt(btn.dataset.val);
        const m = INT_META[v];
        if(v===val){
            btn.style.border=`1px solid ${m.color}`;
            btn.style.background=`rgba(${v===1?'76,175,80':v===2?'130,177,255':v===3?'255,214,0':'239,154,154'},.15)`;
            btn.style.color=m.color;
        } else {
            btn.style.border='1px solid #e3d3ac';
            btn.style.background='#fdf3df';
            btn.style.color='#7d6849';
        }
    });
}

function buildTagsPanel(){
    const el=document.getElementById('tagsList');if(!el)return;
    const cats=[...new Set(tagsConfig.map(t=>t.category))];
    el.innerHTML=cats.map(cat=>{
        const tags=tagsConfig.filter(t=>t.category===cat);
        const catLabel=CAT_LABELS_CONFIG[cat]||cat;
        return `<div style="margin-bottom:14px;">
            <div style="font-size:.65rem;color:#7d6849;text-transform:uppercase;letter-spacing:1px;margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid #e3d3ac;">${catLabel}</div>
            ${tags.map(t=>{
                const typeColor=t.type==='pos'?'#1b7a43':t.type==='neg'?'#b71c1c':'#1554b3';
                const fx=t.effects||{};
                const effectsStr=EFFECT_KEYS.map(k=>{
                    const v=parseFloat(fx[k])||0;
                    return v!==0 ? (EFFECT_META[k]?.label||k)+(v>0?'+'+v:v) : null;
                }).filter(Boolean).join(', ')||'—';
                return `<div style="border-bottom:1px solid #f1e4c8;padding:6px 0;">
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <input type="text" value="${t.emoji}" maxlength="4"
                            style="width:34px;background:#fdf3df;border:1px solid #d3bd8c;color:#3a2f1f;padding:4px;border-radius:6px;text-align:center;font-size:.85rem;outline:none;"
                            onchange="updateTagField(${t.id},'emoji',this.value)">
                        <input type="text" value="${t.label}"
                            style="flex:1;min-width:80px;background:#fdf3df;border:1px solid #d3bd8c;color:#3a2f1f;padding:4px 8px;border-radius:6px;font-family:'Rajdhani',sans-serif;font-size:.85rem;outline:none;"
                            onchange="updateTagField(${t.id},'label',this.value)">
                        <select style="background:#fdf3df;border:1px solid #d3bd8c;color:${typeColor};padding:4px;border-radius:6px;font-size:.72rem;outline:none;"
                            onchange="updateTagField(${t.id},'type',this.value)">
                            <option value="pos" ${t.type==='pos'?'selected':''}>✅</option>
                            <option value="neg" ${t.type==='neg'?'selected':''}>❌</option>
                            <option value="neu" ${t.type==='neu'?'selected':''}>⚪</option>
                        </select>
                        <select style="background:#fdf3df;border:1px solid #d3bd8c;color:#7d6849;padding:4px;border-radius:6px;font-size:.7rem;outline:none;"
                            onchange="updateTagField(${t.id},'category',this.value)">
                            ${['atac','aparare','efort','portar','negativ'].map(a=>`<option value="${a}" ${t.category===a?'selected':''}>${a}</option>`).join('')}
                        </select>
                        <button onclick="deleteTag(${t.id})"
                            style="background:none;border:1px solid #c62828;color:#c62828;padding:2px 6px;border-radius:6px;font-size:.72rem;cursor:pointer;">🗑️</button>
                    </div>
                    <div style="background:#f3e6cf;border-radius:8px;padding:10px;margin-top:6px;border:1px solid #e3d3ac;">
                        <div style="font-size:.6rem;color:#7d6849;margin-bottom:2px;text-transform:uppercase;letter-spacing:1px;">Efecte pe atribute (−3 → +3): ${effectsStr}</div>
                        <div style="font-size:.58rem;color:#9c7a4a;margin-bottom:6px;">Bonus DIRECT (±${EA_TAG_BONUS_CAP} puncte max, per atribut) peste valorile setate manual — fără profil extern, se aplică 1-la-1 pe PAC/SHO/PAS/DRI/DEF/PHY.</div>
                        <div id="fxSteppers-${t.id}" style="display:flex;flex-wrap:wrap;gap:10px;"></div>
                    </div>
                </div>`;
            }).join('')}
        </div>`;
    }).join('');
    // Randăm steppers-ele DUPĂ ce HTML-ul e în DOM (containerele fxSteppers-* există abia acum).
    tagsConfig.forEach(t=>renderEffectSteppers('fxSteppers-'+t.id, t.effects||{}, t.id));
}

function openAddTag(){
    document.getElementById('addTagForm').style.display='block';
    renderEffectSteppers('ntEffectSteppers', {});
}

async function saveNewTag(){
    const emoji=document.getElementById('ntEmoji').value.trim()||'⚽';
    const label=document.getElementById('ntLabel').value.trim();
    const type=document.getElementById('ntType').value;
    const category=document.getElementById('ntCat').value;
    const effects=getNewTagEffects();
    // tw_weight nu mai e citit de formulă (vezi smart-rating.js) — îl lăsăm
    // pe 0, coloana rămâne doar pt. compatibilitate cu schema existentă.
    if(!label){showToast('⚠️ Introdu un label!');return;}
    try{
        const{data,error}=await sb.from('tags_config')
            .insert({emoji,label,type,category,effects,tw_weight:0,sort_order:tagsConfig.length+1})
            .select().single();
        if(error)throw error;
        tagsConfig.push(data);
        buildPTById();invalidateTagsCache();
        document.getElementById('addTagForm').style.display='none';
        document.getElementById('ntEmoji').value='';document.getElementById('ntLabel').value='';
        buildTagsPanel();
        showToast('✅ Tag adăugat: '+emoji+' '+label);
    }catch(e){showToast('⚠️ '+e.message);}
}

async function updateTagField(id,field,value){
    const t=tagsConfig.find(x=>x.id===id);if(!t)return;
    t[field]=value;
    try{
        await sb.from('tags_config').update({[field]:t[field]}).eq('id',id);
        buildPTById();invalidateTagsCache();
    }catch(e){showToast('⚠️ '+e.message);}
}

async function deleteTag(id){
    showConfirm('🗑️','Șterge tag-ul?','Tag-ul va fi eliminat din configurație.','Șterge','#c62828',async()=>{
        try{
            await sb.from('tags_config').delete().eq('id',id);
            tagsConfig=tagsConfig.filter(t=>t.id!==id);
            buildPTById();invalidateTagsCache();buildTagsPanel();
            showToast('✅ Tag șters!');
        }catch(e){showToast('⚠️ '+e.message);}
    });
}

function invalidateTagsCache(){
    localStorage.removeItem('tags_config_cache');
    localStorage.removeItem('tags_config_ts');
}

// ── ALGORITHM SECTION (generat automat din ALGO_FIELDS — smart-rating.js) ──
let _algoSnapshot = null; // snapshot ALGO_FIELDS SALVAT în DB, folosit ca bază pt preview
function buildAlgorithmPanel(){
    document.getElementById('siteTitleInput').value = siteTitle;

    // Grupăm câmpurile din registru pe `group`, păstrând ordinea de declarare.
    const groups = [];
    ALGO_FIELDS.forEach(f=>{
        let g = groups.find(x=>x.name===f.group);
        if(!g){ g={name:f.group, fields:[]}; groups.push(g); }
        g.fields.push(f);
    });

    const cellHtml = f => {
        const val = f.get();
        const displayVal = Number.isInteger(f.step) ? Math.round(val) : val.toFixed(1);
        return `<div class="algo-weight-cell">
            <span class="algo-weight-lbl">${f.label} <span style="font-size:.6em;color:#9c7a4a;">(implicit ${f.default})</span></span>
            <div class="algo-weight-ctrl">
                <button class="algo-btn" onclick="stepAlgoField('${f.key}',${-f.step})">−</button>
                <input class="algo-num" type="number" id="algoNum-${f.key}" value="${displayVal}" min="${f.min}" max="${f.max}" step="${f.step}"
                    oninput="syncAlgoField('${f.key}')">
                <button class="algo-btn" onclick="stepAlgoField('${f.key}',${f.step})">+</button>
                <span class="algo-pct">${f.unit}</span>
            </div>
        </div>`;
    };

    const html = groups.map(g=>`
        <div style="grid-column:1/-1;font-size:.68rem;color:#7d6849;text-transform:uppercase;letter-spacing:1px;margin:10px 0 2px;padding-top:8px;border-top:1px dashed #e3d3ac;">${g.name}</div>
        ${g.fields.map(cellHtml).join('')}
    `).join('') + `
        <div style="grid-column:1/-1;font-size:.62rem;color:#9c7a4a;margin-top:8px;line-height:1.4;">
            Atributele de bază (PAC/SHO/PAS/DRI/DEF/PHY) se setează MANUAL, per jucător, cu +/− direct din modalul lui.
            Ponderile schimbă exclusiv echilibrarea echipelor. OVR este calculat numai din atributele manuale.
        </div>`;
    document.getElementById('weightsList').innerHTML = html;
    renderAlgoPreviewInline();
}
function stepAlgoField(key, delta){
    const f = ALGO_FIELDS.find(x=>x.key===key); if(!f) return;
    const next = Math.max(f.min, Math.min(f.max, parseFloat(((f.get()+delta).toFixed(3)))));
    f.set(next);
    const el = document.getElementById('algoNum-'+key);
    if(el) el.value = Number.isInteger(f.step) ? Math.round(next) : next.toFixed(1);
    renderAlgoPreviewInline();
}
function syncAlgoField(key){
    const f = ALGO_FIELDS.find(x=>x.key===key); if(!f) return;
    let v = parseFloat(document.getElementById('algoNum-'+key).value);
    if(isNaN(v)) v = f.default;
    f.set(Math.max(f.min, Math.min(f.max, v)));
    renderAlgoPreviewInline();
}
function renderAlgoPreviewInline(){
    const pctEl = document.getElementById('algoPowerPct');
    const fill = document.getElementById('algoRingFill');
    if(pctEl){ pctEl.textContent = '±'+Math.round(EA_TAG_BONUS_CAP); pctEl.style.color='#2e7d32'; }
    if(fill){ fill.style.strokeDashoffset = 0; fill.style.stroke='#2e7d32'; }
}

/**
 * Calculează, pentru fiecare jucător cu activitate, OVR-ul cu setările
 * VECHI (salvate) vs cele NOI (editate acum, încă nesalvate).
 */
function computeAlgoPreviewDeltas(){
    const before = _algoSnapshot || (()=>{ const s={}; ALGO_FIELDS.forEach(f=>{s[f.key]=f.default;}); return s; })();
    const players = db.players.filter(p => p.games > 0 && p.adminRating == null);

    const results = players.map(p => ({ p, after: getSmartRating(p) }));

    const live = snapshotAlgoFields();
    restoreAlgoFieldsSnapshot(before);
    results.forEach(r => { r.before = getSmartRating(r.p); });
    restoreAlgoFieldsSnapshot(live);

    results.forEach(r => { r.delta = r.after - r.before; });
    results.sort((a,b) => b.delta - a.delta);
    return results;
}

function saveAlgorithm(){if(isAdmin())commitAlgorithmSave();}

function showAlgoPreview(){
    const results = computeAlgoPreviewDeltas();
    const moved = results.filter(r => r.delta !== 0);
    const gainers = moved.filter(r=>r.delta>0).slice(0,5);
    const losers  = [...moved.filter(r=>r.delta<0)].sort((a,b)=>a.delta-b.delta).slice(0,5);
    const unchanged = results.length - moved.length;

    const row = r => `<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f1e4c8;">
        <span style="font-size:.82rem;font-weight:700;color:#3a2f1f;">${r.p.name}</span>
        <span style="font-size:.78rem;color:#7d6849;">${r.before} → <strong style="color:${r.delta>0?'#1b7a43':'#b71c1c'};">${r.after}</strong>
            <span style="color:${r.delta>0?'#1b7a43':'#b71c1c'};font-weight:700;margin-left:4px;">(${r.delta>0?'+':''}${r.delta})</span>
        </span>
    </div>`;

    const body = `
        <div style="font-size:.72rem;color:#7d6849;margin-bottom:10px;">
            ${moved.length} din ${results.length} jucători cu activitate își schimbă OVR-ul · ${unchanged} rămân neschimbați.
        </div>
        ${gainers.length ? `<div style="font-size:.68rem;color:#1b7a43;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">📈 Urcă cel mai mult</div>${gainers.map(row).join('')}` : ''}
        ${losers.length ? `<div style="font-size:.68rem;color:#b71c1c;text-transform:uppercase;letter-spacing:1px;margin:10px 0 4px;">📉 Coboară cel mai mult</div>${losers.map(row).join('')}` : ''}
        ${!moved.length ? `<div style="font-size:.8rem;color:#7d6849;padding:10px 0;">Nicio schimbare vizibilă cu setările astea față de ce e salvat acum.</div>` : ''}
    `;

    let overlay = document.getElementById('algoPreviewOverlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'algoPreviewOverlay';
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:300;display:flex;align-items:center;justify-content:center;padding:16px;';
        document.body.appendChild(overlay);
    }
    overlay.innerHTML = `
        <div style="background:#fffaf0;border-radius:14px;border:1px solid #e3d3ac;padding:18px;max-width:420px;width:100%;max-height:82vh;overflow-y:auto;">
            <div style="font-family:'Bebas Neue',sans-serif;font-size:1.15rem;letter-spacing:2px;color:#3a2f1f;margin-bottom:4px;">👀 Preview: Impact Algoritm</div>
            <div style="font-size:.68rem;color:#9c7a4a;margin-bottom:12px;">Așa arată OVR-urile cu setările noi, ÎNAINTE să le salvezi.</div>
            ${body}
            <div style="display:flex;gap:8px;margin-top:14px;">
                <button onclick="closeAlgoPreview(true)" style="flex:1;padding:11px;border-radius:9px;background:#fdf3df;border:1px solid #dcc89a;color:#7d6849;font-size:.82rem;cursor:pointer;">✕ Anulează (revino la ce era salvat)</button>
                <button onclick="commitAlgorithmSave()" style="flex:1;padding:11px;border-radius:9px;background:linear-gradient(135deg,#dff3df,#28a745);border:1px solid #28a745;color:#3a2f1f;font-weight:700;font-size:.82rem;cursor:pointer;">✅ Confirmă și salvează</button>
            </div>
        </div>`;
    overlay.style.display = 'flex';
}

function closeAlgoPreview(revert){
    const overlay = document.getElementById('algoPreviewOverlay');
    if (overlay) overlay.style.display = 'none';
    if (revert && _algoSnapshot) {
        restoreAlgoFieldsSnapshot(_algoSnapshot);
        buildAlgorithmPanel();
        showToast('↺ Modificări anulate — a rămas ce era salvat.');
    }
}

async function commitAlgorithmSave(){
    try{
        const {error}=await sb.from('algo_settings').upsert(algoFieldsPayloadForSave(), {onConflict:'key'});if(error)throw error;
        _algoSnapshot = snapshotAlgoFields();
        closeAlgoPreview(false);
        showToast('✅ Algoritm salvat în baza de date!');
    }catch(e){ showToast('⚠️ Eroare: '+e.message); return; }
    render();
}

async function resetAlgorithm(){
    if(!isAdmin())return;
    resetAlgoFieldsToDefaults();
    try{
        const {error}=await sb.from('algo_settings').upsert(algoFieldsPayloadForSave(), {onConflict:'key'});if(error)throw error;
        _algoSnapshot = snapshotAlgoFields();
    }catch(e){ if(_algoSnapshot)restoreAlgoFieldsSnapshot(_algoSnapshot);buildAlgorithmPanel();showToast('⚠️ '+e.message);return; }
    buildAlgorithmPanel();
    render();
    showToast('↺ Algoritm resetat!');
}

function toggleDashStats(){
    statsVisible = !statsVisible;
    localStorage.setItem('dash_stats_visible', statsVisible);
    applyDashStatsVisibility();
}
function applyDashStatsVisibility(){
    const dashboard = document.getElementById('mainPage');
    if(!dashboard) return;
    if(statsVisible){
        dashboard.classList.remove('dash-stats-hidden');
        document.getElementById('btnToggleStats').style.opacity='1';
        document.getElementById('btnToggleStats').style.color='';
    } else {
        dashboard.classList.add('dash-stats-hidden');
        document.getElementById('btnToggleStats').style.opacity='0.5';
        document.getElementById('btnToggleStats').style.color='#555';
    }
}
function toggleDashWrStats(){
    wrStatsVisible = !wrStatsVisible;
    localStorage.setItem('dash_wrstats_visible', wrStatsVisible);
    applyDashWrStatsVisibility();
}
function applyDashWrStatsVisibility(){
    const dashboard = document.getElementById('mainPage');
    if(!dashboard) return;
    const btn = document.getElementById('btnToggleWrStats');
    if(wrStatsVisible){
        dashboard.classList.remove('dash-wrstats-hidden');
        if(btn){ btn.style.opacity='1'; btn.style.color=''; }
    } else {
        dashboard.classList.add('dash-wrstats-hidden');
        if(btn){ btn.style.opacity='0.5'; btn.style.color='#555'; }
    }
}

function toggleDashRoles(){
    rolesVisible = !rolesVisible;
    localStorage.setItem('dash_roles_visible', rolesVisible);
    applyDashRolesVisibility();
}
function applyDashRolesVisibility(){
    const dashboard = document.getElementById('mainPage');
    if(!dashboard) return;
    const btn = document.getElementById('btnToggleRoles');
    if(rolesVisible){
        dashboard.classList.remove('dash-roles-hidden');
        if(btn){ btn.style.opacity='1'; btn.style.color=''; }
    } else {
        dashboard.classList.add('dash-roles-hidden');
        if(btn){ btn.style.opacity='0.6'; btn.style.color='#7d6849'; }
    }
}

function toggleDashMilestones(){
    milestonesVisible = !milestonesVisible;
    localStorage.setItem('dash_milestones_visible', milestonesVisible);
    applyDashMilestonesVisibility();
}
function applyDashMilestonesVisibility(){
    const dashboard = document.getElementById('mainPage');
    if(!dashboard) return;
    const btn = document.getElementById('btnToggleMilestones');
    if(milestonesVisible){
        dashboard.classList.remove('dash-milestones-hidden');
        if(btn){ btn.style.opacity='1'; btn.style.color=''; }
    } else {
        dashboard.classList.add('dash-milestones-hidden');
        if(btn){ btn.style.opacity='0.6'; btn.style.color='#7d6849'; }
    }
}

function toggleDashSpeed(){
    speedVisible = !speedVisible;
    localStorage.setItem('dash_speed_visible', speedVisible);
    applyDashSpeedVisibility();
}
function applyDashSpeedVisibility(){
    const dashboard = document.getElementById('mainPage');
    if(!dashboard) return;
    const btn = document.getElementById('btnToggleSpeed');
    if(speedVisible){
        dashboard.classList.remove('dash-speed-hidden');
        if(btn){ btn.style.opacity='1'; btn.style.color=''; }
    } else {
        dashboard.classList.add('dash-speed-hidden');
        if(btn){ btn.style.opacity='0.6'; btn.style.color='#7d6849'; }
    }
}

function toggleDashAttrs(){
    attrsVisible = !attrsVisible;
    localStorage.setItem('dash_attrs_visible', attrsVisible);
    applyDashAttrsVisibility();
}
function applyDashAttrsVisibility(){
    const dashboard = document.getElementById('mainPage');
    if(!dashboard) return;
    const btn = document.getElementById('btnToggleAttrs');
    if(attrsVisible){
        dashboard.classList.remove('dash-attrs-hidden');
        if(btn){ btn.style.opacity='1'; btn.style.color=''; btn.title='Ascunde atribute (PAC/SHO/...)'; }
    } else {
        dashboard.classList.add('dash-attrs-hidden');
        if(btn){ btn.style.opacity='0.6'; btn.style.color='#7d6849'; btn.title='Arată atribute (PAC/SHO/...)'; }
    }
}

function toggleDashTags(){
    tagsVisible = !tagsVisible;
    localStorage.setItem('dash_tags_visible', tagsVisible);
    applyDashTagsVisibility();
    applyDashRolesVisibility();
}
function applyDashTagsVisibility(){
    const dashboard = document.getElementById('mainPage');
    if(!dashboard) return;
    const btn = document.getElementById('btnToggleTags');
    if(tagsVisible){
        dashboard.classList.remove('dash-tags-hidden');
        if(btn){ btn.style.opacity='1'; btn.style.background=''; btn.style.color=''; btn.title='Ascunde statusuri'; }
    } else {
        dashboard.classList.add('dash-tags-hidden');
        if(btn){ btn.style.opacity='0.6'; btn.style.background='rgba(0,0,0,0)'; btn.style.color='#7d6849'; btn.title='Arată statusuri'; }
    }
}

// Admin rating hard override
async function saveAdminRating(id){
    const input = document.getElementById('adminRatingInput');
    const val = parseInt(input?.value);
    if(isNaN(val) || val < 1 || val > 99){
        showToast('⚠️ OVR trebuie să fie între 1 și 99');
        return;
    }
    const p = db.players.find(x=>x.id==id); if(!p) return;
    p.adminRating = Math.round(val);
    try{
        await sb.from('players').update({admin_rating: p.adminRating}).eq('id', id);
        render();
        // Refresh modal header
        document.getElementById('modalSmart').textContent = `★ OVR: ${getSmartRating(p)}`;
        document.getElementById('modalSmart').style.borderColor = 'var(--orange)';
        buildModalStats(p);
        showToast(`👑 OVR setat la ${p.adminRating} pentru ${p.name}`);
    }catch(e){ showToast('⚠️ '+e.message); }
}
async function clearAdminRating(id){
    const p = db.players.find(x=>x.id==id); if(!p) return;
    p.adminRating = null;
    try{
        await sb.from('players').update({admin_rating: null}).eq('id', id);
        render();
        document.getElementById('modalSmart').textContent = `★ OVR: ${getSmartRating(p)}`;
        document.getElementById('modalSmart').style.borderColor = '';
        buildModalStats(p);
        showToast(`✅ Override șters pentru ${p.name}`);
    }catch(e){ showToast('⚠️ '+e.message); }
}

async function setPlayerSpeed(id, key){
    const p = db.players.find(x=>x.id==id); if(!p) return;
    p.speedStatus = key;
    try{
        await sb.from('players').update({speed_status: key}).eq('id', id);
        render();
        buildModalStats(p);
        showToast(key ? `💨 Viteză setată: ${p.name} → ${getSpeedTier(key)?.label}` : `✅ Status viteză eliminat pentru ${p.name}`);
    }catch(e){ showToast('⚠️ '+e.message+' (ai rulat migrarea SQL pentru speed_status?)'); }
}

async function saveStatsEdit(id) {
    const p = db.players.find(x => x.id == id); if (!p) return;
    const goals = parseInt(document.getElementById('editGoals')?.value) || 0;
    const wins  = parseInt(document.getElementById('editWins')?.value)  || 0;
    const games = parseInt(document.getElementById('editGames')?.value) || 0;
    if (wins > games) { showToast('⚠️ Victorii nu pot depăși meciurile!'); return; }
    p.totalGoals = goals;
    p.wins  = wins;
    p.games = games;
    try {
        await sb.from('players').update({
            total_goals: goals,
            wins,
            games,
        }).eq('id', id);
        render();
        buildModalStats(p);
        showToast(`✅ Statistici actualizate pentru ${p.name}`);
    } catch(e) { showToast('⚠️ ' + e.message); }
}

async function buildAccountsList(){
    const container=document.getElementById('accountsList');
    container.innerHTML='<div style="color:#6b5840;font-size:0.85rem;text-align:center;padding:16px;">Se încarcă...</div>';
    try{
        const { data: profiles } = await sb.from('profiles').select('*').order('created_at');
        if(!profiles||profiles.length===0){
            container.innerHTML='<div style="color:#6b5840;font-size:0.85rem;text-align:center;padding:16px;">Niciun cont înregistrat încă.</div>';
            return;
        }
        container.innerHTML = profiles.map(prof=>{
            const linkedPlayer = db.players.find(p=>p.id==prof.player_id);
            const roleColor = prof.role==='admin'
                ? 'background:rgba(255,140,0,0.15);color:var(--orange);border:1px solid rgba(255,140,0,0.3)'
                : 'background:rgba(61,90,254,0.15);color:#7986cb;border:1px solid rgba(61,90,254,0.3)';
            const playerOptions = `<option value="">— Neasociat —</option>`
                + db.players.sort((a,b)=>a.name.localeCompare(b.name))
                    .map(p=>`<option value="${p.id}" ${p.id==prof.player_id?'selected':''}>${p.name}</option>`).join('');
            return `<div class="account-row" id="arow-${prof.id}">
                <div style="display:flex;flex-direction:column;gap:3px;flex:1;min-width:0;">
                    <div style="display:flex;align-items:center;gap:6px;">
                        <span class="account-email" title="${prof.email}">${prof.email}</span>
                        <span class="account-role-badge" style="${roleColor}">${prof.role==='admin'?'👑 Admin':'⚽'}</span>
                    </div>
                    <div style="font-size:0.72rem;color:${linkedPlayer?'#2e7d32':'#555'};">
                        ${linkedPlayer ? '🔗 ' + linkedPlayer.name : '⚠️ Neasociat cu niciun jucător'}
                    </div>
                </div>
                <select class="account-player-select" id="accsel-${prof.id}">${playerOptions}</select>
                <button class="btn-link-account" onclick="linkAccountToPlayer('${prof.id}', document.getElementById('accsel-${prof.id}').value)">Salvează</button>
            </div>`;
        }).join('');
    }catch(e){
        container.innerHTML=`<div style="color:#b33030;font-size:0.85rem;padding:10px;">Eroare: ${e.message}</div>`;
    }
}

async function linkAccountToPlayer(profileId, playerId){
    try{
        const player = playerId ? db.players.find(p => p.id == parseInt(playerId)) : null;
        await sb.from('profiles').update({
            player_id: player ? player.id : null,
            display_name: player ? player.name : null
        }).eq('id', profileId);
        showToast('✅ ' + (player ? `${player.name} asociat!` : 'Asociere ștearsă!'));
        buildAccountsList();
        if(currentUser?.id === profileId){
            const {data} = await sb.from('profiles').select('*').eq('id',profileId).single();
            currentProfile = data;
            applyRoleUI();
        }
    }catch(e){ showToast('⚠️ Eroare: ' + e.message + ' — verifică policy RLS din Supabase!'); }
}

async function enablePushNotifications(){
    if(!('serviceWorker' in navigator)||!('PushManager' in window)){
        showToast('⚠️ Browser-ul nu suportă push notifications.');return;
    }
    const playerName=document.getElementById('pushPlayerSelect').value;
    if(!playerName){showToast('⚠️ Selectează jucătorul tău mai întâi!');return;}
    try{
        const permission=await Notification.requestPermission();
        if(permission!=='granted'){showToast('⚠️ Permisiunea a fost refuzată.');return;}
        const reg=await navigator.serviceWorker.ready;
        const sub=await reg.pushManager.subscribe({
            userVisibleOnly:true,
            applicationServerKey:urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
        });
        // Save subscription to Supabase
        await sb.from('push_subscriptions').upsert({
            player_name:playerName,
            subscription:sub.toJSON()
        },{onConflict:'player_name'});
        pushPlayerName=playerName;
        localStorage.setItem('pushPlayerName',playerName);
        const player=identityPlayer(playerName);if(player)localStorage.setItem('pushPlayerId',String(player.id));
        document.getElementById('pushStatusVal').textContent='Activ';
        document.getElementById('pushStatusVal').className='push-status-val active';
        document.getElementById('pushPlayerVal').textContent=playerName;
        showToast('🔔 Notificări activate pentru '+playerName+'!');
    }catch(e){showToast('⚠️ Eroare push: '+e.message);}
}

async function sendPushToAll(payload){
    // Apelează Supabase Edge Function care trimite notificările
    // Creează funcția în Supabase Dashboard → Edge Functions → "send-push"
    try{
        await sb.functions.invoke('send-push',{body:payload});
    }catch(e){
        console.log('Push send skipped (edge function not set up):',e.message);
    }
}

function urlBase64ToUint8Array(base64String){
    const padding='='.repeat((4-base64String.length%4)%4);
    const base64=(base64String+padding).replace(/-/g,'+').replace(/_/g,'/');
    const rawData=window.atob(base64);const outputArray=new Uint8Array(rawData.length);
    for(let i=0;i<rawData.length;++i)outputArray[i]=rawData.charCodeAt(i);
    return outputArray;
}

function copyPlayerLink(){
    const p = db.players.find(x=>x.id==currentPlayerId);
    if(!p){ showToast('Nu am găsit jucătorul','error'); return; }
    const base = window.location.href.replace(/[^/]*$/, ''); // directorul curent, indiferent de numele fișierului
    const url = `${base}clasament.html?player_id=${encodeURIComponent(p.id)}`;
    const done = ()=> showToast(`🔗 Link copiat pentru ${p.name}`, 'g');
    const fail = ()=>{
        window.prompt('Copiază linkul manual:', url);
    };
    if(navigator.clipboard?.writeText){
        navigator.clipboard.writeText(url).then(done).catch(fail);
    } else { fail(); }
}

function openModal(id){
    if(arenaPlayerEditor?.busy() || (arenaPlayerEditor?.dirty() && !confirm("Renunți la modificările nesalvate?")))return;
    arenaPlayerEditor=null;
    currentPlayerId=id;
    const p=db.players.find(x=>x.id==id);
    if(!p) return;

    // ── FIFA Header ───────────────────────────────────────────────
    // Avatar initials
    const initials = p.name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
    const teamColor = p.status==='orange'?'#9c4f00':p.status==='green'?'#1b7a35':'#3d5afe';
    const teamGrad  = p.status==='orange'
        ? 'linear-gradient(145deg,#ffe9cc,#ffd9a8)'
        : p.status==='green'
        ? 'linear-gradient(145deg,#dff3df,#c5e8c0)'
        : 'linear-gradient(145deg,#fff7e8,#fce9c8)';
    const teamBorder = p.status==='orange'?'rgba(255,140,0,.3)':p.status==='green'?'rgba(40,167,69,.25)':'rgba(61,90,254,.2)';

    document.getElementById('modalFifaHeader').style.background = teamGrad;
    document.getElementById('modalFifaHeader').style.borderBottom = `1px solid ${teamBorder}`;
    document.getElementById('modalAvatar').textContent = initials;
    document.getElementById('modalAvatar').style.background = `rgba(0,0,0,.5)`;
    document.getElementById('modalAvatar').style.borderColor = teamColor;
    document.getElementById('modalAvatar').style.color = teamColor;
    document.getElementById('modalPlayerName').textContent = p.name;
    // Weekly preferences now edited in the shared player editor.

    // OVR (EA FC) — 1-99, întreg
    const smart = getSmartRating(p);
    const smartColor = smart>=80?'#1b7a43':smart>=65?'#8a6800':smart>=50?'#9c4f00':'#e57373';
    document.getElementById('modalRatingBig').textContent = smart;
    document.getElementById('modalRatingBig').style.color = smartColor;
    document.getElementById('modalRatingLabel').textContent = 'OVR';

    // Form dots (last 5)
    const form = getFormIndex(p);
    document.getElementById('modalFormDotsWrap').innerHTML =
        Array.from({length:5},(_,i)=>{
            const r=form.last5[i];
            if(!r) return `<div class="modal-form-dot empty"></div>`;
            return `<div class="modal-form-dot ${r}" title="${r==='W'?'Victorie':'Înfrângere'}"></div>`;
        }).join('') +
        `<span style="font-size:.65rem;color:${form.color};margin-left:4px;font-weight:700;">${form.label}</span>`;

    // Streak + win rate
    const s=getStreak(p),el=document.getElementById('modalStreak');
    if(s.count){el.textContent=s.type==='W'?`🔥 ${s.count}V la rând`:`❄️ ${s.count}P la rând`;el.className='modal-streak-big '+(s.type==='W'?'streak-win':'streak-loss');}
    else{el.textContent='';el.className='modal-streak-big';}
    const wr=p.games>0?((p.wins/p.games)*100).toFixed(0)+'%':'—';
    document.getElementById('modalWinRate').textContent=`${p.wins}V / ${p.games}M (${wr})`;

    // Milestone badges
    const msEl = document.getElementById('modalMilestones');
    if(msEl) msEl.innerHTML = renderMilestoneBadges(p, true);

    // Nemesis
    const nemesisEl = document.getElementById('modalNemesis');
    if(nemesisEl){
        const nem = computeNemesis(p);
        if(nem){
            const winsVsNem = nem.games - nem.losses;
            nemesisEl.innerHTML = `⚔️ <strong>${nem.name}</strong> e Nemesis-ul tău — l-ai bătut doar ${winsVsNem}/${nem.games} ori`;
            nemesisEl.style.display='flex';
        } else {
            nemesisEl.innerHTML=''; nemesisEl.style.display='none';
        }
    }

    // EA FC card (atribute 1-99, OVR pozițional, ★) — vezi eaGetPlayerCard în smart-rating.js
    const eaEl = document.getElementById('modalEaCard');
    if(eaEl) eaEl.replaceChildren();

    // Build tabs
    buildModalStats(p);
    buildModalQuickGlance(p);
    // Chemistry remains available in its own tab.
    buildPlayerMatchHistory(p);
    buildChemistry(p);
    buildRatingsList(p);

    switchModalTab('stats');
    document.getElementById('modalOverlay').style.display='flex';
    // Restart animation
    const modal = document.querySelector('#modalOverlay .modal');
    modal.style.animation='none';
    modal.offsetHeight; // reflow
    modal.style.animation='';
}
function switchModalTab(tab){
    document.querySelectorAll('.modal-tab').forEach((t,i)=>{
        const tabs=['stats','history','chemistry'];
        t.classList.toggle('active',tabs[i]===tab);
    });
    document.querySelectorAll('.modal-tab-panel').forEach(p=>p.classList.remove('active'));
    const panels={stats:'tabStats',history:'tabHistory',chemistry:'tabChemistry'};
    document.getElementById(panels[tab])?.classList.add('active');
}

// ── buildModalStats — with Live Preview Editor ───────────────────
let arenaPlayerEditor=null;
function buildModalStats(p){
    const root=document.getElementById('arenaPlayerEditor');if(!root)return;
    if(arenaPlayerEditor?.dirty()&&!arenaPlayerEditor.busy())return;
    arenaPlayerEditor=ArenaPlayerEditor.mount(root,p,{admin:isAdmin(),onPreview:rating=>{const el=document.getElementById('modalRatingBig');if(el)el.textContent=rating;},onError:e=>showToast('⚠️ '+e.message),onSave:async draft=>{
        if(!isAdmin())throw Error('Doar administratorul poate edita jucătorii.');
        const oldName=p.name; const data=await ArenaPlayerEditor.persist(sb,p,draft);if(!data)return;
        Object.assign(p,{name:data.name,nameAliases:data.name_aliases||p.nameAliases,manualAttrs:data.manual_attrs,positionPrimary:data.position_primary,positionSecondary:data.position_secondary,role:data.role,preferredDays:normalizePreferredDays(data.preferred_days),playstyles:normalizePlaystyles(data.playstyles)});
        if(data.name!==oldName){
            if(pushPlayerName===oldName || String(localStorage.getItem('pushPlayerId'))===String(p.id)){pushPlayerName=data.name;localStorage.setItem('pushPlayerName',data.name);localStorage.setItem('pushPlayerId',String(p.id));}
            arenaPlayerEditor=null;document.getElementById('modalOverlay').style.display='none';await loadAll();
        }else{arenaPlayerEditor=null;document.getElementById('modalOverlay').style.display='none';render();snapshotPlayerRatings();}
        showToast('✓ Profil salvat · '+data.name);openModal(p.id);
    }});
}
// ── Sumar rapid — o privire, fără să dai click prin taburi ────────
// Goluri primite de ECHIPĂ cât timp a jucat X — spre deosebire de statul manual
// "goluri primite" (introdus de admin, de obicei doar pentru portar), ăsta se
// calculează automat din teamGoals al fiecărui meci, deci e mereu corect și
// se aplică oricărui jucător. Răspunde exact la întrebarea "degeaba are goluri
// date dacă echipa lui ia mereu multe — înseamnă că nu se apără".
function computeTeamConcededWhilePlaying(p){
    let conceded = 0, games = 0;
    db.history.forEach(h=>{
        const inOrange=(h.orangePlayers||[]).includes(p.name);
        const inGreen =(h.greenPlayers ||[]).includes(p.name);
        const inBlack =(h.blackPlayers ||[]).includes(p.name);
        if(!inOrange && !inGreen && !inBlack) return;
        const myColor = inOrange?'orange':inBlack?'black':'green';
        let oppGoals = 0;
        ['orange','green','black'].forEach(c=>{
            if(c===myColor) return;
            const teamList = c==='orange'?h.orangePlayers:c==='green'?h.greenPlayers:h.blackPlayers;
            if((teamList||[]).length) oppGoals += (h.teamGoals && h.teamGoals[c]) || 0;
        });
        conceded += oppGoals;
        games++;
    });
    return { conceded, games, perGame: games>0 ? conceded/games : 0 };
}

function buildModalQuickGlance(p){
    const el = document.getElementById('modalQuickGlance');
    if(!el) return;
    const chip = (label,color)=>`<span style="font-size:.68rem;font-weight:700;padding:4px 9px;border-radius:8px;background:${color}18;border:1px solid ${color}44;color:${color};">${label}</span>`;
    const chips = [];
    chips.push(chip(`⚽ ${p.totalGoals||0} goluri sezon`, '#1b7a43'));
    const assistTotal = getAllPlayersAssistTotals()[p.name]||0;
    chips.push(chip(`👟 ${assistTotal} asisturi sezon`, '#0d9488'));
    if((p.totalPenaltyGoals||0)>0) chips.push(chip(`🥅 ${p.totalPenaltyGoals} goluri penalty`, '#7d6849'));
    const tagCount = getPlayerActiveTagObjects(p).length;
    if(tagCount>0) chips.push(chip(`👑 ${tagCount} status${tagCount!==1?'uri':''}`, '#9c4f00'));
    chips.push(chip(`🎮 ${p.games||0} meciuri`, '#1554b3'));
    const tc = computeTeamConcededWhilePlaying(p);
    if(tc.games>0) chips.push(chip(`🥅 ${tc.conceded} primite de echipă (${tc.perGame.toFixed(1)}/meci)`, '#b71c1c'));
    el.innerHTML = chips.join('');
}

// ── Preview chimie — cel mai bun & cel mai slab partener, direct în tab Rating ──
function buildModalChemPreview(p){
    const el = document.getElementById('modalChemPreview');
    if(!el) return;
    const myMatches = db.history.filter(h=>(h.orangePlayers||[]).includes(p.name)||(h.greenPlayers||[]).includes(p.name)||(h.blackPlayers||[]).includes(p.name));
    if(myMatches.length===0){ el.innerHTML=''; return; }
    const chemMap={};
    myMatches.forEach(h=>{
        const inOrange=(h.orangePlayers||[]).includes(p.name);
        const inBlack=(h.blackPlayers||[]).includes(p.name);
        const myTeam=inOrange?h.orangePlayers:inBlack?(h.blackPlayers||[]):h.greenPlayers;
        const won = playerWonMatch(h, p.name) === true;
        (myTeam||[]).forEach(name=>{
            if(name===p.name)return;
            if(!chemMap[name])chemMap[name]={together:0,wins:0};
            chemMap[name].together++;
            if(won)chemMap[name].wins++;
        });
    });
    const total=myMatches.length;
    const results=Object.entries(chemMap)
        .map(([name,d])=>{
            const freq=d.together/total, wr=d.together>0?d.wins/d.together:0;
            return {name, score:(freq*0.4+wr*0.6)*10, together:d.together};
        })
        .filter(r=>r.together>=2) // sub 2 meciuri împreună e prea zgomotos ca semnal
        .sort((a,b)=>b.score-a.score);
    if(results.length<2){ el.innerHTML=''; return; }
    const best = results[0], worst = results[results.length-1];
    el.innerHTML = `<div style="font-size:.6rem;color:#6b5840;text-transform:uppercase;letter-spacing:1px;margin-bottom:6px;">🤝 Chimie — pe scurt</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <div style="flex:1;min-width:140px;background:#f3e6cf;border:1px solid rgba(46,125,50,.3);border-radius:9px;padding:8px 10px;">
                <div style="font-size:.6rem;color:#2e7d32;font-weight:700;text-transform:uppercase;">💚 Cea mai bună chimie</div>
                <div style="font-weight:700;color:#3a2f1f;font-size:.85rem;margin-top:2px;">${best.name}</div>
                <div style="font-size:.65rem;color:#6b5840;">${best.together} meciuri împreună · ${best.score.toFixed(1)}/10</div>
            </div>
            <div style="flex:1;min-width:140px;background:#f3e6cf;border:1px solid rgba(183,28,28,.25);border-radius:9px;padding:8px 10px;">
                <div style="font-size:.6rem;color:#b71c1c;font-weight:700;text-transform:uppercase;">🧊 Cea mai slabă chimie</div>
                <div style="font-weight:700;color:#3a2f1f;font-size:.85rem;margin-top:2px;">${worst.name}</div>
                <div style="font-size:.65rem;color:#6b5840;">${worst.together} meciuri împreună · ${worst.score.toFixed(1)}/10</div>
            </div>
        </div>
        <div onclick="switchModalTab('chemistry')" style="margin-top:6px;text-align:center;font-size:.65rem;color:#1554b3;cursor:pointer;text-decoration:underline;">Vezi toată chimia →</div>`;
}

// ── Editor Note Categorii (folosite doar la exportul PDF — NU mai afectează
// Smart Rating, de când "Voturi colegi" a fost scos din formulă) ────────
let _liveEditPlayerId = null;
const LIVE_ATTRS = [
    {key:'general',  label:'⚽ General',  color:'#8a6800'},
    {key:'viteza',   label:'⚡ Viteză',   color:'#9c4f00'},
    {key:'tehnica',  label:'🎯 Tehnică',  color:'#3d5afe'},
    {key:'strategie',label:'🧠 Strategie',color:'#00bcd4'},
    {key:'aparare',  label:'🛡️ Apărare', color:'#2e7d32'},
];

function buildLiveEditor(p){
    _liveEditPlayerId = p.id;
    const existing = document.getElementById('liveEditorWrap');
    if(existing) existing.remove();

    // Snapshot current averages as starting point
    const snap = {};
    LIVE_ATTRS.forEach(a => snap[a.key] = Math.round(getCatAvg(p, a.key)*10));

    const attrsHtml = LIVE_ATTRS.map(a => {
        const v = snap[a.key];
        return `<div>
            <div class="live-attr-row">
                <span class="live-attr-lbl" style="color:${a.color};">${a.label}</span>
                <input class="live-attr-slider" type="range" min="0" max="100" step="1" value="${v}"
                    id="les-${p.id}-${a.key}"
                    style="background:linear-gradient(to right,${a.color} ${v}%,#dcc89a ${v}%);"
                    oninput="onLiveSlider(${p.id},'${a.key}',this)">
                <span class="live-attr-val" id="lev-${p.id}-${a.key}" style="color:${a.color};">${v}</span>
            </div>
            <div class="live-quickset">
                <button class="live-qs-btn" onclick="liveQuickSet(${p.id},'${a.key}',20)">Slab (20)</button>
                <button class="live-qs-btn" onclick="liveQuickSet(${p.id},'${a.key}',50)">Mediu (50)</button>
                <button class="live-qs-btn" onclick="liveQuickSet(${p.id},'${a.key}',80)">Pro (80)</button>
            </div>
        </div>`;
    }).join('');

    const wrap = document.createElement('div');
    wrap.id = 'liveEditorWrap';
    wrap.className = 'live-edit-wrap';
    wrap.innerHTML = `
        <div style="font-size:.65rem;color:#7d6849;background:#fdf3df;border:1px solid #e3d3ac;border-radius:8px;padding:8px 10px;margin-bottom:8px;">
            ℹ️ Aceste note apar doar în exportul PDF — nu mai influențează OVR-ul.
        </div>
        <!-- Sliders -->
        <div style="display:flex;flex-direction:column;gap:2px;">${attrsHtml}</div>
        <!-- Save button -->
        <button onclick="saveLiveStats(${p.id})"
            style="margin-top:10px;width:100%;padding:9px;border-radius:9px;background:linear-gradient(135deg,#dff3df,#28a745);border:1px solid #28a745;color:#3a2f1f;font-size:.88rem;font-weight:700;cursor:pointer;">
            💾 Salvează Statisticile
        </button>`;

    // Insert before algoInfo
    const algoInfo = document.getElementById('algoInfo');
    algoInfo.parentNode.insertBefore(wrap, algoInfo);
}
// previewSmartRating → eliminat (nu mai avea sens: sliderele astea nu mai
// afectează OVR-ul, deci nu exista niciun "preview" real de arătat).

function onLiveSlider(pid, key, el){
    const val = parseInt(el.value);
    // Update gradient
    el.style.background = `linear-gradient(to right,${LIVE_ATTRS.find(a=>a.key===key)?.color||'#3d5afe'} ${val}%,#dcc89a ${val}%)`;
    // Update displayed value
    document.getElementById(`lev-${pid}-${key}`).textContent = val;
}

function liveQuickSet(pid, key, val){
    const el = document.getElementById(`les-${pid}-${key}`);
    if(!el) return;
    el.value = val;
    onLiveSlider(pid, key, el);
}

async function saveLiveStats(pid){
    const p = db.players.find(x=>x.id==pid); if(!p) return;
    const snap = {};
    LIVE_ATTRS.forEach(a=>{
        const el = document.getElementById(`les-${pid}-${a.key}`);
        snap[a.key] = el ? parseInt(el.value) : 50;
    });
    // Save as a new "Admin" rating entry
    const today = new Date().toLocaleDateString('ro-RO');
    const rData = {
        rater:'Admin', date:today, tags:'',
        general: snap.general/10,
        viteza:  snap.viteza/10,
        tehnica: snap.tehnica/10,
        strategie: snap.strategie/10,
        aparare: snap.aparare/10
    };
    try{
        const dbId = await dbInsertRating(pid, rData);
        p.ratings.push({...rData, _dbId:dbId});
        render();
        buildModalStats(p);
        showToast('✅ Statistici salvate!');
    }catch(e){ showToast('⚠️ '+e.message); }
}

// ── buildHexChart — Tag Category Radar ───────────────────────────
function buildHexChart(p){
    // Axes = tag effects with scores derived from active tags (in-line,
    // fără profil extern — mapate direct pe cele 6 chei EA din `effects`)
    // 6 radar axes = 4 buckets + WR + Rezistență
    const radarAxes = [
        {key:'tehnic',   label:'Tehnic',    color:'#1554b3', icon:'🎯', axes:['DRI','SHO']},
        {key:'tactic',   label:'Tactic/IQ', color:'#00bcd4', icon:'🧠', axes:['PAS']},
        {key:'fizic',    label:'Fizic',     color:'#8a6800', icon:'💪', axes:['PAC','PHY']},
        {key:'defensiv', label:'Defensiv',  color:'#2e7d32', icon:'🛡️', axes:['DEF']},
        {key:'_wr',      label:'Win Rate',  color:'#6b46c1', icon:'📈', axes:[]},
        {key:'_res',     label:'Rezistență',color:'#b71c1c', icon:'🔋', axes:[]},
    ];

    const activeTags = getPlayerActiveTagObjects(p);

    // Aggregate tag.effects across all active tags (getPlayerDirectEaProfile
    // → definit în smart-rating.js, chei rezultat: PAC/SHO/PAS/DRI/DEF/PHY)
    const aggProfile = getPlayerDirectEaProfile(p);

    const vals = radarAxes.map(ax=>{
        if(ax.key==='_wr') return p.games>0 ? (1+p.wins/p.games*9) : 5;
        if(ax.key==='_res'){
            const negCount = activeTags.filter(o=>o.tag?.type==='neg').length;
            return Math.max(1, Math.min(10, 5 + (aggProfile.PAS||0)*0.5 - negCount*0.8));
        }
        const sum = ax.axes.reduce((s,a)=>s+(aggProfile[a]||0),0);
        return Math.max(1, Math.min(10, 5 + sum * 0.6));
    });
    const colors = radarAxes.map(ax=>ax.color);
    const labels = radarAxes.map(ax=>ax.label);

    const cx=110,cy=110,R=80,r_min=8,N=6;
    const angle=i=>((i/N)*Math.PI*2 - Math.PI/2);
    const pt=(r,i)=>({x:cx+r*Math.cos(angle(i)),y:cy+r*Math.sin(angle(i))});

    let rings='';
    [0.2,0.4,0.6,0.8,1.0].forEach(f=>{
        const pts=Array.from({length:N},(_,i)=>pt(R*f,i));
        rings+=`<polygon points="${pts.map(p=>p.x+','+p.y).join(' ')}" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="1"/>`;
    });
    let spokes='';
    for(let i=0;i<N;i++){const p2=pt(R,i);spokes+=`<line x1="${cx}" y1="${cy}" x2="${p2.x}" y2="${p2.y}" stroke="rgba(255,255,255,.05)" stroke-width="1"/>`;}

    const dataPts=vals.map((v,i)=>pt(Math.max(r_min,R*(v/10)),i));
    const dataPath=dataPts.map(p=>p.x+','+p.y).join(' ');

    let lbls='';
    radarAxes.forEach((ax,i)=>{
        const p2=pt(R+20,i);
        const anchor=p2.x<cx-5?'end':p2.x>cx+5?'start':'middle';
        lbls+=`<text x="${p2.x}" y="${p2.y}" text-anchor="${anchor}" fill="${ax.color}" font-size="8.5" font-family="Rajdhani,sans-serif" font-weight="700">${ax.icon}</text>`;
        lbls+=`<text x="${p2.x}" y="${p2.y+10}" text-anchor="${anchor}" fill="${ax.color}" font-size="7.5" font-family="Rajdhani,sans-serif">${ax.label}</text>`;
    });

    let dots='';
    dataPts.forEach((p2,i)=>{dots+=`<circle cx="${p2.x}" cy="${p2.y}" r="4" fill="${colors[i]}" stroke="#f7ecd9" stroke-width="1.5"/>`;});

    // Color polygon by dominant category
    document.getElementById('hexSvg').innerHTML=`
        ${rings}${spokes}
        <polygon points="${dataPath}" fill="rgba(167,139,250,.15)" stroke="#6b46c1" stroke-width="1.5" stroke-linejoin="round"/>
        ${dots}${lbls}`;

    // Legend with tag count and score
    document.getElementById('hexLabels').innerHTML = radarAxes.map((ax,i)=>{
        let tagStr='—';
        if(ax.key!=='_wr'&&ax.key!=='_res'){
            const relevant = activeTags.filter(o=>{
                const fx=o.tag?.effects||{};
                return ax.axes.some(a=>Math.abs(parseFloat(fx[a.toLowerCase()])||0)>0);
            });
            tagStr = relevant.length ? relevant.slice(0,4).map(t=>t.tag.emoji).join('')+(relevant.length>4?'…':'') : '—';
        }
        return `<div class="hex-lbl-row">
            <div class="hex-lbl-dot" style="background:${ax.color};"></div>
            <span class="hex-lbl-text">${ax.icon} ${ax.label}</span>
            <span style="font-size:.65rem;color:#7d6849;flex:1;text-align:right;overflow:hidden;white-space:nowrap;">${tagStr}</span>
            <span class="hex-lbl-val">${vals[i].toFixed(1)}</span>
        </div>`;
    }).join('');
}
function buildRadarChart(p){ buildHexChart(p); }

// ── buildPlayerMatchHistory — Timeline style ─────────────────────
function buildPlayerMatchHistory(p){
    const matches=db.history.filter(h=>(h.orangePlayers||[]).includes(p.name)||(h.greenPlayers||[]).includes(p.name)||(h.blackPlayers||[]).includes(p.name));
    const el=document.getElementById('playerMatchHistory');
    if(!matches.length){el.innerHTML='<div style="text-align:center;padding:24px;color:#6b5840;">Niciun meci înregistrat.</div>';return;}
    const sorted=[...matches].sort((a,b)=>parseDateToObj(b.date)-parseDateToObj(a.date));
    el.innerHTML=sorted.map(h=>{
        const inOrange=(h.orangePlayers||[]).includes(p.name);
        const inBlack=(h.blackPlayers||[]).includes(p.name);
        const myColor = inOrange?'orange':inBlack?'black':'green';
        const myTeam=inOrange?h.orangePlayers:inBlack?(h.blackPlayers||[]):h.greenPlayers;
        const oppTeam=inOrange?[...h.greenPlayers,...(h.blackPlayers||[])]:inBlack?[...h.orangePlayers,...h.greenPlayers]:h.orangePlayers;
        const won = playerWonMatch(h, p.name) === true;
        const teammates=(myTeam||[]).filter(n=>n!==p.name);
        const teamColor=inOrange?'#9c4f00':inBlack?'#555':'#1b7a35';
        const teamName=inOrange?'Portocaliu':inBlack?'Negru':'Verde';
        // Scor exact — luat din teamGoals (goluri reale înregistrate în match_goals),
        // nu din h.score (care la o sesiune 3 echipe înseamnă TURE câștigate, nu
        // goluri — semantică diferită, nu se poate afișa direct ca scor de goluri).
        let teamGoalsFor = (h.teamGoals && h.teamGoals[myColor]) || 0;
        let teamGoalsAgainst = 0;
        ['orange','green','black'].forEach(c=>{
            if (c===myColor) return;
            const teamList = c==='orange'?h.orangePlayers:c==='green'?h.greenPlayers:h.blackPlayers;
            if ((teamList||[]).length) teamGoalsAgainst += (h.teamGoals && h.teamGoals[c]) || 0;
        });
        const myGoalsScored = (h.playerGoals && h.playerGoals[p.name]) || 0;
        return `<div class="tl-item">
            <div class="tl-dot ${won?'W':'L'}"></div>
            <div class="tl-date">${h.date||'—'}</div>
            <div class="tl-result ${won?'W':'L'}">${won?'✅ CÂȘTIG':'❌ ÎNFRÂNGERE'} · <span style="color:${teamColor};font-size:.75rem;">${teamName}</span> <span style="font-family:'Bebas Neue',sans-serif;font-size:.95rem;color:#3a2f1f;">${teamGoalsFor}:${teamGoalsAgainst}</span></div>
            ${myGoalsScored>0?`<div class="tl-mates" style="color:#1b7a43;font-weight:700;">⚽ ${myGoalsScored} gol${myGoalsScored!==1?'uri':''} marcat${myGoalsScored!==1?'e':''}</div>`:''}
            ${teammates.length?`<div class="tl-mates">👥 ${teammates.join(' · ')}</div>`:''}
            ${(oppTeam||[]).length?`<div class="tl-mates" style="color:#2a2d3a;">⚔️ ${(oppTeam||[]).join(' · ')}</div>`:''}
        </div>`;
    }).join('');
}

// ── buildChemistry ──────────────────────────────────────────────
function buildChemistry(p){
    const el=document.getElementById('chemistryList');
    const myMatches=db.history.filter(h=>(h.orangePlayers||[]).includes(p.name)||(h.greenPlayers||[]).includes(p.name)||(h.blackPlayers||[]).includes(p.name));
    if(myMatches.length===0){el.innerHTML='<div style="text-align:center;padding:20px;color:#6b5840;">Insuficiente meciuri pentru calcul.</div>';return;}

    const chemMap={};
    myMatches.forEach(h=>{
        const inOrange=(h.orangePlayers||[]).includes(p.name);
        const inBlack=(h.blackPlayers||[]).includes(p.name);
        const myTeam=inOrange?h.orangePlayers:inBlack?(h.blackPlayers||[]):h.greenPlayers;
        const won = playerWonMatch(h, p.name) === true;
        (myTeam||[]).forEach(name=>{
            if(name===p.name)return;
            if(!chemMap[name])chemMap[name]={together:0,wins:0};
            chemMap[name].together++;
            if(won)chemMap[name].wins++;
        });
    });

    const total=myMatches.length;
    const results=Object.entries(chemMap).map(([name,d])=>{
        const freq=d.together/total;           // 0-1: cât de des au jucat împreună
        const wr=d.together>0?d.wins/d.together:0; // 0-1: win rate împreună
        const score=(freq*0.4+wr*0.6)*10;     // 0-10
        return{name,score,together:d.together,wins:d.wins,freq,wr};
    }).sort((a,b)=>b.score-a.score);

    if(!results.length){el.innerHTML='<div style="text-align:center;padding:24px;color:#6b5840;">Niciun coechipier comun.</div>';return;}

    const chemColor=s=>s>=8?'#2e7d32':s>=6?'#8bc34a':s>=4?'#ffd600':s>=2?'#9c4f00':'#a52020';
    const hearts=s=>{
        const filled=Math.round(s/2);
        return Array.from({length:5},(_,i)=>`<span class="chem-heart" style="opacity:${i<filled?1:.15};">❤️</span>`).join('');
    };

    el.innerHTML=results.map((r,i)=>{
        const partner=db.players.find(x=>x.name===r.name);
        const partnerSmart=partner?getSmartRating(partner):'—';
        const rank=i===0?'🥇':i===1?'🥈':i===2?'🥉':'';
        const scoreColor=chemColor(r.score);
        const inits=r.name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
        return `<div class="chem-mini-card">
            <div class="chem-mini-av" style="background:rgba(61,90,254,.12);border:2px solid rgba(61,90,254,.3);color:#1554b3;">${inits}</div>
            <div style="flex:1;">
                <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;">
                    <span style="font-weight:700;font-size:.9rem;color:#3a2f1f;">${r.name}</span>
                    <span style="font-size:.8rem;">${rank}</span>
                </div>
                <div class="chem-hearts">${hearts(r.score)}</div>
                <div style="font-size:.65rem;color:#6b5840;margin-top:3px;">${r.together} meciuri · ${(r.wr*100).toFixed(0)}% victorii</div>
            </div>
            <div style="text-align:right;">
                <div class="chem-mini-rating" style="color:${scoreColor};">${r.score.toFixed(1)}</div>
                <div style="font-size:.58rem;color:#6b5840;">CHIMIE</div>
                <div style="font-size:.68rem;color:#7d6849;margin-top:2px;">★ ${partnerSmart}</div>
            </div>
        </div>`;
    }).join('');
}

// ── Tabela overlay ──────────────────────────────────────────────
function openTableView(){
    document.getElementById('balancePopup').classList.remove('show');
    const o=db.players.filter(p=>p.status==='orange');
    const g=db.players.filter(p=>p.status==='green');
    const row=p=>`<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid #f1e4c8;"><div style="width:28px;height:28px;border-radius:50%;background:#fdf3df;display:flex;align-items:center;justify-content:center;font-family:'Bebas Neue',sans-serif;font-size:.65rem;color:#6b5840;">${p.name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()}</div><span style="font-weight:700;font-size:.88rem;">${p.name}</span></div>`;
    document.getElementById('tableOrangePlayers').innerHTML=o.length?o.map(row).join(''):'<div style="color:#7d6849;font-size:.85rem;padding:10px;">—</div>';
    document.getElementById('tableGreenPlayers').innerHTML=g.length?g.map(row).join(''):'<div style="color:#7d6849;font-size:.85rem;padding:10px;">—</div>';
    document.getElementById('tableOverlay').style.display='flex';
}
function closeTableView(){document.getElementById('tableOverlay').style.display='none';}
function buildCatTabs(p){document.getElementById('catTabs').innerHTML=CATS.map(c=>`<div class="cat-tab ${c===activeCatTab?'active':''}" onclick="switchCatTab('${c}')">${CAT_LABELS[c]}</div>`).join('');}
function switchCatTab(cat){activeCatTab=cat;const p=db.players.find(x=>x.id==currentPlayerId);buildCatTabs(p);buildRatingChart(p,cat);document.getElementById('chartLabel').textContent=`📈 Evoluție Rating — ${CAT_LABELS[cat]}`;}
function buildRatingChart(p,cat){
    if(ratingChartInstance){ratingChartInstance.destroy();ratingChartInstance=null;}
    const ctx=document.getElementById('ratingChart').getContext('2d');
    const labels=p.ratings.map((r,i)=>r.rater||`#${i+1}`),vals=p.ratings.map(r=>r[cat]||5);
    const avg=vals.reduce((a,b)=>a+b,0)/vals.length;
    ratingChartInstance=new Chart(ctx,{type:'line',data:{labels,datasets:[{label:'Rating',data:vals,borderColor:CAT_COLORS[cat],backgroundColor:CAT_COLORS[cat]+'15',pointBackgroundColor:CAT_COLORS[cat],pointRadius:4,tension:0.35,fill:true},{label:'Medie',data:vals.map(()=>avg),borderColor:'rgba(255,255,255,0.15)',borderDash:[5,5],pointRadius:0,fill:false}]},options:{responsive:true,plugins:{legend:{display:false}},scales:{y:{min:0,max:10,ticks:{color:'#7d6849',stepSize:2},grid:{color:'rgba(255,255,255,0.04)'}},x:{ticks:{color:'#7d6849',maxRotation:0,font:{size:9}},grid:{display:false}}}}});
}
function buildRatingsList(p){
    const el=document.getElementById('ratingsList'); if(!el) return;
    const count = p.ratings.length;
    const admin = isAdmin();
    const lbl = document.getElementById('ratingsListLabel');
    if(lbl) lbl.textContent = `📊 Voturi existente (${count})`;
    el.innerHTML = p.ratings.map((r,i) => `
        <div class="rating-entry">
            <div class="rating-entry-left">
                <span class="rating-entry-name">
                    ${admin ? `${r.rater} <span style="color:#6b5840;font-size:0.72rem;">${r.date||''}</span>` : `<span style="color:#7d6849;font-size:0.78rem;">${r.date||'—'}</span>`}
                </span>
                <span class="rating-entry-cats">⚽${r.general||5} ⚡${r.viteza||5} 🎯${r.tehnica||5} 🧠${r.strategie||5} 🛡️${r.aparare||5}</span>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
                <span style="color:var(--star);">${((r.general+r.viteza+r.tehnica+r.strategie+r.aparare)/5).toFixed(1)} ★</span>
                ${admin ? `<button class="btn-delete-r" onclick="event.stopPropagation();deleteRating(${i})">✕</button>` : ''}
            </div>
        </div>`).join('');
}
function buildGeneralBigPicker(){
    const row=document.getElementById('stars-general-big');if(!row)return;row.innerHTML='';
    for(let i=1;i<=10;i++){const btn=document.createElement('button');btn.className='general-star-btn'+(i===selectedCats.general?' selected':'');btn.setAttribute('data-val',i);btn.textContent=i;btn.onclick=()=>selectGeneralStar(i);row.appendChild(btn);}
}
function selectGeneralStar(val){
    selectedCats.general=val;const valEl=document.getElementById('lbl-general-big');valEl.textContent=val;valEl.className='general-rating-val-big filled';
    document.querySelectorAll('#stars-general-big .general-star-btn').forEach((b,i)=>b.classList.toggle('selected',i+1===val));
    document.getElementById('generalRatingWrap').classList.add('has-value');document.getElementById('generalRequired').style.display='none';
}
function buildSubCatPickers(){
    ['viteza','tehnica','strategie','aparare'].forEach(cat=>{
        const row=document.getElementById(`stars-${cat}`);if(!row)return;row.innerHTML='';
        for(let i=1;i<=10;i++){const btn=document.createElement('button');btn.className='cat-star-btn'+(i===selectedCats[cat]?' selected':'');btn.textContent=i;btn.onclick=()=>selectSubCatStar(cat,i);row.appendChild(btn);}
    });
}
function selectSubCatStar(cat,val){
    selectedCats[cat]=val;const lbl=document.getElementById(`lbl-${cat}`);lbl.textContent=val;lbl.className='cat-val-badge set';
    document.querySelectorAll(`#stars-${cat} .cat-star-btn`).forEach((b,i)=>b.classList.toggle('selected',i+1===val));
}
function resetCatInputs(){
    selectedCats={general:null,viteza:null,tehnica:null,strategie:null,aparare:null};
    const valEl=document.getElementById('lbl-general-big');valEl.textContent='—';valEl.className='general-rating-val-big empty';
    document.getElementById('generalRatingWrap').classList.remove('has-value');document.getElementById('generalRequired').style.display='';
    buildGeneralBigPicker();
    ['viteza','tehnica','strategie','aparare'].forEach(c=>{const lbl=document.getElementById(`lbl-${c}`);if(lbl){lbl.textContent='—';lbl.className='cat-val-badge unset';}});
    buildSubCatPickers();
}
function handleOverlayClick(e){if(e.target===document.getElementById('modalOverlay'))closeModal();}
function closeModal(){if(arenaPlayerEditor?.busy())return;if(arenaPlayerEditor?.dirty()&&!confirm('Renunți la modificările nesalvate?'))return;arenaPlayerEditor=null;document.getElementById('modalOverlay').style.display='none';}

async function submitRating(){
    const selVal=document.getElementById('raterSelect').value;
    if(!selVal){showToast('⚠️ Selectează cine votează!');return;}
    if(selectedCats.general===null){showToast('⚠️ Selectează nota generală!');return;}
    const name=selVal==='__other__'?(document.getElementById('raterCustom').value.trim()||'Anonim'):selVal;
    const g=selectedCats.general;
    const ratingData={rater:name,date:today,general:g,viteza:selectedCats.viteza??g,tehnica:selectedCats.tehnica??g,strategie:selectedCats.strategie??g,aparare:selectedCats.aparare??g};
    const p=db.players.find(x=>x.id==currentPlayerId);
    p.ratings.push({...ratingData,_dbId:null});
    openModal(currentPlayerId);render();
    showToast(`✅ Nota ${g} salvată! (${name})`);
    try{
        const dbId=await dbInsertRating(currentPlayerId,ratingData);
        p.ratings[p.ratings.length-1]._dbId=dbId;
    }catch(e){showToast('⚠️ Eroare salvare: '+e.message);}
}
async function deleteRating(index){
    const p=db.players.find(x=>x.id==currentPlayerId);
    if(p.ratings.length>1){
        const rating=p.ratings[index];
        p.ratings.splice(index,1);openModal(currentPlayerId);render();
        if(rating._dbId){
            try{await dbDeleteRating(rating._dbId);}catch(e){showToast('⚠️ '+e.message);}
        }
    }
}

// ── Match Detail Modal ──
async function openMatchModal(idx){
    const h=db.history[idx];
    const _wSide=getWinnerSideFromScore(h); // acum bazat pe winner string
    const isO=_wSide==='orange';
    const isG=_wSide==='green';
    const isB=_wSide==='black';
    const isEq=!isO&&!isG&&!isB;
    const bannerColor = isO?'var(--orange)':isG?'var(--green)':isB?'#555':'#7d6849';
    const bannerBg    = isO?'rgba(255,140,0,0.12)':isG?'rgba(40,167,69,0.12)':isB?'rgba(0,0,0,0.08)':'rgba(125,100,73,0.1)';

    document.getElementById('matchModalDate').textContent=`📅 ${h.date||'—'}`;
    const banner=document.getElementById('matchWinnerBanner');
    banner.textContent = isEq ? '🤝 Egal' : `🏆 ${h.winner} a câștigat`;
    banner.style.cssText=`background:${bannerBg};border:1px solid ${bannerColor};color:${bannerColor}`;
    document.getElementById('matchScore').textContent=h.score&&h.score!=='—'?`Scor: ${h.score}`:'';

    // Timing info (started_at / ended_at)
    const timingEl=document.getElementById('matchTiming');
    if(h.startedAt||h.endedAt){
        timingEl.style.display='block';
        let lines=[];
        const fmt=iso=>{if(!iso)return null;const d=new Date(iso);return d.toLocaleTimeString('ro-RO',{hour:'2-digit',minute:'2-digit'});};
        const fmtDur=(s,e)=>{if(!s||!e)return null;const diff=Math.round((new Date(e)-new Date(s))/60000);return diff>0?diff+' minute':null;};
        if(h.startedAt) lines.push('▶ Start: '+fmt(h.startedAt));
        if(h.endedAt)   lines.push('⏹ Final: '+fmt(h.endedAt));
        const dur=fmtDur(h.startedAt,h.endedAt);
        if(dur) lines.push('⏱ Durată: '+dur);
        timingEl.innerHTML=lines.join(' &nbsp;·&nbsp; ');
    } else {
        timingEl.style.display='none';
    }

    // Load match_goals from DB — one row per goal event
    let goalsData=[];
    if(h._dbId){
        try{
            const{data}=await sb.from('match_goals').select('*').eq('match_id',h._dbId).order('minute',{ascending:true,nullsFirst:false});
            goalsData=(data||[]).map(identityGoal);
        }catch(e){ console.warn('match_goals load:',e.message); }
    }

    // Aggregate per player
    const goalsByPlayer={};
    goalsData.forEach(g=>{
        if(!goalsByPlayer[g.player_name]) goalsByPlayer[g.player_name]={goals:0,conceded:0,team:g.team,minutes:[]};
        goalsByPlayer[g.player_name].goals+=(g.goals||1);
        goalsByPlayer[g.player_name].conceded+=(g.goals_conceded||0);
        if(g.minute!=null) goalsByPlayer[g.player_name].minutes.push(g.minute);
    });

    // Render team players with goal counts
    const renderTeam=(names,team,color)=>{
        if(!names?.length) return '<div class="match-team-player" style="color:#6b5840">—</div>';
        return names.map(n=>{
            const gd=goalsByPlayer[n];
            const goalsHtml=gd?.goals>0?` <span style="color:#1b7a43;font-size:.7rem;">⚽×${gd.goals}${gd.minutes?.length?' ('+gd.minutes.map(m=>m+"'").join(', ')+')':''}</span>`:'';
            const gcHtml=gd?.conceded>0?` <span style="color:#b71c1c;font-size:.7rem;">🧤×${gd.conceded}</span>`:'';
            return `<div class="match-team-player">${n}${goalsHtml}${gcHtml}</div>`;
        }).join('');
    };

    document.getElementById('matchOrangePlayers').innerHTML=renderTeam(h.orangePlayers,'orange','#9c4f00');
    document.getElementById('matchGreenPlayers').innerHTML=renderTeam(h.greenPlayers,'green','#1b7a35');
    const blackBlock = document.getElementById('matchBlackBlock');
    const blackPls = h.blackPlayers || [];
    if (blackBlock) {
        blackBlock.style.display = blackPls.length ? 'block' : 'none';
        document.getElementById('matchBlackPlayers').innerHTML = renderTeam(blackPls,'black','#555');
    }

    // Goal timeline — each row in goalsData is one goal event
    const tlEl=document.getElementById('matchTimeline');
    const tlBody=document.getElementById('matchTimelineBody');
    // Only rows with goals=1 (new format, one row per goal with minute)
    const goalEvents=goalsData.filter(g=>g.goals===1&&g.minute!=null);
    goalEvents.sort((a,b)=>a.minute-b.minute);

    if(goalEvents.length>0){
        tlEl.style.display='block';
        tlBody.innerHTML=goalEvents.map(ev=>{
            const teamColor=ev.team==='orange'?'var(--orange)':'#2e7d32';
            return `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid #f5e9d4;">
                <span style="font-family:'Bebas Neue',sans-serif;font-size:.9rem;color:var(--star);min-width:32px;text-align:right;letter-spacing:-.5px;">${ev.minute}'</span>
                <div style="width:7px;height:7px;border-radius:50%;background:${teamColor};flex-shrink:0;"></div>
                <span style="flex:1;font-weight:700;font-size:.85rem;">${ev.player_name}</span>
                <span style="font-size:.8rem;">⚽</span>
            </div>`;
        }).join('');
    } else if(goalsData.some(g=>g.goals>0)){
        // Old format — has goals but no per-minute rows; show compact list
        tlEl.style.display='block';
        const allScoredOld=goalsData.filter(g=>g.goals>0).sort((a,b)=>b.goals-a.goals);
        tlBody.innerHTML='<div style="font-size:.68rem;color:#6b5840;margin-bottom:6px;">Minute indisponibile — rulează SQL migration pentru meciuri viitoare</div>'
            +allScoredOld.map(ev=>{
                const teamColor=ev.team==='orange'?'var(--orange)':'#2e7d32';
                const balls='⚽'.repeat(Math.min(ev.goals,8))+(ev.goals>8?'×'+ev.goals:'');
                return `<div style="display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid #f5e9d4;">
                    <div style="width:7px;height:7px;border-radius:50%;background:${teamColor};flex-shrink:0;margin-left:8px;"></div>
                    <span style="flex:1;font-weight:700;font-size:.85rem;">${ev.player_name}</span>
                    <span style="font-size:.75rem;">${balls}</span>
                </div>`;
            }).join('');
    } else {
        tlEl.style.display='none';
    }

    renderMatchRounds(h);

    document.getElementById('matchModalOverlay').style.display='flex';
}
function closeMatchModal(){document.getElementById('matchModalOverlay').style.display='none';}

// ── Rounds history block (mod 3 echipe) ──
function renderMatchRounds(h){
    const sectEl = document.getElementById('matchRoundsSection');
    const bodyEl = document.getElementById('matchRoundsBody');
    const rd = h.roundsDetail;
    if(!Array.isArray(rd) || !rd.length){ sectEl.style.display='none'; return; }

    const reasonIcon  = {goals:'⚽',time:'⏱',manual:'✋',final:'🏁',penalty:'🥅'};
    const reasonLabel = {goals:'goluri',time:'timp',manual:'manual',final:'final',penalty:'penalty'};
    const outReasonText = {
        goals:   'prea multe goluri primite',
        time:    'timp expirat',
        manual:  'schimbare manuală',
        final:   'final meci',
        penalty: 'egalitate — decis la penalty',
    };

    bodyEl.innerHTML = rd.map(r=>{
        const icon  = reasonIcon[r.end_reason]  || '•';
        const label = reasonLabel[r.end_reason] || r.end_reason || '';
        const m = r.duration_sec ? Math.floor(r.duration_sec/60) : 0;
        const s = r.duration_sec ? r.duration_sec%60 : 0;
        const durStr = r.duration_sec ? `${m}:${String(s).padStart(2,'0')}` : '—';

        let subLines = '';
        if(r.loser_name){
            subLines += `<div style="font-size:.62rem;color:#7d6849;margin-top:2px;">↩ <b>${r.loser_name}</b> iese — ${outReasonText[r.end_reason]||''}</div>`;
        }
        let penScoreHtml = '';
        if(r.end_reason==='penalty' && Array.isArray(r.penalty_shots) && r.penalty_shots.length){
            const penA = r.penalty_shots.filter(s=>s.team==='orange'&&s.state==='goal').length;
            const penB = r.penalty_shots.filter(s=>s.team==='green' &&s.state==='goal').length;
            penScoreHtml = ` <span style="color:#7d6849;font-weight:400;">(pen ${penA}-${penB})</span>`;
        }
        if(r.end_reason==='penalty' && r.penalty_winner_name){
            subLines += `<div style="font-size:.62rem;color:#7d6849;margin-top:2px;">🏆 <b style="color:#1b7a43;">${r.penalty_winner_name}</b> câștigă la penalty</div>`;
        }

        return `<div style="padding:6px 0;border-bottom:1px solid #e3d3ac;">
            <div style="display:flex;align-items:center;gap:6px;font-size:.72rem;">
                <span style="color:#6b5840;min-width:44px;">Tur ${r.num}</span>
                <span style="color:#3a2f1f;font-weight:700;flex:1;">${r.score_a}-${r.score_b}${penScoreHtml}</span>
                <span style="color:#7d6849;font-weight:700;">${icon} ${label}</span>
                <span style="color:#7d6849;font-size:.65rem;min-width:38px;text-align:right;">⏲ ${durStr}</span>
            </div>
            ${subLines}
        </div>`;
    }).join('');
    sectEl.style.display='block';
}

function openCSVModal(){document.getElementById('csvModalOverlay').style.display='flex';}
function closeCsvModal(){document.getElementById('csvModalOverlay').style.display='none';csvParsed=null;document.getElementById('csvPreviewArea').style.display='none';}
function previewCSV(event){
    const file=event.target.files[0];if(!file)return;
    const reader=new FileReader();
    reader.onload=e=>{
        try{
            const lines=e.target.result.split('\n').filter(l=>l.trim()),headers=parseCSVLine(lines[0]),results=[];
            for(let row=1;row<lines.length;row++){const vals=parseCSVLine(lines[row]);if(vals.length<3)continue;const evaluator=vals[1]||'Anonim',rowDate=vals[0]?vals[0].split(' ')[0]:today,pR={};
                for(let col=2;col<headers.length;col++){const parts=(headers[col]||'').split('-').map(s=>s.trim());if(parts.length<2)continue;const pName=parts[0].trim(),catRaw=parts[1].toLowerCase().trim().replace('viteză','viteza').replace('tehnică','tehnica').replace('apărare','aparare');if(!CATS.includes(catRaw))continue;if(!pR[pName])pR[pName]={general:5,viteza:5,tehnica:5,strategie:5,aparare:5};pR[pName][catRaw]=Math.min(10,Math.max(1,parseInt(vals[col])||5));}
                Object.entries(pR).forEach(([name,cats])=>{const match=db.players.find(p=>p.name.toLowerCase()===name.toLowerCase());results.push({evaluator,date:rowDate,playerName:name,cats,matched:!!match,matchedPlayer:match});});}
            csvParsed=results;
            document.getElementById('csvResultRows').innerHTML=results.map(r=>`<div class="csv-result-row"><span class="${r.matched?'csv-match':'csv-no-match'}">${r.matched?'✓':'✗'} ${r.playerName}</span><span style="color:#6b5840;font-size:0.75rem;">${r.evaluator} — ⚽${r.cats.general}</span></div>`).join('');
            document.getElementById('csvPreviewArea').style.display='block';
        }catch(err){showToast('❌ Eroare CSV: '+err.message);}
    };reader.readAsText(file);
}
function parseCSVLine(line){const r=[];let cur='',inQ=false;for(const ch of line){if(ch==='"')inQ=!inQ;else if(ch===','&&!inQ){r.push(cur.trim());cur='';}else cur+=ch;}r.push(cur.trim());return r;}
async function confirmCSVImport(){
    if(!csvParsed)return;
    let n=0;
    for(const r of csvParsed){
        if(r.matched&&r.matchedPlayer){
            const rData={rater:r.evaluator,date:r.date,...r.cats};
            r.matchedPlayer.ratings.push({_dbId:null,...rData});
            try{const dbId=await dbInsertRating(r.matchedPlayer.id,rData);r.matchedPlayer.ratings[r.matchedPlayer.ratings.length-1]._dbId=dbId;}catch(e){}
            n++;
        }
    }
    render();closeCsvModal();showToast(`✅ Import reușit! ${n} evaluări adăugate.`);
}

function exportData(){
    const blob=new Blob([JSON.stringify(db,null,2)],{type:'application/json'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`fotbal_backup_${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(a.href);
}
async function importData(event){
    const file=event.target.files[0];if(!file)return;
    const reader=new FileReader();
    reader.onload=async e=>{
        try{
            const imp=JSON.parse(e.target.result);if(!imp.players||!imp.history)throw new Error('Format invalid');
            showConfirm('📂','Import Date?',`${imp.players.length} jucători. Datele actuale vor fi suprascrise.`,'Import','#1a4a7a',async()=>{
                showLoading(true);
                try{
                    // Wipe existing
                    await sb.from('ratings').delete().neq('id','00000000-0000-0000-0000-000000000000');
                    await sb.from('players').delete().neq('id',0);
                    // Insert imported
                    for(const p of imp.players){
                        await sb.from('players').insert({id:p.id,name:p.name,status:p.status||'bench',wins:p.wins||0,games:p.games||0,match_history:p.matchHistory||[]});
                        if(p.ratings?.length){
                            const rRows=p.ratings.map(r=>({player_id:p.id,rater:r.rater||'?',date:r.date||'—',general:r.general||r.value||5,viteza:r.viteza||r.value||5,tehnica:r.tehnica||r.value||5,strategie:r.strategie||r.value||5,aparare:r.aparare||r.value||5}));
                            await sb.from('ratings').insert(rRows);
                        }
                    }
                    for(const h of imp.history){await sb.from('match_history').insert({date:h.date,winner:h.winner,score:h.score,orange_players:h.orangePlayers||[],green_players:h.greenPlayers||[]});}
                    await loadAll();
                    showToast('✅ Import reușit!');
                }catch(e){showToast('❌ Import eșuat: '+e.message);}
                finally{showLoading(false);}
            });
        }catch{showToast('❌ Fișier invalid!');}
    };reader.readAsText(file);event.target.value='';
}

function exportPDF(){
    const {jsPDF}=window.jspdf;const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
    const W2=210,M=16;let y=20;
    const C={orange:[255,140,0],green:[40,167,69],dark:[14,17,24],card:[30,34,48],grey:[42,45,60],light:[190,195,215],star:[255,204,0],white:[255,255,255],purple:[167,139,250]};
    const bg=()=>{doc.setFillColor(...C.dark);doc.rect(0,0,W2,297,'F');};bg();
    doc.setFillColor(...C.card);doc.roundedRect(M,y-6,W2-M*2,24,4,4,'F');
    doc.setFont('helvetica','bold');doc.setFontSize(18);doc.setTextColor(...C.white);
    doc.text(document.getElementById('clubTitle').textContent.trim(),W2/2,y+5,{align:'center'});
    doc.setFontSize(8);doc.setFont('helvetica','normal');doc.setTextColor(...C.light);
    doc.text(`Raport sezon — ${new Date().toLocaleDateString('ro-RO')}`,W2/2,y+13,{align:'center'});y+=28;
    const tG=db.history.length,oW=db.history.filter(h=>h.winner==='Portocaliu').length;
    const active=db.players.filter(p=>p.games>0);
    const top=active.length?[...active].sort((a,b)=>getSmartRating(b)-getSmartRating(a))[0]:null;
    const boxes=[{label:'Meciuri',val:tG},{label:'Portocaliu',val:oW},{label:'Verde',val:tG-oW},{label:'Activi',val:active.length}];
    const bw=(W2-M*2-9)/4;
    boxes.forEach((b,i)=>{const bx=M+i*(bw+3);doc.setFillColor(...C.grey);doc.roundedRect(bx,y,bw,17,3,3,'F');doc.setFontSize(16);doc.setFont('helvetica','bold');doc.setTextColor(...C.star);doc.text(String(b.val),bx+bw/2,y+9,{align:'center'});doc.setFontSize(7);doc.setFont('helvetica','normal');doc.setTextColor(...C.light);doc.text(b.label,bx+bw/2,y+14.5,{align:'center'});});y+=22;
    if(top){const wr=((top.wins/top.games)*100).toFixed(0);doc.setFillColor(25,65,40);doc.roundedRect(M,y,W2-M*2,11,3,3,'F');doc.setFontSize(9);doc.setFont('helvetica','bold');doc.setTextColor(...C.white);doc.text(`MVP: ${top.name}   ${wr}% victorii   OVR: ${getSmartRating(top)}   General: ${getGeneralAvg(top).toFixed(1)}`,W2/2,y+7,{align:'center'});y+=16;}
    doc.setFontSize(10);doc.setFont('helvetica','bold');doc.setTextColor(...C.white);doc.text('CLASAMENT OVR',M,y+5);y+=9;
    const lC=[M,M+8,M+60,M+82,M+100,M+118,M+136,M+155,M+172];
    doc.setFillColor(...C.grey);doc.rect(M,y,W2-M*2,7,'F');doc.setFontSize(6.5);doc.setFont('helvetica','bold');doc.setTextColor(...C.light);['#','Nume','OVR','General','Vit','Teh','Str','Apar','Win%'].forEach((h,i)=>doc.text(h,lC[i]+1,y+5));y+=7;
    [...db.players].sort((a,b)=>getSmartRating(b)-getSmartRating(a)).forEach((p,idx)=>{
        if(y>260){doc.addPage();bg();y=16;}
        doc.setFillColor(idx%2===0?20:25,idx%2===0?23:28,idx%2===0?35:42);doc.rect(M,y,W2-M*2,7,'F');
        const wr=p.games>0?((p.wins/p.games)*100).toFixed(0)+'%':'—';
        doc.setFontSize(7);doc.setFont('helvetica','normal');doc.setTextColor(...C.light);doc.text(`${idx+1}.`,lC[0]+1,y+5);doc.text(p.name.slice(0,20),lC[1],y+5);
        doc.setTextColor(...C.purple);doc.text(String(getSmartRating(p)),lC[2],y+5);doc.setTextColor(...C.star);doc.text(getGeneralAvg(p).toFixed(1),lC[3],y+5);
        doc.setTextColor(...C.light);['viteza','tehnica','strategie','aparare'].forEach((c,ci)=>doc.text(getCatAvg(p,c).toFixed(1),lC[4+ci],y+5));doc.text(wr,lC[8],y+5);y+=7;
    });
    doc.setFontSize(7);doc.setTextColor(50,55,70);doc.text(`${document.getElementById('clubTitle').textContent.trim()} — Manager Fotbal 2026`,W2/2,292,{align:'center'});
    doc.save(`raport_fotbal_${new Date().toISOString().slice(0,10)}.pdf`);
}

// IMPORTANT: skipWaiting()+clients.claim() în sw.js fac ca noul Service Worker
// să preia controlul imediat — DAR asta nu retroactivează singur un tab/PWA
// care era deja deschis când s-a publicat update-ul. Fără codul de mai jos,
// index.html rămâne cu CSS-ul/DOM-ul vechi în memorie la nesfârșit (chiar dacă
// app.js, care e o resursă separată cu ?v=..., se actualizează normal) — exact
// simptomul "app.js arată versiunea nouă în consolă, dar nimic vizual nu se
// schimbă". Ascultăm 'controllerchange' și reîncărcăm o singură dată automat.
let _swReloaded = false;
function watchServiceWorkerUpdates(){
    if(!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (_swReloaded) return; // gardă anti-buclă (poate declanșa o dată per tab)
        _swReloaded = true;
        console.log('🔄 Service Worker nou activ — reîncarc pagina ca să iau tot ce e nou.');
        location.reload();
    });
}

async function registerServiceWorker(){
    if(!('serviceWorker' in navigator))return;
    try{
        watchServiceWorkerUpdates();
        const reg = await navigator.serviceWorker.register('/sw.js');
        console.log('✅ Service Worker registered');
        // Verifică activ dacă există un update disponibil chiar la fiecare
        // deschidere a paginii, nu doar quando browserul decide singur.
        reg.update().catch(()=>{});
    }catch(e){
        console.log('SW registration skipped (local dev?):', e.message);
    }
}

let matchEditorIdx = null; // null = nou, number = editare
let matchEditorWinner = null;

async function openMatchEditor(idx) {
    if (idx === null || idx === undefined || !db.history[idx]) return; // doar editare — nu mai există creare manuală
    matchEditorIdx = idx;
    matchEditorWinner = null;

    document.getElementById('matchEditorTitle').textContent = '✏️ Editează Meci';
    document.getElementById('meDeleteBtn').style.display = 'block';

    // Reset fields
    document.getElementById('meDate').value = '';
    document.getElementById('meWinO').className = 'me-winner-btn';
    document.getElementById('meWinG').className = 'me-winner-btn';
    document.getElementById('meWinB').className = 'me-winner-btn';
    document.getElementById('meScoreO').value = 0;
    document.getElementById('meScoreG').value = 0;
    document.getElementById('meScoreB').value = 0;
    document.getElementById('meGoalsList').innerHTML = '';
    document.getElementById('meConcededList').innerHTML = '';
    meGoalEvents = [];

    const h = db.history[idx];
    document.getElementById('meDate').value = h.date || '';
    if (h.winner) setMatchWinner(h.winner);
    buildMePlayerLists(h.orangePlayers || [], h.greenPlayers || [], h.blackPlayers || []);
    // Populate score — mapăm pozițional NUMERELE din h.score pe sloturile de
    // culoare care sunt ACTIV implicate în acest meci (nu mereu O apoi G!). La
    // un meci dintr-o sesiune 3 echipe, perechea poate fi Verde-Negru sau
    // Portocaliu-Negru (fără Verde deloc) — vechea logică presupunea mereu
    // "O:G" și, la o pereche fără Verde, punea orbește al doilea număr pe
    // Verde în loc de Negru. Acum acceptă orice combinație de 2-3 părți.
    const activeColorsForScore = [];
    if ((h.orangePlayers||[]).length) activeColorsForScore.push('O');
    if ((h.greenPlayers ||[]).length) activeColorsForScore.push('G');
    if ((h.blackPlayers ||[]).length) activeColorsForScore.push('B');
    if(h.score && h.score !== '—'){
        const parts = h.score.split(':').map(s=>parseInt(s)||0);
        parts.forEach((val, i) => {
            const col = activeColorsForScore[i];
            if (col) document.getElementById('meScore'+col).value = val;
        });
    }

    // Încarcă golurile REALE (eveniment cu eveniment, cu minut) direct din DB, nu doar agregatul local
    let existingConceded = {};
    if (h._dbId) {
        try {
            const { data: goalRows } = await sb.from('match_goals').select('*').eq('match_id', h._dbId).order('minute', { ascending: true, nullsFirst: false });
            (goalRows||[]).map(identityGoal).forEach(g=>{
                if ((g.goals||0) > 0) {
                    meGoalEvents.push({ player: g.player_name, minute: g.minute!=null ? g.minute : '', goals: g.goals });
                }
                if ((g.goals_conceded||0) > 0) {
                    existingConceded[g.player_name] = (existingConceded[g.player_name]||0) + g.goals_conceded;
                }
            });
        } catch(e) { console.warn('load goals for editor:', e.message); }
    }
    renderMeGoalEvents();
    buildMeConcededList(h.orangePlayers||[], h.greenPlayers||[], h.blackPlayers||[], existingConceded);

    // Arată "Portocaliu"/"Negru" doar dacă meciul are efectiv jucători pe ele
    updateMeTeamVisibility();

    document.getElementById('matchEditorOverlay').style.display = 'flex';
}

function closeMatchEditor() {
    document.getElementById('matchEditorOverlay').style.display = 'none';
    meGoalEvents = [];
}

function setMatchWinner(winner) {
    matchEditorWinner = winner;
    document.getElementById('meWinO').className = 'me-winner-btn' + (winner==='Portocaliu'?' active-o':'');
    document.getElementById('meWinG').className = 'me-winner-btn' + (winner==='Verde'?' active-g':'');
    const wb = document.getElementById('meWinB');
    if(wb) wb.className = 'me-winner-btn' + (winner==='Negru'?' active-b':'');
}

function buildMePlayerLists(orangeNames, greenNames, blackNames=[]) {
    const sorted = [...db.players].sort((a,b) => a.name.localeCompare(b.name));

    ['Orange','Green','Black'].forEach(team => {
        const names = team==='Orange'?orangeNames:team==='Green'?greenNames:blackNames;
        const container = document.getElementById(`me${team}Players`);
        if(!container) return;
        container.innerHTML = sorted.map(p => {
            const checked = names.includes(p.name);
            return `<label class="me-player-check ${checked?'checked':''}" id="mecheck-${team}-${p.id}">
                <input type="checkbox" ${checked?'checked':''} onchange="mePLayerToggle(this,'${team}',${p.id})">
                <span>${p.name}</span>
            </label>`;
        }).join('');
    });
}

// ── Editor de goluri pe evenimente: fiecare gol = jucător + minut + câte (de obicei 1) ──
let meGoalEvents = []; // [{player, minute, goals}]

function getMeAllMatchPlayers(){
    return [
        ...getMeSelectedPlayers('Orange').map(n=>({name:n,team:'orange',color:'#9c4f00'})),
        ...getMeSelectedPlayers('Green').map(n=>({name:n,team:'green',color:'#1b7a35'})),
        ...getMeSelectedPlayers('Black').map(n=>({name:n,team:'black',color:'#555'})),
    ];
}

function addGoalEventRow(){
    const players = getMeAllMatchPlayers();
    if(!players.length){ showToast('⚠️ Selectează jucătorii meciului mai întâi!'); return; }
    meGoalEvents.push({ player: players[0].name, minute: '', goals: 1 });
    renderMeGoalEvents();
}
function removeGoalEventRow(i){
    meGoalEvents.splice(i,1);
    renderMeGoalEvents();
}
function updateGoalEventField(i, field, value){
    if(!meGoalEvents[i]) return;
    meGoalEvents[i][field] = value;
}

function renderMeGoalEvents(){
    const list = document.getElementById('meGoalsList');
    if(!list) return;
    const allPlayers = getMeAllMatchPlayers();
    if(!allPlayers.length){
        list.innerHTML = '<div style="color:#7d6849;font-size:.78rem;padding:6px;">Selectează jucători mai întâi.</div>';
        return;
    }
    const rowsHtml = meGoalEvents.map((ev,i)=>{
        const pl = allPlayers.find(p=>p.name===ev.player);
        const color = pl?.color || '#3a2f1f';
        const options = allPlayers.map(p=>`<option value="${p.name}" ${ev.player===p.name?'selected':''}>${p.name}</option>`).join('');
        return `<div style="display:flex;align-items:center;gap:5px;padding:4px 6px;background:#f5e9d4;border-radius:6px;">
            <span style="font-size:.7rem;color:#7d6849;">⚽</span>
            <select onchange="updateGoalEventField(${i},'player',this.value)" style="flex:1;min-width:0;font-size:.78rem;padding:4px;border-radius:5px;border:1px solid #dcc89a;background:#fffaf0;color:${color};">${options}</select>
            <input type="number" inputmode="numeric" value="${ev.minute}" placeholder="min" oninput="updateGoalEventField(${i},'minute',this.value)" style="width:50px;font-size:.78rem;padding:4px;border-radius:5px;border:1px solid #dcc89a;text-align:center;">
            <span style="font-size:.65rem;color:#7d6849;">′</span>
            <button onclick="removeGoalEventRow(${i})" style="width:24px;height:24px;border-radius:5px;background:rgba(198,40,40,.1);border:1px solid #c62828;color:#b71c1c;font-size:.9rem;cursor:pointer;flex-shrink:0;">×</button>
        </div>`;
    }).join('');
    list.innerHTML = rowsHtml + `<button onclick="addGoalEventRow()" style="margin-top:2px;padding:8px;border-radius:7px;background:rgba(40,167,69,.1);border:1px dashed #28a745;color:#1b7a43;font-weight:700;font-size:.78rem;cursor:pointer;">+ Adaugă Gol</button>`;
}

// ── Goluri primite (per jucător) — rămâne un simplu contor +/- ──
function buildMeConcededList(orangeNames, greenNames, blackNames=[], existingConceded={}){
    const list = document.getElementById('meConcededList');
    if(!list) return;
    const allPlayers = [...orangeNames.map(n=>({name:n,color:'#9c4f00'})),...greenNames.map(n=>({name:n,color:'#1b7a35'})),...(blackNames||[]).map(n=>({name:n,color:'#555'}))];
    if(!allPlayers.length){ list.innerHTML='<div style="color:#7d6849;font-size:.78rem;padding:6px;">Selectează jucători mai întâi.</div>'; return; }
    list.innerHTML = allPlayers.map(pl=>{
        const key = pl.name.replace(/ /g,'__');
        const conceded = existingConceded[pl.name]||0;
        return `<div style="display:flex;align-items:center;gap:5px;padding:4px 6px;background:#f5e9d4;border-radius:6px;">
            <span style="flex:1;font-size:.8rem;color:${pl.color};">${pl.name}</span>
            <span style="font-size:.6rem;color:#7d6849;">🧤</span>
            <button onclick="meGoalStep('${key}','conceded',-1)" style="width:22px;height:22px;border-radius:5px;background:#fdf3df;border:1px solid #dcc89a;color:#7d6849;font-size:.85rem;cursor:pointer;">−</button>
            <span id="meg-conceded-${key}" style="font-family:'Bebas Neue',sans-serif;font-size:.95rem;color:#b71c1c;min-width:16px;text-align:center;">${conceded}</span>
            <button onclick="meGoalStep('${key}','conceded',1)" style="width:22px;height:22px;border-radius:5px;background:rgba(198,40,40,.08);border:1px solid #c62828;color:#b71c1c;font-size:.85rem;cursor:pointer;">+</button>
        </div>`;
    }).join('');
}

function meGoalStep(key, type, delta){
    const el = document.getElementById(`meg-${type}-${key}`);
    if(!el) return;
    let cur = parseInt(el.textContent)||0;
    cur = Math.max(0, cur+delta);
    el.textContent = cur;
}

function captureCurrentConceded(){
    const result = {};
    document.querySelectorAll('[id^="meg-conceded-"]').forEach(el=>{
        const val = parseInt(el.textContent)||0;
        if(val>0){
            const name = el.id.replace('meg-conceded-','').replace(/__/g,' ');
            result[name] = val;
        }
    });
    return result;
}

function mePLayerToggle(el, team, playerId) {
    const label = el.closest('.me-player-check');
    label.classList.toggle('checked', el.checked);
    ['Orange','Green','Black'].filter(t=>t!==team).forEach(ot=>{
        const lbl=document.getElementById(`mecheck-${ot}-${playerId}`);
        if(lbl&&el.checked){lbl.querySelector('input').checked=false;lbl.classList.remove('checked');}
    });
    renderMeGoalEvents();
    buildMeConcededList(getMeSelectedPlayers('Orange'),getMeSelectedPlayers('Green'),getMeSelectedPlayers('Black'), captureCurrentConceded());
    updateMeTeamVisibility();
}

// Arată scorul + butonul "Portocaliu"/"Negru" doar dacă există jucători bifați pe ele
// Ascunde/arată sloturile de scor & câștigător pentru Portocaliu / Negru, în
// funcție de cine e efectiv selectat în meci. Verde rămâne mereu vizibil (e
// întotdeauna implicat, fie la un meci normal 2 echipe, fie într-o pereche de
// sesiune). IMPORTANT: Portocaliu nu mai e presupus mereu prezent — o pereche
// dintr-o sesiune 3 echipe poate fi Verde-Negru, fără Portocaliu deloc, caz în
// care sloturile lui trebuie ascunse la fel cum se întâmplă deja cu Negru.
function updateMeTeamVisibility() {
    const hasOrange = getMeSelectedPlayers('Orange').length > 0;
    const hasBlack  = getMeSelectedPlayers('Black').length  > 0;

    const winO = document.getElementById('meWinO');
    const blkO = document.getElementById('meScoreBlockO');
    const sepOG= document.getElementById('meScoreSepOG');
    const winB = document.getElementById('meWinB');
    const sepB = document.getElementById('meScoreSepB');
    const blkB = document.getElementById('meScoreBlockB');

    if (winO)  winO.style.display  = hasOrange ? '' : 'none';
    if (blkO)  blkO.style.display  = hasOrange ? '' : 'none';
    if (sepOG) sepOG.style.display = hasOrange ? '' : 'none';
    if (winB)  winB.style.display  = hasBlack ? '' : 'none';
    if (sepB)  sepB.style.display  = hasBlack ? '' : 'none';
    if (blkB)  blkB.style.display  = hasBlack ? '' : 'none';

    // Dacă o echipă dispare și era selectată ca și câștigătoare, resetăm
    if (!hasOrange && matchEditorWinner === 'Portocaliu') {
        matchEditorWinner = null;
        if (winO) winO.className = 'me-winner-btn';
    }
    if (!hasBlack && matchEditorWinner === 'Negru') {
        matchEditorWinner = null;
        if (winB) winB.className = 'me-winner-btn';
    }
    // Scorurile rămase ascunse nu trebuie să influențeze salvarea — le resetăm la 0
    if (!hasOrange) { const so = document.getElementById('meScoreO'); if (so) so.value = 0; }
    if (!hasBlack)  { const sb = document.getElementById('meScoreB'); if (sb) sb.value = 0; }
}

function getMeSelectedPlayers(team) {
    return [...document.querySelectorAll(`#me${team}Players .me-player-check input:checked`)]
        .map(el => {
            const id = parseInt(el.closest('label').id.split('-')[2]);
            return db.players.find(p => p.id === id)?.name;
        }).filter(Boolean);
}

let _savingMatchEdit = false; // blochează salvări duble (dublu-click / dublă invocare) care duplicau golurile în DB
async function saveMatchEdit() {
    if (_savingMatchEdit) return; // deja se salvează — ignorăm orice apăsare suplimentară
    if (matchEditorIdx === null || matchEditorIdx === undefined) return; // doar editare — nu mai există creare manuală
    const date   = document.getElementById('meDate').value.trim();
    const winner = matchEditorWinner;

    if (!date)   { showToast('⚠️ Introduceți data meciului!'); return; }
    if (!winner) { showToast('⚠️ Selectați câștigătorul!');   return; }

    _savingMatchEdit = true;
    const saveBtn = document.querySelector('#matchEditorOverlay .me-actions button[onclick="saveMatchEdit()"]')
        || [...document.querySelectorAll('#matchEditorOverlay button')].find(b=>b.textContent.includes('Salvează Meciul'));
    if (saveBtn) { saveBtn.disabled = true; saveBtn.style.opacity = '0.6'; saveBtn.textContent = '⏳ Se salvează...'; }

    const orangePlayers = getMeSelectedPlayers('Orange');
    const greenPlayers  = getMeSelectedPlayers('Green');
    const blackPlayers  = getMeSelectedPlayers('Black');
    const scoreO = parseInt(document.getElementById('meScoreO')?.value)||0;
    const scoreG = parseInt(document.getElementById('meScoreG')?.value)||0;
    const scoreB = parseInt(document.getElementById('meScoreB')?.value||'0')||0;
    // Scorul se construiește DOAR din culorile efectiv implicate în meci, în
    // ordine canonică O,G,B — nu mai adăugăm orbește un al treilea (sau al
    // doilea) număr pentru o echipă care nici nu joacă în perechea asta.
    // Asta cauza bug-ul "Portocaliu 2 : Verde 2 : Negru 0" la o pereche
    // Portocaliu-Negru: se punea orbește al 2-lea număr pe Verde, deși Verde
    // nici nu era în meci, iar scorul real al lui Negru se pierdea (rămânea 0).
    const activeScores = [];
    if (orangePlayers.length) activeScores.push(scoreO);
    if (greenPlayers.length)  activeScores.push(scoreG);
    if (blackPlayers.length)  activeScores.push(scoreB);
    const hasManualScore = activeScores.some(s => s > 0);
    const score = hasManualScore ? activeScores.join(':') : '—';
    const imbalanced = hasManualScore && activeScores.length===2 && Math.abs(activeScores[0]-activeScores[1]) >= 3;

    // Colectăm golurile — un rând per gol individual, cu jucător + minut reale
    const goalsConceded = {};
    [...orangePlayers,...greenPlayers,...blackPlayers].forEach(name=>{
        const key = name.replace(/ /g,'__');
        const conceded = parseInt(document.getElementById('meg-conceded-'+key)?.textContent)||0;
        if(conceded>0) goalsConceded[name]=conceded;
    });

    // Validăm evenimentele de gol: jucătorul trebuie să fie în meci, numărul de goluri >=1
    const validGoalEvents = meGoalEvents.filter(ev => ev.player && [...orangePlayers,...greenPlayers,...blackPlayers].includes(ev.player));
    const invalidCount = meGoalEvents.length - validGoalEvents.length;
    if (invalidCount > 0) {
        showToast(`⚠️ ${invalidCount} gol(uri) ignorate — jucătorul nu mai e selectat în meci.`);
    }

    // playerGoals local (pentru afișare imediată, fără reload) — sumă pe jucător
    // Fiecare eveniment = exact 1 gol (un jucător nu poate da 2 goluri în același minut)
    const goals = {};
    validGoalEvents.forEach(ev => {
        goals[ev.player] = (goals[ev.player]||0) + 1;
    });

    const entry = { date, winner, score, imbalanced, orangePlayers, greenPlayers, blackPlayers, playerGoals: goals };

    const h = db.history[matchEditorIdx];
    const dbId = h._dbId;
    Object.assign(h, entry);
    try {
        if (dbId) {
            await sb.from('match_history').update({
                date, winner, score, imbalanced,
                orange_players: orangePlayers,
                green_players:  greenPlayers,
                black_players:  blackPlayers
            }).eq('id', dbId);
            entry._dbId = dbId; h._dbId = dbId;
            // Update goals: delete old, insert new
            const { error: delErr } = await sb.from('match_goals').delete().eq('match_id', dbId);
            if (delErr) throw new Error('Ștergere goluri vechi eșuată: ' + delErr.message);

            // Verificare: dacă Supabase (ex. o politică RLS pe DELETE) blochează silențios
            // ștergerea — fără să arunce eroare — rândurile vechi ar rămâne, iar cele noi
            // s-ar aduna peste ele (exact bug-ul "adaugă goluri în loc să șteargă/editeze").
            // Verificăm explicit că nu a mai rămas nimic înainte să inserăm rândurile noi.
            const { count: leftoverCount, error: checkErr } = await sb
                .from('match_goals')
                .select('id', { count: 'exact', head: true })
                .eq('match_id', dbId);
            if (checkErr) throw new Error('Verificare goluri vechi eșuată: ' + checkErr.message);
            if (leftoverCount && leftoverCount > 0) {
                throw new Error(`Nu s-au putut șterge ${leftoverCount} goluri vechi din baza de date (posibil o politică RLS pe DELETE pentru tabela match_goals). Salvarea a fost oprită ca să nu dubleze golurile — verifică permisiunile din Supabase.`);
            }

            // Un rând per gol individual (cu minut real, dacă a fost completat)
            const goalRows = validGoalEvents.map(ev => ({
                match_id: dbId,
                player_name: ev.player,
                team: orangePlayers.includes(ev.player) ? 'orange' : blackPlayers.includes(ev.player) ? 'black' : 'green',
                goals: 1,
                goals_conceded: 0,
                minute: (ev.minute !== '' && ev.minute !== null && !isNaN(parseInt(ev.minute))) ? parseInt(ev.minute) : null,
            }));
            // Rânduri separate pentru goluri primite (agregat per jucător, fără minut)
            const concededRows = Object.keys(goalsConceded).map(name => ({
                match_id: dbId,
                player_name: name,
                team: orangePlayers.includes(name) ? 'orange' : blackPlayers.includes(name) ? 'black' : 'green',
                goals: 0,
                goals_conceded: goalsConceded[name],
                minute: null,
            }));
            const rows = [...goalRows, ...concededRows];
            if(rows.length) {
                const { error: insErr } = await sb.from('match_goals').insert(rows);
                if (insErr) throw new Error('Salvare goluri eșuată: ' + insErr.message);
            }
        }
    } catch(e) {
        showToast('⚠️ ' + e.message);
        _savingMatchEdit = false;
        if (saveBtn) { saveBtn.disabled = false; saveBtn.style.opacity = ''; saveBtn.textContent = '💾 Salvează Meciul'; }
        return;
    }

    recalculateAllPlayerStats();
    const affectedNames = new Set([...orangePlayers,...greenPlayers,...blackPlayers]);
    const affectedPlayers = db.players.filter(p => affectedNames.has(p.name));
    try {
        await Promise.all(affectedPlayers.map(p => dbUpdatePlayer(p)));
        showToast('✅ Meci actualizat!');
    } catch(e) { showToast('⚠️ Salvat local, eroare DB: ' + e.message); }

    _savingMatchEdit = false;
    if (saveBtn) { saveBtn.disabled = false; saveBtn.style.opacity = ''; saveBtn.textContent = '💾 Salvează Meciul'; }
    closeMatchEditor();
    render();
}

// ── 3. Mută toți Jucătorii Activi pe Bancă ──
async function moveAllActiveToBench() {
    const actives = db.players.filter(p => p.status === 'active');
    if (!actives.length) { showToast('⚠️ Niciun jucător activ!'); return; }
    showConfirm('🔵', 'Mută toți pe Bancă?',
        `${actives.length} jucători activi vor fi mutați pe Bancă.`,
        'Mută', '#2979ff',
        async () => {
            actives.forEach(p => p.status = 'bench');
            render();
            try { await Promise.all(actives.map(p => dbUpdatePlayer(p))); showToast(`✅ ${actives.length} jucători mutați pe Bancă!`); }
            catch(e) { showToast('⚠️ '+e.message); }
        }
    );
}

// ── 6. Leaderboard mode toggle ──
let leaderboardMode = 'smart';
function setLeaderboardMode(mode) {
    leaderboardMode = mode;
    document.querySelectorAll('.lb-tab').forEach(t => t.classList.remove('active'));
    const activeTab = document.getElementById('lbt-'+mode);
    if(activeTab) activeTab.classList.add('active');
    renderLeaderboard();
}

function toggleBalancePopup(e) {
    e.stopPropagation();
    const popup = document.getElementById('balancePopup');
    popup.classList.toggle('show');
    if (popup.classList.contains('show')) {
        updateScenarioBadge();
        // Update team name labels every time popup opens
        const lblO = document.getElementById('swapLblOrange');
        const lblG = document.getElementById('swapLblGreen');
        if (lblO) lblO.textContent = teamNames.orange + ' ↔ Bancă';
        if (lblG) lblG.textContent = teamNames.green  + ' ↔ Bancă';
    }
}
document.addEventListener('click', (e) => {
    if(!e.target.closest('#balancePopup,#balanceBtn'))document.getElementById('balancePopup')?.classList.remove('show');
});

// ── Mobile tabs ──
let currentMobileTab = 'lobby';
let arenaTeamFilter = 'all';
let arenaPresenceFilter = 'all';
let arenaAttendanceBusy = false;
let arenaMoveBusy = false;
let arenaMoveId = null;
function switchMobileTab(tab) {
    currentMobileTab = tab === 'match' ? 'match' : 'lobby';
    const isMatch = currentMobileTab === 'match';
    document.body.dataset.arenaTab = currentMobileTab;
    document.getElementById('arenaTeamWorkspace').hidden = !isMatch;
    document.getElementById('sec-lobby').style.display = isMatch ? 'none' : 'block';
    document.querySelectorAll('.mobile-tab').forEach(el => { const on=el.classList.contains('tab-'+currentMobileTab);el.classList.toggle('active',on);el.setAttribute('aria-pressed',String(on)); });
    document.querySelectorAll('[data-arena-tab]').forEach(el => {const on=el.dataset.arenaTab===currentMobileTab;el.classList.toggle('qn-active',on);el.setAttribute('aria-pressed',String(on));});
    arenaRenderTeamNav();
}
function arenaNavigate(tab){
    arenaCloseMore(); switchMobileTab(tab); window.scrollTo({top:0,behavior:'instant'});
}
function arenaCloseMore(){const m=document.getElementById('arenaMoreMenu'); if(m)m.hidden=true;document.getElementById('arenaMoreBtn')?.setAttribute('aria-expanded','false');}
function arenaToggleMore(e){e.stopPropagation();const m=document.getElementById('arenaMoreMenu');m.hidden=!m.hidden;document.getElementById('arenaMoreBtn').setAttribute('aria-expanded',String(!m.hidden));}
document.addEventListener('click',e=>{if(!e.target.closest('#arenaMoreMenu,#arenaMoreBtn'))arenaCloseMore();});
function arenaOpenLive(){localStorage.setItem('live_nm_slot',String(db.activeMatch));window.location.href='live.html?nm='+db.activeMatch;}
async function arenaStartMatch(){if(!isAdmin())return;await arenaSyncQueue;if(arenaSyncFailed)return arenaSyncReady();if(!await arenaSyncRefresh())return showToast('Nu am putut verifica configurația online.');if(window._isLive){arenaOpenLive();return;}openStartMatch();}
function arenaResetPresence(){if(window._isLive){showToast('⚠️ Meciul este live.');return;}if(arenaAttendanceBusy||arenaMoveBusy)return;resetPrezenta();}
function arenaQuickTwoTeams(){if(!isAdmin()||window._isLive||arenaAttendanceBusy||arenaMoveBusy)return;if(db.nextMatch.confirmedIds.length<2){showToast('⚠️ Minim 2 jucători confirmați!');return;}formTeamsFromLobby();}
function arenaTeamLabel(k){return k==='active'?'Disponibili':k==='bench'&&teamFormat===2?'Bancă':teamNames[k]||k;}
function arenaTeamKeys(){return ['orange','green','bench',...(teamFormat===4?['white']:[]),'active'];}
function arenaRenderTeamNav(){
    const el=document.getElementById('arenaTeamNav'); if(!el)return;
    const keys=arenaTeamKeys();if(arenaTeamFilter!=='all'&&!keys.includes(arenaTeamFilter))arenaTeamFilter='all';
    el.replaceChildren(); ['all',...keys].forEach(k=>{const b=document.createElement('button');b.type='button';b.textContent=k==='all'?'Toate':arenaTeamLabel(k)+' · '+db.players.filter(p=>p.status===k&&!arenaIsFixedGK(p.id)).length;b.setAttribute('aria-pressed',String(arenaTeamFilter===k));b.onclick=()=>{arenaTeamFilter=k;arenaRenderTeamNav();};el.append(b);});
    ['orange','green','bench','white','active'].forEach(k=>{const col=document.getElementById('col-'+k);if(col){col.style.display=keys.includes(k)?'flex':'none';col.classList.toggle('arena-filtered-out',arenaTeamFilter!=='all'&&arenaTeamFilter!==k);}});
    document.getElementById('dashGrid')?.classList.toggle('arena-single-team',arenaTeamFilter!=='all');
}
function arenaSetPresenceFilter(s){arenaPresenceFilter=s;renderLobby();}
function arenaRenderPresenceSummary(nm,pending){
    const c=nm.confirmedIds.length,a=(nm.absentIds||[]).length;
    const el=document.getElementById('arenaPresenceSummary');if(el)el.innerHTML=[['confirmed',c,'Prezenți'],['absent',a,'Absenți'],['pending',pending,'Fără răspuns']].map(([key,n,label])=>`<div class="arena-kpi ${key}"><strong>${n}</strong><span>${label}</span></div>`).join('');
    document.getElementById('arenaTabCount').textContent=c;
    document.querySelectorAll('#arenaPresenceFilters button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.state===arenaPresenceFilter)));
}
function openMoveSheet(id){
    if(arenaIsFixedGK(id))return showToast('Portar fix: modifică selecția din Format.');
    if(!isAdmin()||arenaMoveBusy)return;if(window._isLive){showToast('⚠️ Meciul este live.');return;}
    const p=db.players.find(x=>x.id==id);if(!p)return;arenaMoveId=p.id;
    document.getElementById('moveSheetPlayerName').textContent=p.name;
    const el=document.getElementById('moveSheetOptions');el.replaceChildren();
    arenaTeamKeys().forEach(k=>{const b=document.createElement('button');b.type='button';b.className='move-opt';const dot=document.createElement('span');dot.className='move-opt-dot';dot.style.background=k==='active'?'#8793a1':k==='bench'&&teamFormat===2?'#547dcb':teamColors[k]||'#777';b.append(dot,document.createTextNode(arenaTeamLabel(k)+(p.status===k?' · curentă':'')));b.disabled=p.status===k;b.onclick=()=>arenaMovePlayer(k);el.append(b);});
    document.getElementById('moveSheetOverlay').style.display='flex';
}
function closeMoveSheet(){document.getElementById('moveSheetOverlay').style.display='none';arenaMoveId=null;}
async function arenaMovePlayer(k){await arenaMoveById(arenaMoveId,k);}
async function arenaMoveById(id,k){
    if(!isAdmin()||window._isLive||arenaMoveBusy||arenaAttendanceBusy||!arenaTeamKeys().includes(k)||!arenaSyncReady())return;
    if(arenaIsFixedGK(id))return showToast('Portar fix: modifică selecția din Format.');
    const p=db.players.find(x=>String(x.id)===String(id));if(!p||p.status===k)return;
    arenaMoveBusy=true;const old=p.status;closeMoveSheet();p.status=k;
    let statusSaved=false;
    try{const {error}=await sb.from('players').update({status:k}).eq('id',p.id);if(error)throw error;statusSaved=true;await arenaSyncBoard();showToast('✓ '+p.name+' → '+arenaTeamLabel(k));}
    catch(e){if(!statusSaved)p.status=old;showToast('⚠️ Mutarea nu a fost sincronizată: '+e.message);}
    finally{arenaMoveBusy=false;render();}
}
// Initialize mobile
// ── Undo Toast ──
let undoTimer = null;
function showUndoToast(msg, type, snapshot) {
    if (undoTimer) clearTimeout(undoTimer);
    const t = document.getElementById('toast');
    t.innerHTML = `${msg} <button onclick="undoMatch()" style="background:rgba(255,255,255,0.15);border:1px solid rgba(255,255,255,0.3);color:#3a2f1f;padding:2px 10px;border-radius:6px;margin-left:10px;font-size:0.78rem;cursor:pointer;font-family:'Rajdhani',sans-serif;font-weight:700;">↩ Undo</button>`;
    t.className = 'toast' + (type ? ' toast-'+type : '');
    t.style.pointerEvents = 'all';
    requestAnimationFrame(() => {
        t.classList.add('show');
        undoTimer = setTimeout(() => {
            t.classList.remove('show');
            t.style.pointerEvents = 'none';
            t.innerHTML = '';
            window._undoSnapshot = null;
        }, 8000);
    });
    window._undoSnapshot = snapshot;
}

async function undoMatch() {
    if (!window._undoSnapshot) return;
    const snap = window._undoSnapshot;
    window._undoSnapshot = null;
    clearTimeout(undoTimer);
    document.getElementById('toast').classList.remove('show');

    // Restore state
    db.players = snap.players;
    db.history = snap.history;
    db.nextMatch = snap.nextMatch;

    // Delete the last match from DB
    const lastH = db.history[0]; // after restore, old first is now accessible via snap
    if (snap.history.length < JSON.parse(localStorage.getItem('fb_club_v6') || '{}')?.history?.length) {
        // just re-save players and delete last history entry
    }
    try {
        // Delete last inserted match history
        const { data: lastMatches } = await sb.from('match_history').select('id').order('created_at', {ascending:false}).limit(1);
        if (lastMatches?.[0]) await sb.from('match_history').delete().eq('id', lastMatches[0].id);
        await Promise.all(db.players.map(p => dbUpdatePlayer(p)));
        await dbSaveNextMatch();
    } catch(e) { console.error('Undo DB error:', e); }

    await arenaDynamicRefresh();render();
    showToast('↩ Meci anulat!');
}

// ── Export echipe ca imagine ──
async function exportTeamsImage() {
    const o = db.players.filter(p=>p.status==='orange');
    const g = db.players.filter(p=>p.status==='green');
    if (!o.length && !g.length) { showToast('⚠️ Nu există jucători în echipe!'); return; }

    const canvas = document.createElement('canvas');
    canvas.width = 800; canvas.height = 440;
    const ctx = canvas.getContext('2d');

    // Background
    ctx.fillStyle = '#f7ecd9';
    ctx.fillRect(0, 0, 800, 440);

    // Title
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px Bebas Neue, sans-serif';
    ctx.letterSpacing = '4px';
    const title = document.getElementById('clubTitle')?.textContent || 'Arena Friends FC';
    ctx.fillText(title.toUpperCase(), 40, 50);

    ctx.font = '14px Rajdhani, sans-serif';
    ctx.fillStyle = '#555';
    ctx.fillText(new Date().toLocaleDateString('ro-RO'), 40, 72);

    // Orange team
    ctx.fillStyle = '#9c4f00';
    ctx.font = 'bold 18px Bebas Neue, sans-serif';
    ctx.fillText('🟠 ECHIPA PORTOCALIE', 40, 110);
    ctx.fillStyle = '#666';
    ctx.fillRect(40, 118, 340, 1);
    ctx.font = '15px Rajdhani, sans-serif';
    o.forEach((p,i) => {
        ctx.fillStyle = '#e0e0e0';
        ctx.fillText(`${i+1}. ${p.name}`, 40, 140 + i*26);
        ctx.fillStyle = '#8a6800';
        ctx.fillText(`⭐ ${getGeneralAvg(p).toFixed(1)}`, 300, 140 + i*26);
    });

    // Green team
    ctx.fillStyle = '#1b7a35';
    ctx.font = 'bold 18px Bebas Neue, sans-serif';
    ctx.fillText('🟢 ECHIPA VERDE', 420, 110);
    ctx.fillStyle = '#666';
    ctx.fillRect(420, 118, 340, 1);
    ctx.font = '15px Rajdhani, sans-serif';
    g.forEach((p,i) => {
        ctx.fillStyle = '#e0e0e0';
        ctx.fillText(`${i+1}. ${p.name}`, 420, 140 + i*26);
        ctx.fillStyle = '#8a6800';
        ctx.fillText(`⭐ ${getGeneralAvg(p).toFixed(1)}`, 680, 140 + i*26);
    });

    // Footer
    ctx.fillStyle = '#333';
    ctx.font = '12px Rajdhani, sans-serif';
    ctx.fillText('Arena Friends FC · Manager Fotbal 2026', 40, 420);

    // Download
    const link = document.createElement('a');
    link.download = `echipe_${new Date().toISOString().slice(0,10)}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('🖼️ Imagine descărcată!');
}

// ── Swipe support for mobile columns ──
function initSwipe() { /* Navigare explicită: fără schimbarea accidentală a tabului la swipe. */ }

function initMobile() {
    // Activă pe orice lățime acum (vezi nota din switchMobileTab) — pornim
    // mereu pe tab-ul "Meci Activ", consistent pe desktop și mobil.
    switchMobileTab(currentMobileTab || 'lobby');
}
window.addEventListener('resize', () => {
    // Păstrăm tab-ul curent la orice schimbare de lățime a ferestrei — nu
    // mai „resetăm” la desktop arătând totul simultan (vezi nota din
    // switchMobileTab/initMobile).
    switchMobileTab(currentMobileTab || 'lobby');
});

function moveTeamsToBench() {
    document.getElementById('balancePopup').classList.remove('show');
    const moved = db.players.filter(p => p.status === 'orange' || p.status === 'green');
    if (!moved.length) { showToast('⚠️ Nu sunt jucători în echipe!'); return; }
    moved.forEach(p => p.status = 'bench');
    render();
    Promise.all(moved.map(p => dbUpdatePlayer(p))).then(()=>arenaSyncBoard()).catch(e => showToast('⚠️ ' + e.message));
    showToast(`🔵 ${moved.length} jucători mutați pe bancă!`);
}

// ── Scenario (Draft) System ──────────────────────────────────────
let currentScenario = 1;
// teamFormat = 2 | 3 | 4 — sursa de adevăr pentru numărul de echipe active.
// threeTeamMode rămâne (derivat automat, = teamFormat>=3) pentru compatibilitate
// cu zecile de verificări existente în cod care testau boolean-ul vechi.
let teamFormat = 2;
let threeTeamMode = teamFormat >= 3;
let teamNames = { orange: 'Portocaliu', green: 'Verde', bench: 'Negru', white: 'Alb' };
// Curăță orice resturi vechi din localStorage care ar putea cauza inconsecvențe de culoare
['team_name_orange','team_name_green','team_name_bench','team_name_white','team_color_orange','team_color_green','team_color_bench','team_color_white'].forEach(k => localStorage.removeItem(k));
let teamColors = { orange: '#9c4f00', green: '#1b7a35', bench: '#111111', white: '#e0e0e0' };

const TEAM_COLOR_PALETTE = ['#9c4f00', '#1b7a35', '#111111', '#e0e0e0'];
const COLOR_NAMES_IDX = {
    '#9c4f00': 'PORTOCALIU',
    '#1b7a35': 'VERDE',
    '#111111': 'NEGRU',
};
// Toate cele 3 culori standard sunt suficient de întunecate — text alb mereu
function getContrastColorIdx(hex) { return '#ffffff'; }
function colorToNameIdx(hex) {
    if (!hex) return 'ECHIPA';
    const direct = COLOR_NAMES_IDX[hex.toLowerCase()];
    if (direct) return direct;
    let best = null, bestD = Infinity;
    Object.entries(COLOR_NAMES_IDX).forEach(([h,n]) => {
        const dr=parseInt(h.slice(1,3),16)-parseInt(hex.slice(1,3),16);
        const dg=parseInt(h.slice(3,5),16)-parseInt(hex.slice(3,5),16);
        const db=parseInt(h.slice(5,7),16)-parseInt(hex.slice(5,7),16);
        const d=dr*dr+dg*dg+db*db;
        if(d<bestD){bestD=d;best=n;}
    });
    return best||hex;
}
// ── Determină câștigătorul din scor (nu din string winner care se schimbă) ──
// ── Determină câștigătorul — folosim winner string (cel mai robust) ──
// getWinnerSideFromScore e păstrat pentru compatibilitate vizuală (culori badge)
// DAR nu mai e folosit pentru logica de W/L a jucătorilor!
function getWinnerSideFromScore(h) {
    // Dacă avem winner string, folosim asta (cel mai corect)
    const w = (h.winner||'').toLowerCase().trim();
    if (!w || w === 'egal') return 'draw';
    if (w.includes('portocaliu') || w.includes('orange')) return 'orange';
    if (w.includes('verde') || w.includes('green')) return 'green';
    if (w.includes('negru') || w.includes('black')) return 'black';
    // Fallback: parsare scor (funcționează corect DOAR pentru orange vs green direct)
    const parts = (h.score||'').split(':').map(s => parseInt(s.trim()));
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        if (parts[0] > parts[1]) return 'orange';
        if (parts[1] > parts[0]) return 'green';
        return 'draw';
    }
    return null;
}

// playerWonMatch → definit în smart-rating.js

function applyTeamColors() {
    document.documentElement.style.setProperty('--orange', teamColors.orange);
    document.documentElement.style.setProperty('--green',  teamColors.green);
    const bHex = teamColors.bench || '#111111';
    const wHex = teamColors.white || '#e0e0e0';
    document.documentElement.style.setProperty('--bench-col', bHex);
    document.documentElement.style.setProperty('--bench-text', getContrastColorIdx(bHex));
    document.documentElement.style.setProperty('--white-col', wHex);
    document.documentElement.style.setProperty('--white-text', getContrastColorIdx(wHex));
    // Column headers — override hardcoded gradient with team color + contrast text
    const oHd = document.querySelector('#col-orange .col-header');
    const gHd = document.querySelector('#col-green  .col-header');
    const bHd = document.querySelector('#col-bench  .col-header');
    const wHd = document.querySelector('#col-white  .col-header');
    if (oHd) { oHd.style.background = teamColors.orange; oHd.style.color = getContrastColorIdx(teamColors.orange); }
    if (gHd) { gHd.style.background = teamColors.green;  gHd.style.color = getContrastColorIdx(teamColors.green); }
    if (bHd && threeTeamMode) { bHd.style.background = bHex; bHd.style.color = getContrastColorIdx(bHex); }
    if (wHd && teamFormat===4) { wHd.style.background = wHex; wHd.style.color = getContrastColorIdx(wHex); }
    // Title contrast
    const tO = document.getElementById('titleOrange');
    const tG = document.getElementById('titleGreen');
    const tB = document.getElementById('titleBench');
    const tW = document.getElementById('titleWhite');
    if (tO) tO.style.color = getContrastColorIdx(teamColors.orange);
    if (tG) tG.style.color = getContrastColorIdx(teamColors.green);
    if (tB && threeTeamMode) tB.style.color = getContrastColorIdx(bHex);
    if (tW && teamFormat===4) tW.style.color = getContrastColorIdx(wHex);
}

async function loadTeamConfigs() {
    // Numele/culorile sunt FIXE — PORTOCALIU/VERDE/NEGRU/ALB. Nu se mai citesc din DB.
    teamColors = { orange: '#9c4f00', green: '#1b7a35', bench: '#111111', white: '#e0e0e0' };
    teamNames  = { orange: 'Portocaliu', green: 'Verde', bench: 'Negru', white: 'Alb' };
    applyTeamColors();
    renderTeamTitles();
}

async function saveTeamConfigs() {
    // No-op: identitatea echipelor nu mai e editabilă/salvabilă.
}
let scenarios = {1:null, 2:null, 3:null};

// ── Jucătorii eligibili = confirmați pentru meciul activ ──────────
function getEligiblePlayers(){
    const confirmed = db.nextMatch?.confirmedIds || [];
    if(confirmed.length > 0){
        return db.players.filter(p => confirmed.some(id=>String(id)===String(p.id)));
    }
    // Fallback: jucători bench/orange/green (activi în dashboard)
    return db.players.filter(p => ['bench','orange','green','white'].includes(p.status));
}

// Copiază în clipboard lista alfabetică a jucătorilor confirmați/activi,
// FĂRĂ nicio referire la echipă (Portocaliu/Verde/Bancă) — utilă pentru
// a trimite rapid „cine vine" într-un grup, fără să dai spoiler la echipe.
function copyConfirmedPresence(){
    const players = getEligiblePlayers();
    if(!players.length){ showToast('⚠️ Niciun jucător confirmat momentan!'); return; }
    const sortedNames = [...players].map(p=>p.name).sort((a,b)=>a.localeCompare(b,'ro'));
    const text = sortedNames.map((n,i)=>`${i+1}. ${n}`).join('\n');
    navigator.clipboard.writeText(text).then(()=>{
        showToast(`✅ Copiat! ${sortedNames.length} jucători confirmați (ordine alfabetică).`);
    }).catch(()=>{
        showToast('⚠️ Nu am putut copia în clipboard — verifică permisiunile browserului.');
    });
}

function snapshotTeams(){
    return {
        orange: db.players.filter(p=>p.status==='orange').map(p=>p.name),
        green:  db.players.filter(p=>p.status==='green').map(p=>p.name)
    };
}

function applyScenario(sc){
    if(!sc) return;
    sc={...sc,orange:identityTeam(sc.orange),green:identityTeam(sc.green)};
    // Only move eligible players — don't touch others
    const eligible = getEligiblePlayers().map(p=>p.name);
    db.players.forEach(p=>{
        if(!eligible.includes(p.name)) return; // skip non-eligible
        if(sc.orange.includes(p.name))      p.status='orange';
        else if(sc.green.includes(p.name))  p.status='green';
        else                                p.status='bench';
    });
    render();
}

function switchScenario(n){
    currentScenario = n;
    [1,2,3].forEach(i=>{
        const btn = document.getElementById('scBtn'+i);
        if(!btn) return;
        btn.classList.toggle('active', i===n);
        btn.classList.toggle('saved', !!scenarios[i]);
    });
    if(scenarios[n]){
        applyScenario(scenarios[n]);
        arenaSyncBoard().catch(e=>showToast('Scenariu nesalvat: '+e.message));
        showToast('📋 Scenariu '+n+' încărcat');
    } else {
        showToast('📋 Scenariu '+n+' gol — aranjează echipele și salvează');
    }
    updateScenarioBadge();
}

function updateScenarioBadge(){
    // Show eligible count in popup title
    const el = document.querySelector('.balance-popup-title');
    if(!el) return;
    const eligible = getEligiblePlayers();
    const hasCon = (db.nextMatch?.confirmedIds||[]).length > 0;
    el.innerHTML = '⚖️ Echipe: Balans &amp; Instrumente'+(hasCon?` <span style="font-size:.55rem;color:#1b7a43;font-family:'Rajdhani',sans-serif;">(${eligible.length} confirmați)</span>`:'');
}

async function resetScenarios(){
    scenarios = {1:null, 2:null, 3:null};
    currentScenario = 1;
    [1,2,3].forEach(i=>{
        const btn=document.getElementById('scBtn'+i);
        if(btn){ btn.classList.remove('saved'); btn.classList.toggle('active', i===1); btn.textContent='S'+i; }
    });
    try{ await sb.from('match_scenarios').delete().neq('scenario_id',0); }catch(e){}
    showToast('🗑️ Scenarii resetate!');
}

async function saveScenario(){
    const sc = snapshotTeams();
    if(!sc.orange.length && !sc.green.length){
        showToast('⚠️ Nu există jucători în echipe!'); return;
    }
    scenarios[currentScenario] = sc;
    try{
        await sb.from('match_scenarios').upsert({
            scenario_id: currentScenario,
            orange_players: sc.orange,
            green_players:  sc.green,
            updated_at: new Date().toISOString()
        }, {onConflict:'scenario_id'});
    }catch(e){ showToast('⚠️ '+e.message); return; }
    const btn = document.getElementById('scBtn'+currentScenario);
    if(btn){ btn.classList.add('saved'); btn.textContent='S'+currentScenario+' ✓'; }
    showToast('✅ Scenariu '+currentScenario+' salvat!');
}

async function loadScenarios(){
    try{
        const {data} = await sb.from('match_scenarios').select('*').order('scenario_id');
        if(data && data.length){
            data.forEach(row=>{
                scenarios[row.scenario_id]={orange:row.orange_players||[],green:row.green_players||[]};
            });
            [1,2,3].forEach(i=>{
                const btn=document.getElementById('scBtn'+i);
                if(btn&&scenarios[i]){btn.classList.add('saved');btn.textContent='S'+i+' \u2713';}
            });
        }
    }catch(e){ console.warn('scenario load:', e.message); }
}

// ── Realtime pentru scenarii ──────────────────────────────────────
function setupScenariosRealtime(){
    sb.channel('match_scenarios_rt')
        .on('postgres_changes',{event:'*',schema:'public',table:'match_scenarios'}, async ()=>{
            // Reload scenarios from DB when another client saves
            const{data}=await sb.from('match_scenarios').select('*').order('scenario_id');
            scenarios={1:null,2:null,3:null};
            [1,2,3].forEach(i=>{
                const btn=document.getElementById('scBtn'+i);
                if(btn){btn.classList.remove('saved');btn.textContent='S'+i;btn.classList.toggle('active',i===currentScenario);}
            });
            (data||[]).forEach(row=>{
                scenarios[row.scenario_id]={orange:row.orange_players||[],green:row.green_players||[]};
                const btn=document.getElementById('scBtn'+row.scenario_id);
                if(btn){btn.classList.add('saved');btn.textContent='S'+row.scenario_id+' \u2713';}
            });
        })
        .subscribe();
}

function openVoteTeamsLink(){
    document.getElementById('balancePopup').classList.remove('show');
    const hasSaved = Object.values(scenarios).some(s=>s!==null);
    if(!hasSaved){ showToast('⚠️ Salvează cel puțin un scenariu mai întâi!'); return; }
    window.open('vote-teams.html','_blank');
}


// La meciuri de 10 la 10, echilibrarea pe rating nu mai e suficientă — contează
// și să nu ajungi cu toți fundașii/atacanții într-o singură echipă. Această
// rafinare încearcă swap-uri care reduc diferența de posturi (GK/DEF/MID/FWD)
// dintre echipe, atâta timp cât nu strică prea mult echilibrul de rating deja
// obținut în refineTeamSplit().
function refinePositionBalance(oArr, gArr, getRating) {
    const groups = ['GK','DEF','MID','FWD'];
    const countBy = (arr) => {
        const c = {GK:0,DEF:0,MID:0,FWD:0};
        arr.forEach(p => { const g = getPlayerPrimaryGroup(p); if (g && c[g] !== undefined) c[g]++; });
        return c;
    };
    const imbalance = (oC,gC) => groups.reduce((s,g) => s + Math.abs(oC[g]-gC[g]), 0);

    let oSum = oArr.reduce((s,p) => s + getRating(p), 0);
    let gSum = gArr.reduce((s,p) => s + getRating(p), 0);

    let iterations = 0, improved = true;
    while (improved && iterations < 40) {
        improved = false;
        iterations++;
        const oC = countBy(oArr), gC = countBy(gArr);
        const curImb = imbalance(oC, gC);
        if (curImb <= 1) break; // deja suficient de echilibrat pe posturi (diferență ≤1 per post)

        let bestI = -1, bestJ = -1, bestImb = curImb;
        for (let i = 0; i < oArr.length; i++) {
            for (let j = 0; j < gArr.length; j++) {
                const giGroup = getPlayerPrimaryGroup(oArr[i]);
                const gjGroup = getPlayerPrimaryGroup(gArr[j]);
                if (giGroup === gjGroup) continue; // fără efect pe distribuția de posturi

                const rO = getRating(oArr[i]), rG = getRating(gArr[j]);
                const newOSum = oSum - rO + rG, newGSum = gSum - rG + rO;
                // Nu lăsăm rating-ul să se strice semnificativ doar ca să echilibrăm posturile
                if (Math.abs(newOSum - newGSum) > Math.abs(oSum - gSum) + 0.6) continue;

                const testOC = {...oC}, testGC = {...gC};
                if (giGroup) { testOC[giGroup]--; testGC[giGroup]++; }
                if (gjGroup) { testGC[gjGroup]--; testOC[gjGroup]++; }
                const newImb = imbalance(testOC, testGC);
                if (newImb < bestImb) { bestImb = newImb; bestI = i; bestJ = j; }
            }
        }

        if (bestI >= 0) {
            const pO = oArr[bestI], pG = gArr[bestJ];
            oArr[bestI] = pG; pG.status = 'orange';
            gArr[bestJ] = pO; pO.status = 'green';
            oSum = oSum - getRating(pO) + getRating(pG);
            gSum = gSum - getRating(pG) + getRating(pO);
            improved = true;
        }
    }
}

// Întreabă pe ce format se joacă înainte de a echilibra (Smart / Rating General) —
// la 10 la 10 aplicăm și rafinarea pe posturi, la 6/7 la 7 nu (nu are sens).
// ── Unified balancing: preview only until explicit application ──
let arenaBalanceDraft=null;
function arenaBalanceSlots(){return ['orange','green','bench','white'].slice(0,teamFormat);}
function arenaBalanceOptions(){return {chemistry:arenaInsightChemistry(),weights:{...arenaBalanceWeights},locks:Object.fromEntries(Object.entries(arenaConstraints().locks).filter(([id])=>!arenaIsFixedGK(id))),fixedKeepers:arenaFixedGKOn()};}
function arenaBalancePlayers(){
    const nm=db.nextMatch||{};
    const confirmed=new Set((nm.confirmedIds||[]).map(String));
    const absent=new Set((nm.absentIds||[]).map(String));
    return db.players.filter(p=>!arenaIsFixedGK(p.id)&&arenaV6GuestVisible(p)&&!absent.has(String(p.id))&&(confirmed.size||nm.date?confirmed.has(String(p.id)):arenaBalanceSlots().includes(p.status)||p.status==='bench'));
}
function arenaBalanceFingerprint(){return JSON.stringify([db.activeMatch,db.nextMatch?.date,db.nextMatch?.time,teamFormat,arenaFixedGKConfig(),arenaBalancePlayers().map(p=>String(p.id)).sort(),db.players.map(p=>[p.id,p.status,p.name,p.manualAttrs,p.positionPrimary,p.positionSecondary,p.role,p.playstyles,p.dynamicRating]),arenaBalanceOptions(),arenaConstraints().form]);}
function arenaBalanceSnapshot(){
    const eligible=new Set(arenaBalancePlayers().map(p=>String(p.id))),form=arenaConstraints().form;
    const players=db.players.map(p=>{const card=eaGetPlayerCard(p),rawGroup=getPlayerPrimaryGroup(p),fieldGK=arenaFixedGKOn()&&rawGroup==='GK'&&!arenaIsFixedGK(p.id),group=fieldGK?'MID':rawGroup,adj=Number(form[p.id])||0,attrs={...(fieldGK?eaComputeOutfieldAttributes(p):card.attrs),...(group==='GK'?{}:arenaExtraAttrs(p))};if(group!=='GK')for(const k of ['PAC','STA','WRK'])attrs[k]=Math.max(1,Math.min(99,attrs[k]+adj));return {id:p.id,name:p.name,group,rating:fieldGK?arenaDynamicEffective(eaComputeBaseOVR({...p,positionPrimary:'CM'}).ovr,card.dynamicRating):card.effectiveOVR,attrs,playstyles:getPlayerPlaystyles(p),status:p.status,position:getPlayerPrimaryPos(p),secondary:p.positionSecondary,confidence:arenaV6Confidence(p)};});
    const ranked=players.filter(p=>eligible.has(String(p.id))&&p.group!=='GK').sort((a,b)=>b.rating-a.rating||String(a.id).localeCompare(String(b.id)));ranked.forEach((p,i)=>p.tier=Math.min(3,Math.floor(i*4/ranked.length)));
    const pairs={};for(const item of groupHistoryForDisplay(db.history).slice(0,8)){const seen=new Set();for(const h of item.rows)for(const names of [h.orangePlayers,h.greenPlayers,h.blackPlayers]){const ids=[...new Set((names||[]).map(n=>identityPlayer(n)?.id).filter(x=>x!=null))];for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)seen.add(ArenaBalance.key(ids[i],ids[j]));}for(const k of seen)pairs[k]=(pairs[k]||0)+1;}
    return {players,pairs};
}
function arenaBalanceCurrent(snap=arenaBalanceSnapshot()){return arenaBalanceSlots().map(k=>snap.players.filter(p=>p.status===k&&!arenaIsFixedGK(p.id)));}
function arenaBalanceLabel(q){return q.empty?'Echipe incomplete':q.score>=85?'Foarte echilibrate':q.score>=70?'Echilibrate':q.score>=50?'Pot fi îmbunătățite':'Dezechilibrate';}
function arenaBalanceText(q){return `Δ OVR ${q.ratingGap.toFixed(1)} · Δ PAC ${q.paceGap.toFixed(1)} · ${q.stats.map(t=>t.n).join(' / ')} juc.`;}
function arenaBalanceDetails(el,teams,q,showNames=false){
    el.replaceChildren();const info=document.createElement('div');info.className='ab-detail-summary';info.textContent=`${arenaBalanceLabel(q)} · ${q.score}/100`;el.append(info);
    const table=document.createElement('div');table.className='ab-team-grid';teams.forEach((t,i)=>{const a=q.stats[i],k=arenaBalanceSlots()[i],box=document.createElement('div');box.className='ab-team';const head=document.createElement('strong');head.textContent=teamNames[k]||k;const sub=document.createElement('span');sub.textContent=`${a.n} juc. · OVR ${a.n?a.ovr.toFixed(1):'—'}`;const roles=document.createElement('small');roles.textContent=`GK ${a.roles.GK} · DEF ${a.roles.DEF} · MID ${a.roles.MID} · FWD ${a.roles.FWD}`;const pace=document.createElement('small');pace.textContent=`PAC ${a.pace===null?'—':a.pace.toFixed(1)} · Rapizi ${a.fast} · B2B ${a.boxToBox}`;box.append(head,sub,roles,pace);const extra=document.createElement('small');extra.textContent='STA / WRK / IQ / TMW: '+a.caps.slice(0,4).map(x=>x==null?'—':Math.round(x)).join(' / ');box.append(extra);const tactical=document.createElement('small');tactical.textContent='Atac / Apărare / Construcție: '+a.caps.slice(4).map(x=>x==null?'—':Math.round(x)).join(' / ')+' · S/A/B/C '+a.tiers.join('/');box.append(tactical);if(showNames){const list=document.createElement('ul');t.forEach(p=>{const li=document.createElement('li');li.textContent=`${p.name} · ${p.rating}${p.group==='GK'?' · GK':' · PAC '+(p.attrs.PAC??40)}${p.playstyles.includes('box_to_box')?' · B2B':''}`;list.append(li);});box.append(list);}table.append(box);});el.append(table);
    arenaV6TacticalDetails(el,teams,q);const notes=document.createElement('div');notes.className='ab-notes';const rows=[`Diferență maximă OVR: ${q.ratingGap.toFixed(1)}`,`Decalaj mediu atribute de câmp: ${q.attrGap.toFixed(1)}`,`Decalaj atribute portari: ${q.keeperGap.toFixed(1)}`,`Decalaj PAC: ${q.paceGap.toFixed(1)} · jucători cu PAC ≥ 80: ${q.stats.map(t=>t.fast).join(" / ")}`,`Decalaj mobilitate estimată: ${q.mobilityGap.toFixed(1)} · Box-to-box: ${q.stats.map(t=>t.boxToBox).join(" / ")}`,`Dezechilibru PlayStyles (indice): ${q.styleGap.toFixed(1)}`,`Decalaj capacități colective: ${q.collectiveGap.toFixed(1)} · roluri-cheie lipsă: ${q.coverageGap}`,`Diferență dependență de lider: ${q.relianceGap.toFixed(1)}`];if(arenaFixedGKOn())rows.push('Portari ficși: excluși din echilibrarea echipelor de câmp.');else if(q.missingGK)rows.push(q.gkTotal<teams.length?'Nu sunt suficienți portari principali pentru toate echipele.':'Există echipe fără portar principal.');if(q.sizeGap>1)rows.push('Numărul jucătorilor diferă cu mai mult de unul.');rows.forEach(x=>{const line=document.createElement('div');line.textContent=x;notes.append(line);});el.append(notes);
}
function askFormatThenBalance(mode){return doBalance(mode);}
let arenaV5Generating=false;
async function doBalance(mode='smart'){
    if(arenaV5Generating)return;
    if(!isAdmin()||window._isLive||arenaAttendanceBusy||arenaMoveBusy)return showToast('⚠️ Echipele nu pot fi modificate acum.');
    if(!arenaFixedGKValidate()||!arenaSyncReady())return;if(!await arenaDynamicRefresh())return;const eligible=arenaBalancePlayers();if(eligible.length<teamFormat)return showToast(`⚠️ Minim ${teamFormat} jucători eligibili.`);
    const select=document.getElementById('arenaBalanceMode');if(select){if(mode)select.value=mode==='general'?'smart':mode;mode=select.value||'smart';}
    if(mode!== (db.nextMatch.planning?.mode||'smart')){try{await arenaSyncWrite({mode});}catch(e){return showToast(e.message);}}
    const snap=arenaBalanceSnapshot(),ids=new Set(eligible.map(p=>String(p.id))),pool=snap.players.filter(p=>ids.has(String(p.id)));
    const count=teamFormat,fp=arenaBalanceFingerprint(),btn=document.querySelector('.ab-actions .ab-primary');arenaV5Generating=true;if(btn){btn.disabled=true;btn.textContent='Se generează…';}
    try{const current=arenaBalanceCurrent(snap),opts=arenaBalanceOptions(),modes=[['General',mode],['Fizic','physical'],['Tactic','tactical']];
    const variants=await arenaGenerateVariants(pool,count,snap.pairs,{...opts,deep:mode==='deep'},mode==='deep'?[['Căutare aprofundată','smart']]:modes);
    if(fp!==arenaBalanceFingerprint()||!isAdmin()||window._isLive)return showToast('⚠️ Lotul s-a schimbat. Generează din nou.');
    arenaShowVariants(variants,ArenaBalance.evaluate(current,snap.pairs,opts),mode);}catch(e){showToast('⚠️ '+e.message);}finally{arenaV5Generating=false;if(btn){btn.disabled=false;btn.textContent='Generează';}}
}
function arenaBalanceClose(){document.getElementById('arenaBalanceDialog')?.close();arenaBalanceDraft=null;}
async function arenaBalanceApply(){
    const draft=arenaBalanceDraft;if(!draft||!isAdmin()||window._isLive||arenaAttendanceBusy||arenaMoveBusy||!arenaSyncReady())return;
    if(draft.fingerprint!==arenaBalanceFingerprint()){arenaBalanceClose();return showToast('⚠️ Lotul sau setările s-au schimbat. Generează din nou.');}
    const assigned=new Map();draft.teams.forEach((t,i)=>t.forEach(p=>assigned.set(String(p.id),arenaBalanceSlots()[i])));
    for(const [id,idx] of Object.entries(arenaConstraints().locks)){if(assigned.has(id)&&assigned.get(id)!==arenaBalanceSlots()[idx])return showToast('⚠️ Propunerea nu respectă blocările.');}
    const previous=db.players.map(p=>[p,p.status]);const changed=db.players.filter(p=>p.status!==(assigned.get(String(p.id))||'active'));
    const oldTeams=db.nextMatch.teams;arenaMoveBusy=true;const btn=document.getElementById('arenaBalanceApply');btn.disabled=true;
    try{
        changed.forEach(p=>p.status=assigned.get(String(p.id))||'active');
        // Update only status; never overwrite wins, rating, history or player identity.
        for(const status of [...arenaBalanceSlots(),'active']){const ids=changed.filter(p=>p.status===status).map(p=>p.id);if(ids.length){const {error}=await sb.from('players').update({status}).in('id',ids);if(error)throw error;}}
        db.nextMatch.teams=snapshotBoard();await arenaSyncBoard();arenaRecordApplied(draft);await arenaV6ArchiveApplied(draft);arenaBalanceClose();render();showToast('✓ Echipe aplicate · '+draft.quality.score+'/100');
    }catch(e){previous.forEach(([p,s])=>p.status=s);db.nextMatch.teams=oldTeams;arenaBalanceClose();try{await loadAll();}catch(_){}render();showToast('⚠️ Salvarea nu a fost completă. Verifică echipele: '+e.message);}
    finally{arenaMoveBusy=false;btn.disabled=false;}
}
function renderLiveBalanceQuality(){
    const el=document.getElementById('liveBalanceQuality');if(!el)return;
    const snap=arenaBalanceSnapshot(),teams=arenaBalanceCurrent(snap),q=ArenaBalance.evaluate(teams,snap.pairs,arenaBalanceOptions());
    const any=teams.some(t=>t.length);el.style.display='flex';
    const eligible=arenaBalancePlayers(),assigned=new Set(teams.flat().map(p=>String(p.id))),unassigned=eligible.filter(p=>!assigned.has(String(p.id))).length;
    document.getElementById('arenaBalanceScore').textContent=any&&!q.empty&&!unassigned?q.score+'/100':'—';
    document.getElementById('arenaBalanceScore').dataset.level=q.score>=85?'good':q.score>=70?'medium':'low';
    document.getElementById('arenaBalanceStatus').textContent=any?(unassigned?`${unassigned} jucători încă nealocați`:arenaBalanceLabel(q)):'Așteaptă formarea echipelor';
    document.getElementById('arenaBalanceMeta').textContent=any?arenaBalanceText(q):`${arenaBalancePlayers().length} jucători eligibili · ${teamFormat} echipe`;
    const details=document.getElementById('balanceReportWrap');if(details?.open)arenaBalanceDetails(document.getElementById('balanceReport'),teams,q);
}

// Căutare locală: încearcă să reducă decalajul de rating dintre cele două echipe
// prin schimbarea unor perechi de jucători (unul din fiecare echipă), atâta timp
// cât schimbarea nu crește numărul de perechi cu "anti-sinergie" din aceeași echipă.
// Mutează direct p.status pe obiectele din oArr/gArr (aceleași referințe ca în `active`).
// ── Al treilea pas de rafinare, DOAR la Smart Balans: reduce diferența dintre
// mediile de atribute EA (PAC/SHO/PAS/DRI/DEF/PHY) ale celor două echipe —
// ca să nu ajungă, de ex., toți pasatorii de elită într-o singură echipă
// chiar dacă suma totală de rating e deja egală. Portarii sunt excluși din
// calcul (atribute complet diferite: DIV/HAN/KIC/REF/POS/SPD).
// Acceptă un swap DOAR dacă nu strică diferența de rating mai mult decât o
// marjă mică (RATING_TOLERANCE) și nu crește numărul de perechi problematice
// (anti-sinergie + nemesis) — rating-ul și chimia rămân prioritare.
function getOutfieldAttrs(p){
    const r = eaComputeBaseOVR(p);
    return r.isGk ? null : r.attrs;
}
function teamAttrAvgs(team){
    const outfield = team.map(getOutfieldAttrs).filter(Boolean);
    const avgs = {};
    EA_ATTR_KEYS.forEach(k => { avgs[k] = outfield.length ? outfield.reduce((s,a)=>s+a[k],0)/outfield.length : 0; });
    return avgs;
}
function attrImbalanceScore(oArr, gArr){
    const oA = teamAttrAvgs(oArr), gA = teamAttrAvgs(gArr);
    return EA_ATTR_KEYS.reduce((s,k) => s + Math.abs(oA[k]-gA[k]), 0);
}
function refineAttributeBalance(oArr, gArr, getRating) {
    const RATING_TOLERANCE = 0.5;
    let oSum = oArr.reduce((s,p)=>s+getRating(p),0);
    let gSum = gArr.reduce((s,p)=>s+getRating(p),0);
    const ratingGapBaseline = Math.abs(oSum - gSum);
    const badBaseline = () => countBadPairsInTeam(oArr) + countBadPairsInTeam(gArr);

    let bestImb = attrImbalanceScore(oArr, gArr);
    let iterations = 0, improved = true;
    while (improved && iterations < 40) {
        improved = false; iterations++;
        let bestGain = 1; // prag minim de câștig (sumă diferențe atribute, scală 1-99)
        let bestI = -1, bestJ = -1;
        const badBefore = badBaseline();

        for (let i = 0; i < oArr.length; i++) {
            for (let j = 0; j < gArr.length; j++) {
                const swappedO = oArr.slice(); swappedO[i] = gArr[j];
                const swappedG = gArr.slice(); swappedG[j] = oArr[i];
                const newImb = attrImbalanceScore(swappedO, swappedG);
                const gain = bestImb - newImb;
                if (gain <= bestGain) continue;

                const rO = getRating(oArr[i]), rG = getRating(gArr[j]);
                const newGap = Math.abs((oSum - rO + rG) - (gSum - rG + rO));
                if (newGap > ratingGapBaseline + RATING_TOLERANCE) continue;

                const badAfter = countBadPairsInTeam(swappedO) + countBadPairsInTeam(swappedG);
                if (badAfter > badBefore) continue;

                bestGain = gain; bestI = i; bestJ = j;
            }
        }

        if (bestI >= 0) {
            const pO = oArr[bestI], pG = gArr[bestJ];
            oArr[bestI] = pG; pG.status = 'orange';
            gArr[bestJ] = pO; pO.status = 'green';
            oSum = oSum - getRating(pO) + getRating(pG);
            gSum = gSum - getRating(pG) + getRating(pO);
            bestImb = attrImbalanceScore(oArr, gArr);
            improved = true;
        }
    }
}

function refineTeamSplit(oArr, gArr, getRating) {
    let oSum = oArr.reduce((s,p) => s + getRating(p), 0);
    let gSum = gArr.reduce((s,p) => s + getRating(p), 0);
    const antiBaseline = () => countBadPairsInTeam(oArr) + countBadPairsInTeam(gArr);

    let iterations = 0;
    let improved = true;
    while (improved && iterations < 60) {
        improved = false;
        iterations++;
        let bestGain = 0.05; // prag minim ca să nu oscilăm pe zecimale nesemnificative
        let bestI = -1, bestJ = -1;
        const antiBefore = antiBaseline();

        for (let i = 0; i < oArr.length; i++) {
            for (let j = 0; j < gArr.length; j++) {
                const rO = getRating(oArr[i]), rG = getRating(gArr[j]);
                const newOSum = oSum - rO + rG;
                const newGSum = gSum - rG + rO;
                const gainGap = Math.abs(oSum - gSum) - Math.abs(newOSum - newGSum);
                if (gainGap <= bestGain) continue;

                const swappedO = oArr.slice(); swappedO[i] = gArr[j];
                const swappedG = gArr.slice(); swappedG[j] = oArr[i];
                const antiAfter = countBadPairsInTeam(swappedO) + countBadPairsInTeam(swappedG);
                if (antiAfter > antiBefore) continue; // nu acceptăm swap-uri care strică sinergia

                bestGain = gainGap; bestI = i; bestJ = j;
            }
        }

        if (bestI >= 0) {
            const pO = oArr[bestI], pG = gArr[bestJ];
            oArr[bestI] = pG; pG.status = 'orange';
            gArr[bestJ] = pO; pO.status = 'green';
            oSum = oSum - getRating(pO) + getRating(pG);
            gSum = gSum - getRating(pG) + getRating(pO);
            improved = true;
        }
    }
}

function _showImbalanceAlert(report) {
    // Show detailed balance report in popup
    if (report) {
        const wrap = document.getElementById('balanceReportWrap');
        const el   = document.getElementById('balanceReport');
        if (wrap && el) { el.innerHTML = report; wrap.style.display = 'block'; }
    }

    // #5 Detectare dezechilibru — alertă dacă cineva are streak W≥3
    const imb = detectImbalancedPlayers();
    if (imb.length) {
        const names = imb.map(x => `${x.p.name} (${x.streak}W)`).join(', ');
        setTimeout(() => showToast(`⚠️ Jucători dominanți: ${names} — consideră rebalansare!`), 1200);
    }
    // Anti-synergy info
    if (_antiSynergyPairs.length) {
        const oPlayers = db.players.filter(p=>p.status==='orange');
        const gPlayers = db.players.filter(p=>p.status==='green');
        const oBadPairs = countAntiSynergyInTeam(oPlayers);
        const gBadPairs = countAntiSynergyInTeam(gPlayers);
        if (oBadPairs + gBadPairs > 0) {
            setTimeout(() => showToast(`🔴 ${oBadPairs+gBadPairs} pereche(i) cu anti-sinergie în aceeași echipă`), 2400);
        }
    }
}

// Scor unificat 0-100 de calitate a echilibrării, afișat ÎNAINTE ca admin-ul
// să blocheze echipele — combină diferența de rating, perechile problematice
// (anti-sinergie + nemesis ca și coechipieri) și bonusurile (sinergie bună
// păstrată împreună, nemesis ajunse adversare — doar în Mod Rivalitate).
// Badge PERMANENT vizibil (nu doar după ce apeși un mod de echilibrare) —
// recalculează scorul de calitate din echipele ACTUALE de pe ecran, oricând
// se schimbă ceva (drag&drop manual, editare status, sau după rulare de
// algoritm). Apelat din render() — deci "live" înseamnă literal la fiecare
// re-desenare a dashboard-ului. Nu recalculează _antiSynergyPairs/_nemesisPairs
// (scumpe, O(jucători²×istoric)) — alea se refac doar la load și după
// recalculateAllPlayerStats(), pentru că nu se schimbă la o simplă mutare
// de jucător dintr-o echipă în alta.
function computeBalanceQualityScore(oArr, gArr, bArr){
    const teams = (bArr && bArr.length) ? [oArr, gArr, bArr] : [oArr, gArr];
    const nonEmpty = teams.filter(t => t.length);
    const avgs = nonEmpty.map(t => t.reduce((s,p)=>s+getSmartRating(p),0)/t.length);
    const maxDiff = avgs.length>1 ? Math.max(...avgs)-Math.min(...avgs) : 0;
    // Scor de bază din diferența de rating (scală OVR 1-99) — tolerant, pentru
    // că la 8-10 jucători/echipă chiar și câteva puncte diferență sunt normale.
    // Plafonat la minim 30 ca să nu se prăbușească doar din rating-ul brut.
    const diffScore = Math.max(30, 100 - maxDiff*6);

    let antiCount = 0, nemTeammateCount = 0, goodSynCount = 0;
    teams.forEach(t=>{
        antiCount += countAntiSynergyInTeam(t);
        nemTeammateCount += countNemesisAsTeammates(t);
        for (let i=0;i<t.length;i++) for (let j=i+1;j<t.length;j++)
            if (getSynergyScore(t[i].name, t[j].name) > 0.65) goodSynCount++;
    });
    let nemOpponentCount = 0;
    for (let i=0;i<teams.length;i++) for (let j=i+1;j<teams.length;j++)
        nemOpponentCount += countNemesisAsOpponents(teams[i], teams[j]);

    // Penalizări MICI, plafonate — într-un grup cu istoric bogat e normal să
    // existe câteva perechi cu winrate slab împreună; nu vrem ca 4-5 perechi
    // "moștenite" din tot istoricul să ducă scorul la 0, e vorba de UN meci.
    const antiPenalty = Math.min(15, antiCount * 3);
    const nemPenalty = Math.min(15, nemTeammateCount * (rivalryMode ? 5 : 3));
    const goodBonus = Math.min(10, goodSynCount*2);
    const spectacleBonus = rivalryMode ? Math.min(8, nemOpponentCount*2) : 0;

    const score = Math.max(0, Math.min(100, Math.round(diffScore - antiPenalty - nemPenalty + goodBonus + spectacleBonus)));
    return { score, maxDiff, antiCount, nemTeammateCount, goodSynCount, nemOpponentCount };
}

function buildBalanceReport(oArr, gArr, mode, bArr) {
    const fmtTeam = (arr, name, hex) => {
        if (!arr.length) return '';
        const avg = (arr.reduce((s,p)=>s+getSmartRating(p),0)/arr.length).toFixed(2);
        const actMults = arr.map(p => getActivityMultiplier(p));
        const lowestAct = actMults.some(m => m < 0.95);
        const synPairs = [];
        for(let i=0;i<arr.length;i++) for(let j=i+1;j<arr.length;j++) {
            const sc = getSynergyScore(arr[i].name, arr[j].name);
            if (sc !== 0.5) synPairs.push({a:arr[i].name,b:arr[j].name,sc});
        }
        const goodSyn = synPairs.filter(p=>p.sc>0.6).length;
        const badSyn  = synPairs.filter(p=>p.sc<0.4).length;
        const antiPairs = countAntiSynergyInTeam(arr);

        let html = `<div style="margin-bottom:6px;padding:5px 7px;background:#fffaf0;border-radius:6px;border-left:3px solid ${hex};">
            <div style="color:${hex};font-weight:700;font-size:.7rem;">${name} (${arr.length} juc.)</div>
            <div style="color:#7d6849;margin-top:2px;">★ Avg: <b style="color:#3a2f1f;">${avg}</b>`;
        if (lowestAct) html += ` · ⚠️ <span style="color:#8a6307;">activitate scăzută</span>`;
        if (goodSyn > 0) html += ` · 💚 ${goodSyn} pereche(i) cu sinergie bună`;
        if (badSyn > 0)  html += ` · 🔴 ${badSyn} anti-sinergie`;
        if (antiPairs > 0) html += ` · <span style="color:#b71c1c;">⚠️ ${antiPairs} pereche(i) problematice</span>`;
        html += `</div>`;
        const imb = arr.filter(p=>getStreak(p).type==='W'&&getStreak(p).count>=3);
        if (imb.length) html += `<div style="color:#8a6307;font-size:.62rem;">⚡ ${imb.map(p=>p.name+'('+getStreak(p).count+'W)').join(', ')} dominant(i)</div>`;
        html += `</div>`;
        return html;
    };

    const oAvg = oArr.length ? oArr.reduce((s,p)=>s+getSmartRating(p),0)/oArr.length : 0;
    const gAvg = gArr.length ? gArr.reduce((s,p)=>s+getSmartRating(p),0)/gArr.length : 0;
    const diff = Math.abs(oAvg - gAvg);
    const modeLabels = {smart:'★ Smart Balans', general:'⭐ Rating General', roles:'🎭 Pozitii', surprise:'🎰 Aleatoriu'};

    const q = computeBalanceQualityScore(oArr, gArr, bArr);
    const qColor = q.score>=80 ? '#1b7a43' : q.score>=60 ? '#c9920a' : '#b71c1c';
    const qEmoji = q.score>=80 ? '🟢' : q.score>=60 ? '🟡' : '🔴';
    let html = `<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;padding:7px 10px;background:#fff;border-radius:8px;border:1.5px solid ${qColor};">
        <div style="font-family:'Bebas Neue',sans-serif;font-size:1.3rem;color:${qColor};">${qEmoji} ${q.score}/100</div>
        <div style="font-size:.62rem;color:#7d6849;line-height:1.3;">Scor calitate echilibrare${rivalryMode?' · ⚔️ Mod Rivalitate activ':''}${q.nemOpponentCount>0?` · ${q.nemOpponentCount} rivalitate(ăți) ca adversari`:''}</div>
    </div>`;
    html += `<div style="color:#7d6849;margin-bottom:5px;">Mod: <b style="color:#5c4a32;">${modeLabels[mode]||mode}</b> · Diferență rating: <b style="color:${diff<0.3?'#1b7a43':diff<0.7?'#c9920a':'#b71c1c'};">${diff.toFixed(2)}★</b></div>`;
    html += fmtTeam(oArr, teamNames.orange, teamColors.orange);
    html += fmtTeam(gArr, teamNames.green,  teamColors.green);
    if (bArr?.length) html += fmtTeam(bArr, teamNames.bench||'Negru', teamColors.bench||'#111111');

    if (_antiSynergyPairs.length) {
        html += `<div style="color:#7d6849;font-size:.6rem;margin-top:3px;">🔴 Anti-sinergie globală: ${_antiSynergyPairs.map(p=>`${p.a}+${p.b} (${(p.wr*100).toFixed(0)}%WR)`).join(', ')}</div>`;
    }
    if (_nemesisPairs.length && q.nemTeammateCount>0) {
        html += `<div style="color:#7d6849;font-size:.6rem;margin-top:3px;">⚔️ Nemesis ca și coechipieri: ${q.nemTeammateCount} pereche(i)</div>`;
    }
    if (mode === 'smart' && !bArr?.length) {
        const oA = teamAttrAvgs(oArr), gA = teamAttrAvgs(gArr);
        let worstKey = null, worstGap = 0;
        EA_ATTR_KEYS.forEach(k => { const gap = Math.abs(oA[k]-gA[k]); if (gap>worstGap) { worstGap=gap; worstKey=k; } });
        if (worstKey) {
            const okColor = worstGap<8 ? '#1b7a43' : worstGap<15 ? '#c9920a' : '#b71c1c';
            html += `<div style="color:#7d6849;font-size:.6rem;margin-top:3px;">🎯 Cel mai mare decalaj de atribute: <b style="color:${okColor};">${worstKey}</b> (${teamNames.orange} ${Math.round(oA[worstKey])} vs ${teamNames.green} ${Math.round(gA[worstKey])})</div>`;
        }
    }
    return html;
}
// ── Compute consecutive wins for a team from history ─────────────
function computeTeamStreak(team) {
    const winner = team === 'orange' ? (teamNames?.orange||'Portocaliu') : (teamNames?.green||'Verde');
    const sorted = [...db.history].sort((a,b) => parseDateToObj(b.date) - parseDateToObj(a.date));
    let streak = 0;
    for (const h of sorted) {
        if (h.winner === winner) streak++;
        else break;
    }
    return streak;
}




// ── is_live flag ─────────────────────────────────────────────────
window._isLive = false;
window._liveSlots = {1:false, 2:false};
async function checkLiveStatus(){
    try{
        const{data,error}=await sb.from('live_state').select('id,timer_status,match_started_at').in('id',[1,2]);if(error)throw error;
        const sl={1:false,2:false};
        (data||[]).forEach(r=>{ sl[r.id]=r.timer_status==='running'||r.timer_status==='paused'; });
        window._liveSlots=sl;
        // tabla (echipele) se blochează doar când meciul afișat pe ea e live — celălalt se poate organiza liber
        const live = !!sl[db.activeMatch];
        window._isLive = live;
        const liveList=[1,2].filter(i=>sl[i]);
        const banner=document.getElementById('liveBanner');
        if(banner){
            banner.style.display=liveList.length?'flex':'none';
            banner.innerHTML=`<span style="font-size:.8rem;color:#3a2f1f;font-weight:700;">🔴 MECI LIVE${live?` — Echipele din Meciul ${db.activeMatch} sunt blocate`:''}</span>`
                + liveList.map(i=>`<a href="live.html?nm=${i}" onclick="localStorage.setItem('live_nm_slot','${i}')" target="_blank" style="font-size:.72rem;color:rgba(255,255,255,.85);border:1px solid rgba(255,255,255,.4);padding:2px 8px;border-radius:5px;text-decoration:none;">Meci ${i} Live →</a>`).join('');
        }
        document.querySelectorAll('.player-card').forEach(card=>{
            card.draggable = arenaCanDrag();
            const move=card.querySelector('.move-btn'); if(move)move.disabled=live;
            card.style.cursor = '';if(live)arenaDragClear();
        });
        renderMatchTabs();
        document.querySelectorAll('.arena-presence-state').forEach(b=>b.disabled=live||!isAdmin()||arenaAttendanceBusy);
        const start=document.querySelector('.arena-start');if(start)start.textContent=live?'◉ Meci live':'▶ Start Meci';
    }catch(e){}
}

// ── Selector Format Echipe (index) — 2 / 3 / 4 ──────────────────────
async function setTeamFormat(n){
    if(!isAdmin()||window._isLive||arenaAttendanceBusy||arenaMoveBusy||arenaSyncPending||arenaSyncFailed)return;
    if(![2,3,4].includes(n)||n===teamFormat)return;
    const previous=teamFormat, changes=db.players.filter(p=>n<4&&p.status==='white');
    teamFormat=n;threeTeamMode=n>=3;changes.forEach(p=>p.status='bench');
    arenaBalanceDraft=null;applyTeamFormatUI();render();
    try{if(changes.length){const {error}=await sb.from('players').update({status:'bench'}).in('id',changes.map(p=>p.id));if(error)throw error;}
        await arenaSyncWrite({format:n,constraints:{locks:{},form:arenaConstraints().form},startingBench:null},true);
    }catch(e){if(!arenaSyncFailed){teamFormat=previous;threeTeamMode=previous>=3;changes.forEach(p=>p.status='white');applyTeamFormatUI();render();}showToast('Format nesalvat: '+e.message);}
}
// Compat: cod vechi/butoane care mai apelează toggle-ul boolean
function toggleThreeTeamIndex(){ setTeamFormat(threeTeamMode ? 2 : 3); }

function applyTeamFormatUI(){
    // Butoane selector sus
    document.querySelectorAll('.tf-btn').forEach(b=>b.classList.remove('active'));
    const activeBtn = document.getElementById('tfBtn'+teamFormat);
    if(activeBtn) activeBtn.classList.add('active');

    // Coloană Bancă → devine "Echipa 3" (Negru) când teamFormat>=3
    const colBench = document.getElementById('col-bench');
    const titleBench = document.getElementById('titleBench');
    const avgBench = document.getElementById('avg-bench');
    const barWrapBench = document.getElementById('bar-bench-wrap');
    if(colBench) colBench.classList.toggle('team3-active', threeTeamMode);
    if(titleBench){
        titleBench.textContent = threeTeamMode ? teamNames.bench : 'Pe Bancă';
        if(threeTeamMode){
            titleBench.style.cursor = 'pointer';
            titleBench.title = 'Click pentru editare';
            titleBench.onclick = () => startEditTeamName('bench');
        } else {
            titleBench.style.cursor = '';
            titleBench.onclick = null;
        }
    }
    if(avgBench) avgBench.style.display = threeTeamMode ? '' : 'none';
    if(barWrapBench) barWrapBench.style.display = threeTeamMode ? '' : 'none';
    const benchHd = document.querySelector('#col-bench .col-header');
    if(benchHd && threeTeamMode){
        benchHd.style.background = teamColors.bench || '#111111';
        benchHd.style.color = getContrastColorIdx(teamColors.bench || '#111111');
    }

    // Coloană Alb (echipa 4) — vizibilă DOAR la teamFormat===4
    const colWhite = document.getElementById('col-white');
    const titleWhite = document.getElementById('titleWhite');
    if(colWhite){
        colWhite.style.display = teamFormat===4 ? '' : 'none';
        colWhite.classList.toggle('team4-active', teamFormat===4);
    }
    if(titleWhite){
        titleWhite.textContent = teamNames.white;
        if(teamFormat===4){
            titleWhite.style.cursor = 'pointer';
            titleWhite.title = 'Click pentru editare';
            titleWhite.onclick = () => startEditTeamName('white');
        }
    }
    const whiteHd = document.querySelector('#col-white .col-header');
    if(whiteHd && teamFormat===4){
        whiteHd.style.background = teamColors.white || '#e0e0e0';
        whiteHd.style.color = getContrastColorIdx(teamColors.white || '#e0e0e0');
    }

    // Grid-ul principal — clasa tf-2/tf-3/tf-4 controlează câte coloane sunt vizibile
    const dash = document.getElementById('dashGrid');
    if(dash){ dash.classList.remove('tf-2','tf-3','tf-4'); dash.classList.add('tf-'+teamFormat); }
    arenaRenderTeamNav();
}
// Alias — cod vechi care mai apelează numele anterior al funcției
function applyThreeTeamUI(){ applyTeamFormatUI(); }


// ── Start Match Modal ─────────────────────────────────────────────
let startBenchChoice = null; // ce echipă (orange/green/bench) stă pe bancă la acest meci — alegere temporară, NU schimbă echipele din dashboard

function openStartMatch(){
    if(!isAdmin()||!arenaFixedGKValidate()||!arenaSyncReady()) return;
    if(window._isLive)return arenaOpenLive();
    if(teamFormat===4||db.players.some(p=>p.status==='white'))return showToast('Live V7 acceptă momentan 2 sau 3 echipe. Echipa 4 nu va fi omisă.');
    const bP = db.players.filter(p=>p.status==='bench'&&!arenaIsFixedGK(p.id));
    const has3 = teamFormat===3;
    startBenchChoice = db.nextMatch.planning?.startingBench||'bench';

    if (has3 && !db.nextMatch.planning?.startingBench) {
        renderStartTeamPicker();
    } else {
        renderStartMatchSummary();
    }
    document.getElementById('startMatchOverlay').style.display='flex';
}

// ── Step 1 (doar mod 3 echipe): alege ce echipă stă pe bancă prima repriză ──
function renderStartTeamPicker(){
    const groups = [
        { key:'orange', name: teamNames.orange,        color: teamColors.orange,        players: db.players.filter(p=>p.status==='orange'&&!arenaIsFixedGK(p.id)) },
        { key:'green',  name: teamNames.green,          color: teamColors.green,         players: db.players.filter(p=>p.status==='green'&&!arenaIsFixedGK(p.id))  },
        { key:'bench',  name: teamNames.bench||'Echipa 3', color: teamColors.bench||'#7c4dff', players: db.players.filter(p=>p.status==='bench'&&!arenaIsFixedGK(p.id)) },
    ];

    document.getElementById('startMatchBody').innerHTML =
        `<div style="font-size:.78rem;color:#7d6849;margin-bottom:12px;">Care echipă stă pe bancă în prima repriză? Celelalte două intră direct pe teren.</div>`
        + groups.map(g => `
            <div onclick="selectStartingBench('${g.key}')"
                style="background:#fffaf0;border-radius:10px;border:1px solid ${g.color}44;padding:10px 12px;margin-bottom:8px;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;"
                onmousedown="this.style.background='${g.color}15'" onmouseup="this.style.background='#fffaf0'">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                    <div style="font-family:'Bebas Neue',sans-serif;font-size:.9rem;letter-spacing:2px;color:${g.color};">${g.name} (${g.players.length})</div>
                    <span style="font-size:.68rem;color:#7d6849;">Stă pe bancă ›</span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:4px;">${
                    g.players.length
                        ? g.players.map(p=>`<span style="background:${g.color}11;border:1px solid ${g.color}33;color:${g.color};padding:2px 8px;border-radius:5px;font-size:.72rem;font-weight:700;">${p.name}</span>`).join('')
                        : '<span style="font-size:.7rem;color:#b71c1c;">Goală</span>'
                }</div>
            </div>`).join('');

    document.getElementById('startMatchActions').innerHTML =
        `<button onclick="closeStartMatch()" style="padding:12px;border-radius:10px;background:#fdf3df;border:1px solid #dcc89a;color:#7d6849;cursor:pointer;font-size:.85rem;">✕ Anulează</button>`;
}

// Utilizatorul a ales ce echipă stă pe bancă → reținem alegerea (fără să mutăm
// jucătorii sau să le schimbăm identitatea/culoarea în dashboard). Alegerea
// contează doar pentru mapping-ul teamA/teamB/teamC la lansarea meciului live.
function selectStartingBench(key){
    startBenchChoice = key;
    arenaSyncWrite({startingBench:key}).catch(e=>showToast('Echipa de start nesalvată: '+e.message));
    renderStartMatchSummary();
}

// ── Step 2: rezumat final + buton de start ──────────────────────────────
function renderStartMatchSummary(){
    const groups = {
        orange: { name: teamNames.orange,          color: teamColors.orange,          players: db.players.filter(p=>p.status==='orange'&&!arenaIsFixedGK(p.id)) },
        green:  { name: teamNames.green,            color: teamColors.green,           players: db.players.filter(p=>p.status==='green'&&!arenaIsFixedGK(p.id))  },
        bench:  { name: teamNames.bench||'Echipa 3', color: teamColors.bench||'#111111', players: db.players.filter(p=>p.status==='bench'&&!arenaIsFixedGK(p.id)) },
    };
    const has3 = teamFormat===3;
    const benchKey = has3 ? (startBenchChoice || 'bench') : null;

    const teamBlock = (key) => {
        const g = groups[key];
        if(!g.players.length) return '';
        const sitsOut = key === benchKey;
        return `<div style="background:#fffaf0;border-radius:10px;border:1px solid ${g.color}33;padding:10px 12px;margin-bottom:8px;${sitsOut?'opacity:.7;':''}">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
                <div style="font-family:'Bebas Neue',sans-serif;font-size:.85rem;letter-spacing:2px;color:${g.color};">${g.name} (${g.players.length})</div>
                ${sitsOut ? '<span style="font-size:.62rem;color:#7d6849;background:#f1e4c8;border:1px solid #dcc89a;border-radius:6px;padding:1px 6px;">🪑 pe bancă</span>' : ''}
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:4px;">${g.players.map(p=>`<span style="background:${g.color}11;border:1px solid ${g.color}33;color:${g.color};padding:2px 8px;border-radius:5px;font-size:.72rem;font-weight:700;">${p.name}</span>`).join('')}</div>
        </div>`;
    };

    const playingKeys = ['orange','green','bench'].filter(k=>k!==benchKey);
    const warnings = [];
    if(!groups[playingKeys[0]].players.length) warnings.push(`⚠️ Echipa ${groups[playingKeys[0]].name} e goală`);
    if(!groups[playingKeys[1]].players.length) warnings.push(`⚠️ Echipa ${groups[playingKeys[1]].name} e goală`);
    if(has3 && !groups[benchKey].players.length) warnings.push('⚠️ Nicio echipă pe bancă (mod 3 echipe activ)');

    document.getElementById('startMatchBody').innerHTML =
        `<div style="font-size:.72rem;color:#7d6849;margin-bottom:12px;">Mod: <strong style="color:${has3?'#8e3a9e':'#1554b3'};">${has3?'3️⃣ Trei Echipe':'👥 Două Echipe'}</strong>${has3?' · pe bancă prima repriză: <strong>'+groups[benchKey].name+'</strong>':''}</div>`
        + (warnings.length ? `<div style="background:rgba(198,40,40,.1);border:1px solid #c6282855;border-radius:8px;padding:8px 12px;margin-bottom:12px;">${warnings.map(w=>`<div style="font-size:.75rem;color:#b71c1c;">${w}</div>`).join('')}</div>` : '')
        + teamBlock('orange')
        + teamBlock('green')
        + (has3 ? teamBlock('bench') : '');

    document.getElementById('startMatchBody').insertAdjacentHTML('beforeend',arenaPredictionHtml(groups,has3));
    arenaFixedGKStartNote(playingKeys);
    const canStart = groups[playingKeys[0]].players.length > 0 && groups[playingKeys[1]].players.length > 0 && (!arenaFixedGKOn()||groups.bench.players.length>0&&arenaFixedGKIds().length===2);
    document.getElementById('startMatchActions').innerHTML =
        `<button id="launchLiveBtn" onclick="launchLive()" ${canStart?'':'disabled style="opacity:.4;cursor:not-allowed;"'}
            style="padding:14px;border-radius:10px;font-family:'Bebas Neue',sans-serif;font-size:1rem;letter-spacing:2px;cursor:pointer;background:linear-gradient(135deg,#dff3df,#28a745);border:1px solid #28a745;color:#3a2f1f;">
            ▶ Start Meci — Deschide Live
        </button>`
        + (has3 ? `<button onclick="renderStartTeamPicker()" style="padding:10px;border-radius:10px;background:none;border:1px solid #dcc89a;color:#7d6849;cursor:pointer;font-size:.8rem;">‹ Înapoi la alegerea echipei de pe bancă</button>` : '')
        + `<button onclick="closeStartMatch()" style="padding:12px;border-radius:10px;background:#fdf3df;border:1px solid #dcc89a;color:#7d6849;cursor:pointer;font-size:.85rem;">✕ Anulează</button>`;
}
function closeStartMatch(){ document.getElementById('startMatchOverlay').style.display='none'; }

async function launchLive(){
    await arenaSyncQueue;
    if(!arenaFixedGKValidate()||!arenaSyncReady())return;
    if(!isAdmin()||teamFormat===4||db.players.some(p=>p.status==='white'))return showToast('Live V7 acceptă momentan 2 sau 3 echipe.');
    const btn = document.getElementById('launchLiveBtn');
    if(btn){ btn.disabled=true; btn.textContent='⏳ Se pregătește...'; }

    // ── Meciul programat pornit acum = slotul activ (1 sau 2). Fiecare slot are live separat. ──
    const slot = db.activeMatch, other = slot===1 ? 2 : 1;
    const initialFingerprint=arenaBalanceFingerprint();
    let mineStarted=null;
    const resetBtn = ()=>{ if(btn){ btn.disabled=false; btn.textContent='▶ Start Meci — Deschide Live'; } };
    try{
        const {data:online,error:onlineErr}=await sb.from('next_match').select('*').eq('id',slot).single();if(onlineErr)throw onlineErr;
        if(!online.is_active||arenaStableJson(online.planning||null)!==arenaStableJson(db.nextMatch.planning||null)||arenaStableJson(online.confirmed_ids||[])!==arenaStableJson(db.nextMatch.confirmedIds||[])||arenaStableJson(online.absent_ids||[])!==arenaStableJson(db.nextMatch.absentIds||[])||arenaStableJson(online.teams||null)!==arenaStableJson(db.nextMatch.teams||null)||(online.match_date||null)!==(db.nextMatch.date||null))throw Error('Configurația online s-a schimbat. Închide rezumatul și deschide din nou Start Meci.');
        await arenaSyncBoard();
        if(slot!==db.activeMatch||initialFingerprint!==arenaBalanceFingerprint())throw Error('Configurația s-a schimbat; verifică din nou.');
        const { data:ls,error:lsReadError } = await sb.from('live_state').select('id,timer_status,roster,match_started_at').in('id',[1,2]);
        if(lsReadError)throw lsReadError;
        const mine=(ls||[]).find(r=>r.id===slot), oth=(ls||[]).find(r=>r.id===other);mineStarted=mine?.match_started_at||null;
        const isOn = r => r && (r.timer_status==='running' || r.timer_status==='paused');
        // 1) Un jucător nu poate fi în 2 meciuri live în același timp
        if(isOn(oth) && oth.roster){
            const busy = new Set([...(oth.roster.orange||[]),...(oth.roster.green||[]),...(oth.roster.bench||[])]);
            const clash = db.players.filter(p=>(['orange','green','bench'].includes(p.status)||arenaIsFixedGK(p.id)) && [...busy].some(id=>String(id)===String(p.id))).map(p=>p.name);
            if(clash.length){ resetBtn(); showToast(`⛔ Deja în Meciul ${other} live: ${clash.join(', ')} — scoate-i dintr-un meci.`); return; }
        }
        // 2) Acest meci e deja pornit → nu-i ștergem scorul fără confirmare
        if(isOn(mine) && !window._confirmRelaunch){
            resetBtn();
            showConfirm('⚠️',`Meciul ${slot} e deja live`,'Dacă îl pornești din nou, scorul, golurile și turele LUI se șterg (celălalt meci rămâne neatins). Continui?','Da, repornește','#c62828',()=>{ window._confirmRelaunch=true; launchLive(); });
            return;
        }
    }catch(e){resetBtn();showToast('Nu am putut verifica meciurile active: '+e.message);return;}
    window._confirmRelaunch=false;

    const bP = db.players.filter(p=>p.status==='bench'&&!arenaIsFixedGK(p.id));
    const has3 = teamFormat===3;
    const benchKey = has3 ? (startBenchChoice || 'bench') : null;
    const playKeys = has3 ? ['orange','green','bench'].filter(k=>k!==benchKey) : [];

    // Maparea FIXĂ grup-dashboard → identitate (Portocaliu/Verde/Negru) — NU se schimbă
    // niciodată, indiferent unde stă fizic grupul în meciul live.
    const GROUP_TO_TEAM_ID = { orange: 'teamA', green: 'teamB', bench: 'teamC' };

    try{
        // Exact pre-match snapshot: before any slot rotation changes the groups.
        const snap=arenaBalanceSnapshot(), initialKeys=has3?['orange','green','bench']:['orange','green'];
        const initialTeams=initialKeys.map(k=>snap.players.filter(p=>p.status===k&&!arenaIsFixedGK(p.id)));
        if(initialTeams.some(t=>!t.length))throw Error('Echipe incomplete.');
        if(arenaFixedGKOn()){const assigned=new Set(initialTeams.flat().map(p=>String(p.id))),eligible=arenaBalancePlayers().map(p=>String(p.id));if(assigned.size!==eligible.length||eligible.some(id=>!assigned.has(id)))throw Error('Lotul de câmp nu coincide cu prezența. Regenerează echipele înainte de start.');}
        const q=ArenaBalance.evaluate(initialTeams,snap.pairs,arenaBalanceOptions());
        const matchDate=arenaDateKey(db.nextMatch.date)||new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Bucharest'}).format(new Date());
        const snapshot=v6Snapshot(initialTeams,q,'Start Live V7');snapshot.labels=initialKeys.map(k=>teamNames[k]);snapshot.insights_prediction=ArenaInsights.prediction(initialTeams).map((p,i)=>({...p,label:snapshot.labels[i],ids:initialTeams[i].map(x=>String(x.id))}));if(arenaFixedGKOn()){const c=arenaFixedGKConfig();snapshot.fixed_keepers={orange:snap.players.find(p=>String(p.id)===c.orange),green:snap.players.find(p=>String(p.id)===c.green)};}
        const {data:archive,error:archiveErr}=await sb.from('arena_balance_snapshots').insert({slot,match_date:matchDate,match_time:db.nextMatch.time||null,format:initialTeams.length,snapshot,published:false}).select('id').single();
        if(archiveErr)throw Error('Configurația V6 nu a putut fi arhivată: '+archiveErr.message);
        let colorMap = {};

        if (has3) {
            // playKeys[0] ocupă slotul live 'orange', playKeys[1] slotul 'green',
            // benchKey slotul 'bench' — identitatea (nume/culoare) urmează grupul
            // de ORIGINE (dashboard), nu slotul nou, ca să nu se mai amestece.
            colorMap = {
                orange: GROUP_TO_TEAM_ID[playKeys[0]],
                green:  GROUP_TO_TEAM_ID[playKeys[1]],
                bench:  GROUP_TO_TEAM_ID[benchKey],
            };

            // *** BUGFIX: live.html citește direct player.status ca să știe cine
            // e pe teren (slot orange/green) și cine stă pe bancă (slot bench).
            // Până acum alegerea din acest modal NU muta efectiv jucătorii — doar
            // rescria color_map — deci grupul care chiar avea status='bench' în DB
            // rămânea pe bancă mereu, indiferent ce alegea adminul aici, iar
            // identitatea (numele) afișată se amesteca. Acum mutăm jucătorii ca
            // statusul lor din DB să reflecte chiar alegerea făcută mai sus. ***
            const groupPlayers = {
                orange: db.players.filter(p=>p.status==='orange'&&!arenaIsFixedGK(p.id)),
                green:  db.players.filter(p=>p.status==='green'&&!arenaIsFixedGK(p.id)),
                bench:  db.players.filter(p=>p.status==='bench'&&!arenaIsFixedGK(p.id)),
            };
            const targetSlotForGroup = { [playKeys[0]]:'orange', [playKeys[1]]:'green', [benchKey]:'bench' };

            // Roster is prepared from the original teams below; database changes occur in RPC.

        }

        const patch = {
            timer_status: 'idle',
            timer_elapsed_ms: 0,
            timer_started_at: null,
            round_start_sec: 0,
            three_team_mode: has3,
            color_map: colorMap,
            match_started_at: null,
            balance_snapshot_id:archive.id,v7_events:[],
        };

        // Roster = cine joacă în ACEST meci (independent de celălalt meci live)
        patch.roster = { orange:[], green:[], bench:[] };
        initialTeams.forEach((t,i)=>{const key=initialKeys[i],target=has3?(key===benchKey?'bench':key===playKeys[0]?'orange':'green'):key;patch.roster[target]=t.map(p=>p.id);});

        if(arenaFixedGKOn()){
            const c=arenaFixedGKConfig(),a=db.players.find(p=>String(p.id)===c.orange),b=db.players.find(p=>String(p.id)===c.green);
            if(!a||!b||a.id===b.id)throw Error('Portari ficși invalizi.');
            patch.roster.fixed_keepers={orange:a.id,green:b.id};
            patch.roster.orange.push(a.id);patch.roster.green.push(b.id);
        }
        // Reset live goals and rounds doar pentru slotul acesta (celălalt meci rămâne neatins)
        const { error: lsErr } = await sb.rpc('arena_v7_prepare',{p_slot:slot,p_state:patch,p_expected_started:mineStarted});
        if (lsErr) throw lsErr;

        // Generate pseudo match ID from timestamp
        const matchTs = new Date().toISOString();
        const matchId = btoa(matchTs).replace(/[^a-zA-Z0-9]/g,'').slice(0,10);

        closeStartMatch();
        showToast('✅ Meci pregătit! Deschidere Live...');
        localStorage.setItem('live_nm_slot', String(db.activeMatch)); // live.html știe ce meci programat să reseteze la final
        window.location.href='live.html?match='+matchId+'&nm='+slot;
    }catch(e){
        showToast('⚠️ Eroare: '+e.message);
        if(btn){ btn.disabled=false; btn.textContent='▶ Start Meci — Deschide Live'; }
    }
}

// ── 3-team quick swap (index) ─────────────────────────────────────
function quickSwap(team){
    document.getElementById('balancePopup').classList.remove('show');
    const bench = db.players.filter(p=>p.status==='bench');
    const teamPlayers = db.players.filter(p=>p.status===team);
    if(!bench.length){ showToast('⚠️ Niciun jucător pe bancă!'); return; }
    const lbl = team==='orange' ? ('🟠 '+teamNames.orange) : ('🟢 '+teamNames.green);
    showConfirm('🔄','Schimbă Echipa?',
        `${lbl} (${teamPlayers.length} jucători) iese pe Bancă.
${bench.length} jucători de pe Bancă intră.`,
        '↔ Schimbă','#5a2fd9',
        async()=>{
            teamPlayers.forEach(p=>p.status='bench');
            bench.forEach(p=>p.status=team);
            render();
            try{ await Promise.all([...teamPlayers,...bench].map(p=>dbUpdatePlayer(p)));await arenaSyncBoard(); }
            catch(e){ showToast('⚠️ '+e.message); }
            showToast(`✅ ${lbl} schimbată cu Banca!`);
        }
    );
}


// ── Reset Prezență ────────────────────────────────────────────────
async function resetPrezenta(){
    if(!isAdmin()){showToast('⚠️ Doar adminul poate face asta!');return;}
    showConfirm('🔄','Reset Prezență?',
        'Toți jucătorii (inclusiv din echipe și bancă) vor fi mutați în lista Jucători și prezența se resetează.',
        'Da, Resetează','#c62828',
        async()=>{
            try{
                // Move all players to 'active'
                const moved = db.players.filter(p=>p.status!=='active');
                moved.forEach(p=>p.status='active');
                if(moved.length){
                    await Promise.all(moved.map(p=>sb.from('players').update({status:'active'}).eq('id',p.id)));
                }
                // Reset presence
                db.nextMatch.confirmedIds=[];
                db.nextMatch.absentIds=[];
                await dbSaveNextMatch();await arenaSyncWrite({fixedKeepers:{enabled:false},constraints:{locks:{},form:{}},startingBench:null},true);
                render();
                showToast(`✅ ${moved.length} jucători mutați în Jucători. Prezența resetată!`);
            }catch(e){showToast('⚠️ '+e.message);}
        }
    );
}

// ── Rotation: winner stays, loser swaps with bench ────────────────
function doRotation() {
    document.getElementById('balancePopup').classList.remove('show');
    const lastMatch = db.history[0];
    if (!lastMatch) { showToast('⚠️ Niciun meci înregistrat!'); return; }

    const winTeam  = lastMatch.winner === 'Portocaliu' ? 'orange' : 'green';
    const loseTeam = winTeam === 'orange' ? 'green' : 'orange';
    const losers   = db.players.filter(p => p.status === loseTeam);
    const bench    = db.players.filter(p => p.status === 'bench');

    if (!bench.length) { showToast('⚠️ Nu sunt jucători pe bancă pentru rotație!'); return; }

    const winLabel  = winTeam === 'orange' ? teamNames.orange : teamNames.green;
    const loseLabel = loseTeam === 'orange' ? '🟠 Portocaliu' : '🟢 Verde';

    showConfirm('🔄', 'Rotație Echipe',
        `${winLabel} rămâne. ${loseLabel} iese (${losers.length} jucători → Bancă).\n${bench.length} jucători de pe Bancă intră în locul lor.`,
        'Aplică Rotația', '#1b7a35',
        async () => {
            // Loser team → bench
            losers.forEach(p => p.status = 'bench');
            // Bench players → loser team slot (up to loser count)
            const incoming = bench.slice(0, losers.length);
            incoming.forEach(p => p.status = loseTeam);
            // Remaining bench stays bench
            render();
            try { await Promise.all([...losers, ...incoming].map(p => dbUpdatePlayer(p))); showToast(`✅ Rotație aplicată! ${winLabel} rămâne.`); }
            catch(e) { showToast('⚠️ '+e.message); }
        }
    );
}

// ── Draft Mode ────────────────────────────────────────────────────
let draftState = { picks: [], currentTurn: 'orange', captains: {orange:null, green:null}, available: [] };

function openDraftMode() {
    document.getElementById('balancePopup').classList.remove('show');
    const eligible = getEligiblePlayers();
    const active = eligible.length >= 4
        ? eligible
        : db.players.filter(p => ['orange','green','bench'].includes(p.status));
    if (active.length < 4) { showToast('⚠️ Minim 4 jucători pentru Draft!'); return; }

    // Move all active to neutral pool
    active.forEach(p => p.status = 'bench');

    // Pick 2 captains: highest rated available
    const sorted = [...active].sort((a,b) => getSmartRating(b) - getSmartRating(a));
    const capO = sorted[0], capG = sorted[1];
    capO.status = 'orange'; capG.status = 'green';
    const pool = sorted.slice(2);

    draftState = {
        available: pool,
        currentTurn: 'orange',  // orange picks first after captains
        picks: [{player:capO,team:'orange'},{player:capG,team:'green'}],
        captains: {orange: capO, green: capG}
    };

    document.getElementById('draftCapOrangeName').textContent = capO.name;
    document.getElementById('draftCapGreenName').textContent  = capG.name;
    renderDraft();
    document.getElementById('draftOverlay').style.display = 'flex';
    render();
}

function renderDraft() {
    const {available, currentTurn, picks} = draftState;
    const oCount = picks.filter(p=>p.team==='orange').length;
    const gCount = picks.filter(p=>p.team==='green').length;
    const color  = currentTurn === 'orange' ? 'var(--orange)' : '#2e7d32';
    const label  = currentTurn === 'orange' ? '🟠 Portocaliu' : '🟢 Verde';

    document.getElementById('draftStatus').textContent = `Portocaliu: ${oCount} · Verde: ${gCount} · Disponibili: ${available.length}`;
    document.getElementById('draftPickIndicator').innerHTML = available.length
        ? `<span style="color:${color};">Alege ${label}</span>`
        : '<span style="color:#2e7d32;">Draft complet! ✅</span>';

    document.getElementById('draftPickIndicator').style.background = available.length
        ? (currentTurn==='orange'?'rgba(255,140,0,.08)':'rgba(40,167,69,.08)') : 'rgba(40,167,69,.05)';

    const grid = document.getElementById('draftPlayerGrid');
    if (!available.length) { grid.innerHTML = '<div style="text-align:center;color:#7d6849;padding:20px;">Toți jucătorii au fost aleși!</div>'; return; }

    grid.innerHTML = available.map((p, i) => {
        const smart = getSmartRating(p);
        const tags = getPlayerActiveTagObjects(p).slice(0,3).map(t=>`<span class="ptag ${t.tag.type==='pos'?'tag-pos':t.tag.type==='neg'?'tag-neg':'tag-neu'}" style="font-size:.58rem;padding:1px 5px;">${t.tag.emoji}</span>`).join('');
        return `<div onclick="draftPick(${i})" style="display:flex;align-items:center;gap:12px;padding:10px 14px;background:#fff8ed;border:1px solid #dcc89a;border-radius:10px;cursor:pointer;transition:all .15s;"
            onmouseover="this.style.borderColor='${currentTurn==='orange'?'var(--orange)':'#1b7a35'}'"
            onmouseout="this.style.borderColor='#dcc89a'">
            <div style="width:34px;height:34px;border-radius:50%;background:#fdf3df;display:flex;align-items:center;justify-content:center;font-family:'Bebas Neue',sans-serif;font-size:.85rem;color:#7d6849;">${p.name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()}</div>
            <div style="flex:1;">
                <div style="font-weight:700;color:#3a2f1f;font-size:.9rem;">${p.name}</div>
                <div style="display:flex;gap:4px;margin-top:2px;">${tags}</div>
            </div>
            <div style="font-family:'Bebas Neue',sans-serif;font-size:1rem;color:var(--star);">★ ${smart}</div>
        </div>`;
    }).join('');
}

function draftPick(idx) {
    const {available, currentTurn} = draftState;
    const player = available[idx];
    if (!player) return;

    player.status = currentTurn;
    draftState.picks.push({player, team: currentTurn});
    draftState.available = available.filter((_,i) => i !== idx);

    // Snake draft order: O G G O O G G...
    const pickNum = draftState.picks.length - 2; // exclude captains
    draftState.currentTurn = (Math.floor(pickNum / 2) % 2 === 0) ? 'orange' : 'green';

    if (navigator.vibrate) navigator.vibrate(30);
    renderDraft();
    render();
}

function confirmDraft() {
    const all = [...db.players.filter(p => p.status === 'orange' || p.status === 'green')];
    Promise.all(all.map(p => dbUpdatePlayer(p))).catch(e => showToast('⚠️ '+e.message));
    closeDraft();
    showToast(`✅ Draft confirmat! Echipe formate.`);
}

function closeDraft() {
    document.getElementById('draftOverlay').style.display = 'none';
}

// ── Rating la o anumită dată (pentru calculul scorului istoric) ──
function getSmartRatingAtDate(player, dateStr) {
    const targetDate = parseDateToObj(dateStr);
    // Filtrează ratingurile care existau la data meciului
    const validRatings = player.ratings.filter(r => {
        if (!r.date || r.date === '—') return true; // ratinguri fără dată = mereu valide
        const rDate = parseDateToObj(r.date);
        return rDate <= targetDate;
    });
    if (validRatings.length === 0) return 5; // default

    const cats = ['general','viteza','tehnica','strategie','aparare'];
    const base = cats.reduce((s,c) =>
        s + (validRatings.reduce((a,r)=>a+(r[c]||5),0)/validRatings.length)*W[c], 0);
    // Win rate la acel moment — calculat din meciurile de dinainte
    const matchesBefore = db.history.filter(h => parseDateToObj(h.date) < targetDate);
    let wins = 0, games = 0;
    matchesBefore.forEach(h => {
        const inMatch = [...(h.orangePlayers||[]),...(h.greenPlayers||[])].includes(player.name);
        if (!inMatch) return;
        games++;
        const isOrange = (h.orangePlayers||[]).includes(player.name);
        if ((isOrange && h.winner==='Portocaliu') || (!isOrange && h.winner==='Verde')) wins++;
    });
    const wr = games > 0 ? 1 + (wins/games)*9 : 5;
    return parseFloat((base + wr*W.winrate).toFixed(2));
}

function parseDateToObj(dateStr) {
    if (!dateStr || dateStr === '—') return new Date(0);
    if (dateStr.includes('.')) {
        const [d,m,y] = dateStr.split('.');
        return new Date(`${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}T12:00:00`);
    }
    return new Date(dateStr);
}

function recalculateAllPlayerStats() {
    db.players.forEach(p => { p.wins = 0; p.games = 0; p.matchHistory = []; p.totalGoals = 0; p.totalGoalsConceded = 0; });

    // Sortează după data reală a meciului, cel mai vechi primul
    const sortedHistory = [...db.history].sort((a, b) =>
        parseDateToObj(a.date) - parseDateToObj(b.date)
    );

    sortedHistory.forEach(h => {
        const orangeNames = h.orangePlayers || [];
        const greenNames  = h.greenPlayers  || [];
        const blackNames  = h.blackPlayers  || [];

        // Comparație robustă (case-insensitive, "conține"), identică cu playerWonMatch:
        // un rezultat de tip 'Egal' sau câștigat de a treia echipă NU e victorie pentru orange/green.
        const w = (h.winner || '').toLowerCase().trim();
        const orangeWon = !!w && w !== 'egal' && (w.includes('portocaliu') || w.includes('orange'));
        const greenWon  = !!w && w !== 'egal' && (w.includes('verde') || w.includes('green'));
        const blackWon  = !!w && w !== 'egal' && (w.includes('negru') || w.includes('black'));

        orangeNames.forEach(name => {
            const p = db.players.find(x => x.name === name);
            if (!p) return;
            p.games++;
            if (orangeWon) p.wins++;
            p.matchHistory.push(orangeWon ? 'W' : 'L');
        });

        greenNames.forEach(name => {
            const p = db.players.find(x => x.name === name);
            if (!p) return;
            p.games++;
            if (greenWon) p.wins++;
            p.matchHistory.push(greenWon ? 'W' : 'L');
        });

        blackNames.forEach(name => {
            const p = db.players.find(x => x.name === name);
            if (!p) return;
            p.games++;
            if (blackWon) p.wins++;
            p.matchHistory.push(blackWon ? 'W' : 'L');
        });

        // Goluri — sumate din playerGoals al fiecărui meci (sursă: match_goals, mereu suprascris corect la editare)
        if (h.playerGoals) {
            Object.entries(h.playerGoals).forEach(([name, g]) => {
                const p = db.players.find(x => x.name === name);
                if (p) p.totalGoals += (g || 0);
            });
        }
    });

    // Goluri primite — NU mai depindem de introducerea manuală per meci (era
    // aproape mereu necompletată, iar când era, avea nume scrise cu ordinea
    // inversată față de roster, deci se pierdeau la potrivire). Calculăm
    // AUTOMAT: pentru fiecare meci în care a jucat, câte goluri a marcat
    // echipa ADVERSĂ în timp ce el era pe teren — indiferent de poziție, nu
    // doar portar. Vezi computeTeamConcededWhilePlaying().
    db.players.forEach(p => { p.totalGoalsConceded = computeTeamConcededWhilePlaying(p).conceded; });

    // Salvează wins, games și match_history în DB pentru toți jucătorii afectați
    db.players.forEach(p => dbUpdatePlayer(p).catch(e => console.warn('recalc save:', e.message)));
    snapshotPlayerRatings();
    if(isAdmin())arenaDynamicRefresh().then(ok=>{if(ok)render();});
    _antiSynergyPairs = getAntiSynergyPairs();
    _nemesisPairs = getNemesisPairs();
    renderLiveBalanceQuality();
}

// ⭐ Salvează în player_rating_history ratingul curent al fiecărui jucător —
// DOAR pentru cei la care s-a schimbat față de ultimul snapshot cunoscut
// (lastRatingSnapshot, încărcat în loadAll()). Apelat din
// recalculateAllPlayerStats(), singurul loc care rulează după orice
// editare/ștergere de meci sau recalculare manuală — deci prinde exact
// momentele în care ratingul se poate schimba, fără să scrie la fiecare
// simplu reload de pagină.
async function snapshotPlayerRatings(){
    if(db.players.some(p=>p.dynamicAvailable))return; // Dynamic history is server-owned.
    try {
        const rows = [];
        db.players.forEach(p => {
            if (!p.games) return; // fără meciuri jucate — rating de bază, nimic de urmărit încă
            const rating = getSmartRating(p);
            if (lastRatingSnapshot[p.id] !== rating) rows.push({ player_id:p.id, rating, season:null });
        });
        if (!rows.length) return;
        const { data, error } = await sb.from('player_rating_history').insert(rows).select('player_id,rating');
        if (error) { console.warn('rating snapshot save:', error.message); return; }
        (data||rows).forEach(r => { lastRatingSnapshot[r.player_id] = r.rating; });
    } catch(e) { console.warn('rating snapshot:', e.message); }
}

// Recalculează STRICT golurile primite (nu atinge victorii/meciuri/goluri
// date) — mai sigur decât recalculateStatsFromUI() pentru cine vrea doar să
// corecteze acest stat specific, fără riscul de a mișca altceva. Calculat
// AUTOMAT din meciurile reale (câte goluri a marcat echipa adversă cât timp
// jucătorul era pe teren) — nu mai depinde de introducerea manuală per meci,
// care era aproape mereu necompletată sau avea nume scrise greșit.
async function recalculateConcededOnly(){
    showConfirm('🥅', 'Recalculează golurile primite?',
        'Calculează automat, pentru fiecare jucător, câte goluri a marcat echipa adversă în meciurile în care a jucat el — indiferent de poziție, din meciurile reale, nu din introducere manuală. Nu modifică victorii, meciuri sau goluri date.',
        'Recalculează', '#b71c1c', async () => {
            let changed = 0;
            for (const p of db.players) {
                const newVal = computeTeamConcededWhilePlaying(p).conceded;
                if (p.totalGoalsConceded !== newVal) {
                    p.totalGoalsConceded = newVal;
                    await dbUpdatePlayer(p).catch(e => console.warn('recalc conceded save:', e.message));
                    changed++;
                }
            }
            render();
            showToast(changed > 0 ? `✅ Goluri primite recalculate pentru ${changed} jucători.` : '✅ Erau deja corecte — nimic de schimbat.');
        });
}

// Buton "🔄 Recalculează statistici" din bara de sus — apela deja funcția asta
// din HTML, dar funcția nu exista nicăieri în cod (buton mort, nu făcea nimic
// la apăsare). Recalculează wins/games/matchHistory/totalGoals/totalGoalsConceded
// ale TUTUROR jucătorilor din istoricul real al meciurilor (match_history +
// match_goals) — util mai ales acum, când am reparat calculul goluri primite,
// ca să corectăm datele deja existente, nu doar meciurile viitoare.
function recalculateStatsFromUI(){
    showConfirm('🔄', 'Recalculează statistici?',
        'Recalculează victorii, meciuri, goluri date și goluri primite pentru toți jucătorii, din istoricul real al meciurilor. Util după o editare/ștergere de meci sau dacă suspectezi date desincronizate.',
        'Recalculează', 'var(--accent)', async () => {
            recalculateAllPlayerStats();
            render();
            showToast('✅ Statistici recalculate pentru toți jucătorii!');
        });
}

function confirmDeleteMatch(idx) {
    const h = db.history[idx];
    showConfirm('🗑️', `Șterge meciul din ${h.date}?`, 'Meciul va fi șters definitiv din istoric.', 'Șterge', '#c62828', async () => {
        try {
            if (h._dbId) {
                await sb.from('match_history').delete().eq('id', h._dbId);
            } else {
                // Încearcă delete după date+winner
                await sb.from('match_history').delete().eq('date', h.date).eq('winner', h.winner);
            }
            db.history.splice(idx, 1);
            recalculateAllPlayerStats();
            // Salvează toți jucătorii afectați
            await Promise.all(db.players.map(p => dbUpdatePlayer(p)));
            render();
            showToast('🗑️ Meci șters și stats recalculate.');
        } catch(e) { showToast('⚠️ ' + e.message); }
    });
}

function deleteMatchEdit() {
    if (matchEditorIdx !== null) {
        closeMatchEditor();
        confirmDeleteMatch(matchEditorIdx);
    }
}

let voteState = {
    match: null,          // istoricul meciului
    players: [],          // jucătorii de votat (fără self)
    currentIdx: 0,
    votes: {},            // { playerId: { general, viteza, tehnica, strategie, aparare } }
    raterName: null,
    detailsOpen: {}       // { playerId: bool }
};

async function checkPresenceModal() {
    // Găsește jucătorul curent
    let myPlayer = null;
    if (currentProfile?.player_id) myPlayer = db.players.find(p=>p.id==currentProfile.player_id);
    if (!myPlayer && currentProfile?.display_name) myPlayer = db.players.find(p=>p.name.toLowerCase()===currentProfile.display_name.toLowerCase());
    if (!myPlayer) return false;

    const when = i => new Date(db.matches[i].date + 'T' + (db.matches[i].time || '00:00'));
    const now = new Date();
    // Meciurile viitoare programate (slot 1 / 2), cel mai apropiat primul
    const slots = [1,2].filter(i => db.matches[i].date && when(i) > now).sort((x,y)=>when(x)-when(y));
    for (const slot of slots) {
        const nm = db.matches[slot];
        // A răspuns deja la acest meci?
        if (nm.confirmedIds.includes(myPlayer.id) || (nm.absentIds||[]).includes(myPlayer.id)) continue;
        // A sărit deja în sesiunea asta?
        if (sessionStorage.getItem(`presence_skip_${currentUser.id}_${slot}_${nm.date}`)) continue;

        let matchStr = when(slot).toLocaleDateString('ro-RO', {weekday:'long', day:'numeric', month:'long'});
        if (nm.time) matchStr += ' · ' + nm.time;
        if (nm.location) matchStr += ' · ' + nm.location;
        if (db.matches[1].date && db.matches[2].date) matchStr = `Meciul ${slot} · ` + matchStr;
        document.getElementById('presenceMatchInfo').textContent = matchStr;
        document.getElementById('presencePlayerName').textContent = `ca ${myPlayer.name}`;
        document.getElementById('presenceOverlay').style.display = 'flex';
        window._presencePlayer = myPlayer;
        window._presenceSlot = slot;
        return true;
    }
    return false;
}

async function respondPresence(present) {
    const myPlayer = window._presencePlayer;
    if (!myPlayer) return;

    const slot = window._presenceSlot || db.activeMatch;
    const nm = db.matches[slot];
    const onBoard = slot === db.activeMatch; // statusul jucătorului urmează doar meciul organizat acum
    if (!nm.absentIds) nm.absentIds = [];

    if (present) {
        // Adaugă la confirmați dacă nu e deja
        if (!nm.confirmedIds.includes(myPlayer.id)) nm.confirmedIds.push(myPlayer.id);
        // Scoate din absenți dacă era
        const absIdx = nm.absentIds.indexOf(myPlayer.id);
        if (absIdx !== -1) nm.absentIds.splice(absIdx, 1);
        // Mută jucătorul în Pe Bancă (așteptând formarea echipelor)
        if (onBoard) { myPlayer.status = 'bench'; await dbUpdatePlayer(myPlayer).catch(()=>{}); }
        showToast(`✅ Prezență confirmată! Te așteptăm, ${myPlayer.name}!`, 'g');
    } else {
        // Adaugă la absenți
        if (!nm.absentIds.includes(myPlayer.id)) nm.absentIds.push(myPlayer.id);
        // Scoate din confirmați dacă era
        const confIdx = nm.confirmedIds.indexOf(myPlayer.id);
        if (confIdx !== -1) nm.confirmedIds.splice(confIdx, 1);
        // Dacă era pe bancă, mută înapoi în activi (point 5)
        if (onBoard && myPlayer.status === 'bench') {
            myPlayer.status = 'active';
            await dbUpdatePlayer(myPlayer).catch(()=>{});
        }
        showToast(`❌ Absență înregistrată. Data viitoare!`);
    }

    document.getElementById('presenceOverlay').style.display = 'none';

    try {
        await dbSaveNextMatch(slot);
    } catch(e) { showToast('⚠️ ' + e.message); }

    render();
    setTimeout(()=>checkPresenceModal(), 400); // dacă mai e un meci la care nu a răspuns, îl întreabă și pe acela
}

function parseMatchDate(dateStr) {
    return parseDateToObj(dateStr);
}

function toggleSection(bodyId, chevronId) {
    const body = document.getElementById(bodyId);
    const chev = document.getElementById(chevronId);
    if (!body) return;
    const isOpen = body.classList.toggle('open');
    if (chev) chev.classList.toggle('open', isOpen);
}

// ── Buton shortcut personalizat (ex: link către /onepiece) ──────────
// Stocat local (localStorage), nu în baza de date — configurabil imediat,
// fără migrare SQL. E per-browser: dacă vrei același shortcut peste tot
// (toate telefoanele/toți jucătorii), spune-mi și îl mutăm în DB.
function loadCustomShortcut(){
    const label = localStorage.getItem('custom_shortcut_label');
    const url = localStorage.getItem('custom_shortcut_url');
    const btn = document.getElementById('customShortcutBtn');
    const editBtn = document.getElementById('customShortcutEditBtn');
    const has = !!(label && url);
    if(btn){
        btn.textContent = has ? '🔗 ' + label : '';
        btn.style.display = has ? 'inline-flex' : 'none';
    }
    if(editBtn){
        editBtn.textContent = has ? '✎' : '➕ Shortcut';
        editBtn.title = has ? `Editează shortcut-ul (acum: ${label} → ${url})` : 'Creează un buton scurtătură personalizat';
    }
}
function openCustomShortcut(){
    const url = localStorage.getItem('custom_shortcut_url');
    if(!url) return;
    // Link relativ (ex: /onepiece) sau absolut (https://...) — ambele merg
    window.location.href = url;
}
function configureCustomShortcut(){
    const curLabel = localStorage.getItem('custom_shortcut_label') || '';
    const curUrl = localStorage.getItem('custom_shortcut_url') || '';
    const label = prompt('Numele butonului (ex: OnePiece):', curLabel);
    if(label === null) return; // anulat
    const url = prompt('Link-ul (ex: /onepiece sau https://exemplu.com):', curUrl);
    if(url === null) return; // anulat
    if(!label.trim() || !url.trim()){
        localStorage.removeItem('custom_shortcut_label');
        localStorage.removeItem('custom_shortcut_url');
        showToast('✅ Shortcut eliminat.');
    } else {
        localStorage.setItem('custom_shortcut_label', label.trim());
        localStorage.setItem('custom_shortcut_url', url.trim());
        showToast(`✅ Shortcut salvat: ${label.trim()}`);
    }
    loadCustomShortcut();
}

async function init(){
    document.getElementById('current-date').innerText=new Date().toLocaleDateString('ro-RO',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
    await registerServiceWorker();
    loadCustomShortcut();

    const { data: { session } } = await sb.auth.getSession();
    if(session?.user){
        await onAuthSuccess(session.user);
    } else {
        document.getElementById('authOverlay').classList.remove('hidden');
    }

    sb.auth.onAuthStateChange(async (event, session) => {
        if(event==='SIGNED_IN' && session?.user && !currentUser){
            await onAuthSuccess(session.user);
        }
        if(event==='SIGNED_OUT'){ currentUser=null; currentProfile=null; }
    });

    window.addEventListener('online',()=>{setConnected(true);if(currentUser)loadAll();});
    window.addEventListener('offline',()=>{arenaSyncVerified=false;setConnected(false);arenaSyncStatus();});
}


// Balance V5 — per-match local controls; no permanent rating changes.
function arenaConstraintKey(){return 'arena-v5:'+String(currentUser?.id||'local')+':'+db.activeMatch+':'+String(db.nextMatch?.date||'none')+':'+String(db.nextMatch?.time||'')+':'+teamFormat;}
function arenaConstraints(){const x=db.nextMatch?.planning?.constraints||{};return {locks:{...(x.locks||{})},form:{...(x.form||{})}};}
function arenaSetConstraints(x){arenaBalanceDraft=null;arenaSyncWrite({constraints:x}).catch(e=>showToast('Blocări nesalvate: '+e.message));}
function arenaClearConstraints(){if(!isAdmin())return;arenaSetConstraints({locks:{},form:{}});arenaOpenConstraints();}
function arenaOpenConstraints(){if(!isAdmin())return;const root=document.getElementById('arenaConstraintsBody'),cfg=arenaConstraints();root.replaceChildren();for(const p of arenaBalancePlayers().sort((a,b)=>a.name.localeCompare(b.name))){const row=document.createElement('div');row.className='ab-v5-row';const label=document.createElement('strong');label.textContent=p.name;const lock=document.createElement('select');lock.setAttribute('aria-label','Echipă fixă '+p.name);lock.add(new Option('Liber',''));arenaBalanceSlots().forEach((k,i)=>lock.add(new Option(teamNames[k]||k,String(i))));lock.value=cfg.locks[p.id]??'';lock.onchange=()=>{const x=arenaConstraints();if(lock.value==='')delete x.locks[p.id];else x.locks[p.id]=Number(lock.value);arenaSetConstraints(x);};const form=document.createElement('select');form.setAttribute('aria-label','Formă fizică '+p.name);for(const [v,t] of [[0,'Normal'],[-5,'Ușor obosit'],[-10,'Obosit'],[5,'Proaspăt']])form.add(new Option(t,String(v)));form.value=cfg.form[p.id]||'0';form.onchange=()=>{const x=arenaConstraints();if(Number(form.value))x.form[p.id]=Number(form.value);else delete x.form[p.id];arenaSetConstraints(x);};if(getPlayerPrimaryGroup(p)==='GK')form.disabled=true;row.append(label,lock,form);root.append(row);}const d=document.getElementById('arenaConstraintsDialog');if(!d.open)d.showModal();}
function arenaShowVariants(variants,before,mode){const dialog=document.getElementById('arenaBalanceDialog'),tabs=document.getElementById('arenaVariantTabs');tabs.replaceChildren();const fp=arenaBalanceFingerprint();const select=i=>{const result=variants[i];arenaBalanceDraft={...result,slot:db.activeMatch,fingerprint:fp,before,mode};document.getElementById('arenaBalanceComparison').textContent=`Acum ${before.empty?'—':before.score+'/100'} → Propunere ${result.quality.score}/100${result.exact?' · optim global pentru criteriul curent':''}`;arenaBalanceDetails(document.getElementById('arenaBalancePreview'),result.teams,result.quality,true);[...tabs.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));};variants.forEach((v,i)=>{const b=document.createElement('button');b.type='button';b.textContent=v.label+' · '+v.quality.score;b.onclick=()=>select(i);tabs.append(b);});select(0);if(!dialog.open)dialog.showModal();}
function arenaSuggestSwap(){if(!isAdmin()||window._isLive||arenaMoveBusy)return;const snap=arenaBalanceSnapshot(),opts=arenaBalanceOptions(),teams=arenaBalanceCurrent(snap),before=ArenaBalance.evaluate(teams,snap.pairs,opts),assigned=teams.flat().map(p=>String(p.id)).sort().join(','),eligible=arenaBalancePlayers().map(p=>String(p.id)).sort().join(',');if(assigned!==eligible||before.empty)return showToast('⚠️ Alocă întâi întregul lot eligibil.');if(teams.some((t,i)=>t.some(p=>Object.hasOwn(opts.locks,p.id)&&opts.locks[p.id]!==i)))return showToast('⚠️ Echipele actuale nu respectă blocările. Generează din nou.');let best=null;for(let a=0;a<teams.length;a++)for(let b=a+1;b<teams.length;b++)for(let i=0;i<teams[a].length;i++)for(let j=0;j<teams[b].length;j++){const x=teams[a][i],y=teams[b][j];if(Object.hasOwn(opts.locks,x.id)||Object.hasOwn(opts.locks,y.id))continue;const copy=teams.map(t=>[...t]);copy[a][i]=y;copy[b][j]=x;const quality=ArenaBalance.evaluate(copy,snap.pairs,opts);if(quality.gkExcess<=before.gkExcess&&quality.cost<before.cost-1e-6&&(!best||quality.cost<best.quality.cost))best={teams:copy,quality,label:x.name+' ↔ '+y.name};}if(!best)return showToast('Nu am găsit un schimb individual care îmbunătățește scorul.');arenaShowVariants([best],before,'smart');}
function arenaCaptainStart(){if(!arenaFixedGKValidate())return;if(!isAdmin()||window._isLive||arenaMoveBusy)return;const snap=arenaBalanceSnapshot(),opts=arenaBalanceOptions(),ids=new Set(arenaBalancePlayers().map(p=>String(p.id))),pool=snap.players.filter(p=>ids.has(String(p.id))),count=teamFormat;if(pool.length<count)return showToast('Lot insuficient.');const teams=Array.from({length:count},()=>[]);pool.forEach(p=>{if(Object.hasOwn(opts.locks,p.id))teams[opts.locks[p.id]]?.push(p);});const caps=teams.map(()=>Math.floor(pool.length/count));teams.map((t,i)=>i).sort((a,b)=>teams[b].length-teams[a].length).slice(0,pool.length%count).forEach(i=>caps[i]++);if(teams.some((t,i)=>t.length>caps[i]))return showToast('Blocările depășesc capacitatea unei echipe.');const remaining=pool.filter(p=>!Object.hasOwn(opts.locks,p.id));const fp=arenaBalanceFingerprint(),root=document.getElementById('arenaCaptainBody'),dialog=document.getElementById('arenaCaptainDialog');let turn=0;const undo=[];const turnOrder=Array.from({length:Math.max(...caps)},(_,r)=>Array.from({length:count},(_,i)=>r%2?count-1-i:i)).flat();function draw(){root.replaceChildren();const q=ArenaBalance.evaluate(teams,snap.pairs,opts);arenaBalanceDetails(root,teams,q,true);const line=document.createElement('p');line.textContent=remaining.length?'Scor provizoriu — lot incomplet. Δ OVR '+q.ratingGap.toFixed(1):'Lot complet · verifică portarii și diferențele înainte de aplicare.';root.append(line);if(!remaining.length){const b=document.createElement('button');b.textContent='Revizuiește și aplică';b.onclick=()=>{if(fp!==arenaBalanceFingerprint())return showToast('Lot modificat. Reîncepe.');dialog.close();arenaShowVariants([{teams:teams.map(t=>[...t]),quality:q,label:'Căpitani'}],ArenaBalance.evaluate(arenaBalanceCurrent(snap),snap.pairs,opts),'smart');};root.append(b);}else{while(turn<turnOrder.length&&teams[turnOrder[turn]].length>=caps[turnOrder[turn]])turn++;const idx=turnOrder[turn];if(idx==null)return;const heading=document.createElement('strong');heading.textContent='Alege pentru '+(teamNames[arenaBalanceSlots()[idx]]||arenaBalanceSlots()[idx])+' (prima alegere poate fi căpitanul)';root.append(heading);const sel=document.createElement('select');sel.add(new Option('Alege jucător',''));remaining.forEach(p=>sel.add(new Option(p.name+' · '+p.rating+(p.group==='GK'?' · GK':''),String(p.id))));const b=document.createElement('button');b.textContent='Alege';b.onclick=()=>{const i=remaining.findIndex(p=>String(p.id)===sel.value);if(i<0)return;const [p]=remaining.splice(i,1);undo.push({idx,p,turn});teams[idx].push(p);turn++;draw();};root.append(sel,b);}if(undo.length){const b=document.createElement('button');b.textContent='Anulează ultima alegere';b.onclick=()=>{const x=undo.pop();teams[x.idx].pop();remaining.push(x.p);turn=x.turn;draw();};root.append(b);}}draw();dialog.showModal();}
async function arenaBalanceAudit(){if(!isAdmin())return;const root=document.getElementById('arenaAuditBody'),dialog=document.getElementById('arenaAuditDialog');root.textContent='Se încarcă…';dialog.showModal();const add=(s)=>{const e=document.createElement('p');e.textContent=s;root.append(e);};root.replaceChildren();const counts=[0,0,0,0];for(const h of db.history){if(h.roundsDetail?.length)continue;const m=String(h.score||'').match(/^\s*(\d+)\s*[:\-]\s*(\d+)\s*$/);if(!m)continue;const d=Math.abs(Number(m[1])-Number(m[2]));counts[d===0?0:d<=2?1:d<=4?2:3]++;}const n=counts.reduce((s,x)=>s+x,0);add('Sezon curent · meciuri simple cu scor de goluri: '+n);add('Egal: '+counts[0]+' · 1–2 goluri: '+counts[1]+' · 3–4: '+counts[2]+' · 5+: '+counts[3]);if(n)add('Meciuri strânse: '+Math.round(100*(counts[0]+counts[1])/n)+'%');add('Turele cu scor de victorii, nu goluri, sunt excluse. Aceste rezultate nu demonstrează efectul V5.');arenaAuditApplied(add);try{const ids=db.history.map(h=>h._dbId).filter(x=>x!=null);const votes=[0,0,0,0,0];for(let i=0;i<ids.length;i+=40){for(let offset=0;;offset+=500){const {data,error}=await sb.from('potm_votes').select('id,balance_feedback').in('match_id',ids.slice(i,i+40)).not('balance_feedback','is',null).order('id').range(offset,offset+499);if(error)throw error;for(const v of data||[])if(v.balance_feedback>=1&&v.balance_feedback<=5)votes[v.balance_feedback-1]++;if((data||[]).length<500)break;}}const total=votes.reduce((s,x)=>s+x,0);add('Feedback POTM · '+total+' evaluări');['Foarte dezechilibrate','Dezechilibrate','Acceptabile','Echilibrate','Foarte echilibrate'].forEach((t,i)=>add(t+': '+votes[i]));}catch(e){add('Feedback indisponibil: '+e.message);}}
async function arenaGenerateVariants(pool,count,pairs,opts,modes){
    if(typeof Worker==='function'){
        let worker;try{worker=new Worker('team-balance-worker.js?v=20261203i1');}catch(_){worker=null;}
        if(worker){return await new Promise((resolve,reject)=>{worker.onmessage=e=>{worker.terminate();e.data.error?reject(new Error(e.data.error)):resolve(e.data.variants);};worker.onerror=e=>{worker.terminate();reject(new Error(e.message||'Motorul de echilibrare nu s-a încărcat. Verifică team-balance-worker.js.'));};worker.postMessage({pool,count,pairs,opts,modes});});}
    }
    const variants=[];for(const [label,mode] of modes){await new Promise(r=>setTimeout(r,0));variants.push({...ArenaBalance.generate(pool,count,pairs,{...opts,mode}),label});}return variants;
}
function arenaAppliedKey(){return 'arena-v5-applied:'+String(currentUser?.id||'local');}
function arenaAppliedRecords(){try{return JSON.parse(localStorage.getItem(arenaAppliedKey())||'[]');}catch(_){return [];}}
function arenaDateKey(v){const d=parseDateToObj(String(v||''));return Number.isFinite(d.getTime())&&d.getTime()!==0?`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`:'';}
function arenaRosterKey(teams){return JSON.stringify(teams.map(t=>t.map(String).sort()).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));}
function arenaRecordApplied(draft){try{const date=arenaDateKey(db.nextMatch.date);if(!date)return;const records=arenaAppliedRecords(),key=arenaConstraintKey(),record={key,date,time:db.nextMatch.time,created:Date.now(),roster:arenaRosterKey(draft.teams.map(t=>t.map(p=>p.id))),format:teamFormat,score:draft.quality.score,variant:draft.label,weights:{...arenaBalanceWeights}};localStorage.setItem(arenaAppliedKey(),JSON.stringify([record,...records.filter(r=>r.key!==key)].slice(0,200)));}catch(e){console.warn('V5 local audit:',e.message);}}
function arenaAuditApplied(add){const records=arenaAppliedRecords().filter(r=>r.format===2),matched=[];for(const r of records){const candidates=db.history.filter(h=>!h.roundsDetail?.length&&arenaDateKey(h.date)===r.date).filter(h=>{const t=[h.orangePlayers||[],h.greenPlayers||[]].map(names=>names.map(n=>identityPlayer(n)?.id));return t.every(x=>x.length&&x.every(id=>id!=null))&&arenaRosterKey(t)===r.roster;});if(candidates.length!==1)continue;const h=candidates[0],m=String(h.score||'').match(/^\s*(\d+)\s*[:\-]\s*(\d+)\s*$/);if(m)matched.push({id:h._dbId,score:r.score,diff:Math.abs(Number(m[1])-Number(m[2]))});}const unique=matched.filter((r,i)=>matched.filter(x=>x.id===r.id).length===1);add('Propuneri V5 salvate pe acest dispozitiv (2 echipe): '+records.length+' · asociate unic cu un rezultat: '+unique.length);for(const [label,lo,hi] of [['Sub 70',0,69],['70–84',70,84],['85–100',85,100]]){const g=unique.filter(r=>r.score>=lo&&r.score<=hi);if(g.length)add(label+': '+g.length+' meciuri · diferență medie '+(g.reduce((s,x)=>s+x.diff,0)/g.length).toFixed(1)+' goluri');}add('Asociere orientativă după data și lotul identic; nu ajustează automat ponderile.');}


// V7.3 — portarii sunt legați de poarta fizică, nu de identitatea echipei.
function arenaFixedGKKey(){return 'arena-fixed-gk:'+String(currentUser?.id||'local')+':'+db.activeMatch+':'+String(db.nextMatch?.date||'')+':'+String(db.nextMatch?.time||'');}
function arenaFixedGKConfig(){return db.nextMatch?.planning?.fixedKeepers||{};}
function arenaFixedGKOn(){return teamFormat===3&&arenaFixedGKConfig().enabled===true;}
function arenaFixedGKCandidates(){const nm=db.nextMatch||{},yes=new Set((nm.confirmedIds||[]).map(String)),no=new Set((nm.absentIds||[]).map(String));return db.players.filter(p=>arenaV6GuestVisible(p)&&!no.has(String(p.id))&&(yes.size||nm.date?yes.has(String(p.id)):['orange','green','bench'].includes(p.status)||arenaFixedGKConfig().orange===String(p.id)||arenaFixedGKConfig().green===String(p.id)));}
function arenaFixedGKIds(){if(!arenaFixedGKOn())return [];const c=arenaFixedGKConfig(),valid=new Set(arenaFixedGKCandidates().map(p=>String(p.id)));return [...new Set([c.orange,c.green].filter(id=>id&&valid.has(String(id))).map(String))];}
function arenaIsFixedGK(id){return arenaFixedGKIds().includes(String(id));}
function arenaFixedGKValidate(){if(!arenaFixedGKOn())return true;if(arenaFixedGKIds().length!==2){showToast('Selectează doi portari ficși diferiți și confirmați.');return false;}return true;}
function arenaFixedGKRender(){const root=document.getElementById('arenaFixedGKPanel');if(!root)return;root.hidden=teamFormat!==3||!isAdmin();if(root.hidden)return;const c=arenaFixedGKConfig();const toggle=document.getElementById('arenaFixedGKToggle');toggle.checked=arenaFixedGKOn();toggle.disabled=!!window._isLive;const fields=document.getElementById('arenaFixedGKFields');fields.hidden=!toggle.checked;const opts=arenaFixedGKCandidates().sort((a,b)=>(getPlayerPrimaryGroup(b)==='GK')-(getPlayerPrimaryGroup(a)==='GK')||a.name.localeCompare(b.name));for(const slot of ['orange','green']){const el=document.getElementById('arenaFixedGK_'+slot);el.replaceChildren(new Option('Alege portar',''));opts.filter(p=>String(p.id)!==String(c[slot==='orange'?'green':'orange']||'')).forEach(p=>el.add(new Option(p.name+(getPlayerPrimaryGroup(p)==='GK'?' · GK':''),String(p.id))));el.value=String(c[slot]||'');el.disabled=!!window._isLive;}document.getElementById('arenaFixedGKCount').textContent=arenaFixedGKIds().length+'/2 portari aleși · nu intră în rotație';}
function arenaFixedGKChange(){if(!isAdmin()||window._isLive||arenaMoveBusy||arenaAttendanceBusy)return;const enabled=document.getElementById('arenaFixedGKToggle').checked;const orange=document.getElementById('arenaFixedGK_orange').value,green=document.getElementById('arenaFixedGK_green').value;arenaBalanceDraft=null;arenaSyncWrite({fixedKeepers:{enabled,orange,green}}).catch(e=>showToast('Portari nesalvați: '+e.message));render();}
function arenaFixedGKStartNote(playingKeys){if(!arenaFixedGKOn())return;const c=arenaFixedGKConfig(),root=document.getElementById('startMatchBody'),box=document.createElement('div');box.style.cssText='padding:10px;border:1px solid #91b9aa;border-radius:10px;background:#e6f3eb;margin:8px 0';const h=document.createElement('strong');h.textContent='🧤 Doi portari ficși — porțile nu se rotesc';box.append(h);for(const [i,slot] of ['orange','green'].entries()){const line=document.createElement('div');line.textContent='Poarta '+(i+1)+' · '+(teamNames[playingKeys[i]]||'—')+' la start: '+(db.players.find(p=>String(p.id)===String(c[slot]))?.name||'Neselectat');box.append(line);}root.prepend(box);}

// V7.4: date-scoped shared match planning. Local storage is used only for explicit migration.
let arenaSyncAvailable=false,arenaSyncVerified=false,arenaSyncPending=0,arenaSyncFailed=null,arenaSyncQueue=Promise.resolve(),arenaSyncReadSeq=0;
function arenaStableJson(x){return JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);}
function arenaApplyPlanning(){const p=db.nextMatch?.planning||{};teamFormat=[2,3,4].includes(p.format)?p.format:2;threeTeamMode=teamFormat>=3;startBenchChoice=p.startingBench||null;const mode=document.getElementById('arenaBalanceMode');if(mode)mode.value=['smart','roles','surprise','deep'].includes(p.mode)?p.mode:'smart';applyTeamFormatUI();}
function arenaRestoreBoard(){const m=db.nextMatch;if(!m?.planning?.boardReady)return;const t=m.teams||{},abs=new Set((m.absentIds||[]).map(String)),confirmed=new Set((m.confirmedIds||[]).map(String));const map=new Map();for(const k of ['orange','green','bench','white','active'])for(const id of t[k]||[])map.set(String(id),k);for(const p of db.players){const id=String(p.id);p.status=abs.has(id)?'active':map.get(id)||(confirmed.has(id)?'bench':'active');}}
function arenaSyncStatus(){const el=document.getElementById('arenaSyncStatus');if(!el)return;el.textContent=!arenaSyncAvailable?'Migrare SQL necesară':!arenaSyncVerified?'⚠ Configurație online neverificată':arenaSyncFailed?'⚠ Nesalvat pe server — reîncearcă':arenaSyncPending?'Se sincronizează…':db.nextMatch?.planning?'✓ Sincronizat pe dispozitive':'Configurare nouă / importă setările vechi';const retry=document.getElementById('arenaSyncRetry');if(retry)retry.hidden=!arenaSyncFailed;if(typeof v8RefreshUI==='function')v8RefreshUI();}
function arenaSyncReady(){if(!arenaSyncAvailable||!arenaSyncVerified||arenaSyncPending||arenaSyncFailed){showToast('Așteaptă salvarea configurației sau folosește Reîncearcă. Verifică migrarea SQL.');return false;}return true;}
function arenaSyncWrite(patch={},board=false,boardOverride=null){
 if(!isAdmin()||!arenaSyncAvailable)return Promise.reject(Error('Rulează sincronizare_v7_4.sql.'));
 if(arenaSyncFailed)return Promise.reject(Error('Există o salvare nereușită. Apasă Reîncearcă.'));
 const slot=db.activeMatch,nm=db.matches[slot],date=nm.date||null;
 const next={...(nm.planning||{format:teamFormat}),...patch};if(board)next.boardReady=true;
 nm.planning=next;const teams=board?(boardOverride||snapshotBoard()):null;if(board){if(!boardOverride)teams.active=db.players.filter(p=>p.status==='active'&&nm.confirmedIds.map(String).includes(String(p.id))).map(p=>p.id);nm.teams=teams;}
 const job={p_slot:slot,p_date:date,p_patch:{...patch,...(board?{boardReady:true}:{}),...(!next.format?{format:teamFormat}:{})},p_board:teams};
 if(!Object.hasOwn(job.p_patch,'format')&&!nm._syncInitialized)job.p_patch.format=teamFormat;
 arenaSyncReadSeq++;arenaSyncPending++;arenaSyncStatus();const run=arenaSyncQueue.then(async()=>{if(arenaSyncFailed)throw Error('Salvare precedentă eșuată');const {error}=await sb.rpc('arena_sync_planning',job);if(error)throw error;nm._syncInitialized=true;});
 arenaSyncQueue=run.catch(e=>{arenaSyncFailed={slot,date,planning:structuredClone(nm.planning),teams:structuredClone(nm.teams)};console.warn('arena sync',e.message);}).finally(()=>{arenaSyncPending--;arenaSyncStatus();});return run;
}
function arenaSyncBoard(){return arenaSyncWrite({},true);}
async function arenaSyncRetry(){const f=arenaSyncFailed;if(!f||arenaSyncPending)return;if(f.slot!==db.activeMatch||f.date!==(db.nextMatch.date||null))return showToast('Meciul s-a schimbat; reîncarcă pagina înainte de a salva.');arenaSyncFailed=null;try{await arenaSyncWrite(f.planning,!!f.planning.boardReady,f.teams);arenaApplyPlanning();arenaRestoreBoard();render();showToast('Configurație sincronizată.');}catch(e){showToast(e.message);}}
async function arenaSyncRefresh(){
 if(arenaDraggedPlayer!==null){arenaDragNeedsRefresh=true;return false;}
 if(!currentUser||arenaSyncPending||arenaSyncFailed||arenaAttendanceBusy||arenaMoveBusy)return false;
 const seq=++arenaSyncReadSeq;const current=()=>{if(arenaDraggedPlayer!==null){arenaDragNeedsRefresh=true;return false;}return seq===arenaSyncReadSeq&&!arenaSyncPending&&!arenaSyncFailed&&!arenaAttendanceBusy&&!arenaMoveBusy;};
 try{const {data,error}=await sb.from('next_match').select('*').in('id',[1,2]);if(error)throw error;if(!current())return false;
  const active=(data||[]).find(r=>r.is_active)||data?.find(r=>r.id===db.activeMatch);const refs=new Set((data||[]).flatMap(r=>[...(r.confirmed_ids||[]),...(r.absent_ids||[]),...Object.values(r.teams||{}).filter(Array.isArray).flat()]).map(String));const known=new Set(db.players.map(p=>String(p.id)));
  const missing=[...refs].filter(id=>!known.has(id));if(missing.length){const {data:extra,error:ee}=await sb.from('players').select('*,ratings(*)').in('id',missing);if(ee)throw ee;if(!current())return false;for(const p of extra||[])if(!known.has(String(p.id)))db.players.push(rowToPlayer(p));}
  if(!active?.planning?.boardReady){const {data:pl,error:pe}=await sb.from('players').select('id,status');if(pe)throw pe;if(!current())return false;(pl||[]).forEach(r=>{const p=db.players.find(x=>String(x.id)===String(r.id));if(p)p.status=r.status;});}
  if(!current())return false;arenaSyncAvailable=(data||[]).some(r=>Object.hasOwn(r,'planning'));arenaSyncVerified=true;applyMatchRows(data);await checkLiveStatus();if(!current())return false;render();renderLobby();updateScenarioBadge();arenaSyncStatus();return true;
 }catch(e){arenaSyncVerified=false;console.warn('sync refresh',e.message);arenaSyncStatus();return false;}
}
async function arenaImportLocal(){if(!isAdmin()||!arenaSyncReady()||window._isLive)return;const m=db.nextMatch;if(m.planning&&!confirm('Înlocuiești configurarea online a acestui meci cu selecțiile vechi de pe acest dispozitiv?'))return;if(!confirm('Importă formatul, portarii și blocările vechi de pe acest dispozitiv pentru meciul selectat?'))return;const read=k=>{try{return JSON.parse(localStorage.getItem(k)||'{}');}catch(_){return {};}};const f=Number(localStorage.getItem('idx_teamformat'))||(localStorage.getItem('idx_3team')==='1'?3:teamFormat);const fmt=[2,3,4].includes(f)?f:2;const ck='arena-v5:'+String(currentUser?.id||'local')+':'+db.activeMatch+':'+String(m.date||'none')+':'+String(m.time||'')+':'+fmt;const legacyKey=(key)=>{if(localStorage.getItem(key)!=null)return key;const alt=key.replace(/(\d\d:\d\d)(:00)?(?=:|$)/,(_m,t,sec)=>sec?t:t+':00');return localStorage.getItem(alt)!=null?alt:key;};const gk=read(legacyKey(arenaFixedGKKey())),c=read(legacyKey(ck));try{await arenaSyncWrite({format:fmt,fixedKeepers:gk,constraints:{locks:c.locks||{},form:c.form||{}},startingBench:null},true);arenaApplyPlanning();render();showToast('Import reușit. Deschide același meci pe telefon.');}catch(e){showToast(e.message);}}
window.addEventListener('focus',()=>{arenaSyncRefresh();if(isAdmin()&&arenaDraggedPlayer===null&&!arenaMoveBusy&&!window._isLive)arenaDynamicRefresh(true).then(ok=>{if(ok&&arenaDraggedPlayer===null&&!arenaMoveBusy)render();});});document.addEventListener('visibilitychange',()=>{if(!document.hidden)arenaSyncRefresh();});
init();
