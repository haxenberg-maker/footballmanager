/**
 * V5: OVR = manual attributes only. Old tags/form/override remain stored, ignored.
 * ═══════════════════════════════════════════════════════════════════
 * smart-rating.js — SINGURA sursă de adevăr pentru rating: sistem
 * stil EA FC / FIFA, scală 1-99 (OVR), cu atribute PAC/SHO/PAS/DRI/
 * DEF/PHY (portar: DIV/HAN/KIC/REF/POS/SPD).
 * ═══════════════════════════════════════════════════════════════════
 *
 * ARHITECTURĂ (v3 — control manual):
 *   - Atributele (PAC/SHO/PAS/DRI/DEF/PHY, respectiv DIV/HAN/KIC/REF/
 *     POS/SPD la portari) NU mai sunt calculate automat din statistici
 *     (goluri/viteză/goluri încasate). Adminul le setează DIRECT, din
 *     modalul jucătorului, cu butoane +/− (vezi eaGetManualAttrs).
 *     Implicit, un jucător fără nimic setat pornește de la
 *     EA_MANUAL_DEFAULT (40) la toate — adminul le ajustează după
 *     cum crede de cuviință.
 *   - Tag-urile rămân — dar acum sunt un BONUS mic peste valoarea
 *     manuală (±EA_TAG_BONUS_CAP puncte per atribut), nu mai sunt
 *     motorul principal. Vezi eaComputeTagBonus.
 *   - REFACTOR (v4 — effects in-line, fără profil extern): tag-ul NU
 *     mai are un "Profil atribute" (impact_profile pe 9 chei abstracte
 *     viteza/tehnica/.../pozitionare) mapat indirect spre PAC/SHO/PAS/
 *     DRI/DEF/PHY. În loc, tag-ul are un obiect `effects` in-line, cu
 *     EXACT cele 6 chei EA (pac/sho/pas/dri/def/phy), aplicate direct,
 *     1-la-1, ca bonus pe atributul cu același nume. Vezi EFFECT_KEYS
 *     și eaComputeTagBonus.
 *   - Base OVR = combinație ponderată (per poziție) din atributele
 *     finale (manual + bonus tag-uri) — neschimbat conceptual.
 *   - Form Rating (Win Rate recent, Chimie, POTM, MVP, Activitate,
 *     Dezechilibru) rămâne un modificator ± separat peste Base OVR —
 *     neschimbat față de varianta anterioară.
 *   - getSmartRating(p) rămâne numele funcției (folosit peste tot în
 *     app.js/setari.html), returnează OVR (1-99, întreg).
 *
 * Încărcat de TOATE paginile (index.html, setari.html, ...) ÎNAINTE
 * de scriptul propriu al fiecărei pagini:
 *   <script src="smart-rating.js"></script>
 *   <script src="app.js?v=..."></script>
 *
 * DEPENDENȚE GLOBALE necesare din pagina care include acest fișier:
 *   - db.players  → array de jucători {name, status, wins, games,
 *                   adminTags, adminRating, manualAttrs,
 *                   lastImbalanceLoss, positionPrimary, role,
 *                   potmCount, mvpCount, ...}
 *   - db.history  → array de meciuri {orangePlayers, greenPlayers,
 *                   blackPlayers, winner, ...}
 *   - tagsConfig  → array de tag-uri configurate {id, type, effects, ...}
 *                   unde effects = {pac,sho,pas,dri,def,phy} (in-line,
 *                   fără profil extern — vezi REFACTOR v4 mai sus)
 *   - POSITIONS   → obiect {COD: {group:'GK'|'DEF'|'MID'|'FWD', ...}}
 *
 * Acest fișier NU face nimic legat de UI (fără HTML, fără DOM) — doar
 * calcul pur.
 */

// "meciuri virtuale" la 50% winrate — shrinkage bayesian, ca un
// jucător cu 1 meci/1 victorie să nu primească același bonus ca unul
// cu 20 din 25.
const WINRATE_PRIOR_GAMES = 8;

// Cele 6 chei EA pe care le poate seta direct un tag, in-line, în
// `tag.effects` — nu mai există un profil intermediar/extern.
const EFFECT_KEYS = ['pac','sho','pas','dri','def','phy'];

// ── Poziție → grup (GK/DEF/MID/FWD) ─────────────────────────────────
const LEGACY_ROLE_MAP = { portar:'GK', fundas:'CB', mijlocas:'CM', atacant:'ST' };
function getPlayerPrimaryPos(p){
    if (p.positionPrimary && POSITIONS[p.positionPrimary]) return p.positionPrimary;
    if (p.role && LEGACY_ROLE_MAP[p.role]) return LEGACY_ROLE_MAP[p.role];
    return null;
}
function getPlayerPrimaryGroup(p){
    const pos = getPlayerPrimaryPos(p);
    return pos ? POSITIONS[pos].group : null;
}

// ── Win Rate, cu shrinkage bayesian ──────────────────────────────────
function getWinrateShrunk(p){
    return (p.wins + WINRATE_PRIOR_GAMES*0.5) / (p.games + WINRATE_PRIOR_GAMES);
}

// ── Tag-uri active (admin-set) ───────────────────────────────────────
function getPlayerActiveTagObjects(p){ return []; } // Legacy tags retained in DB, no active effects/UI.
// ── Chimie (win-rate cu coechipierii) — folosit de Form Rating ──────
function playerWonMatch(h, playerName){
    const inOrange = (h.orangePlayers||[]).includes(playerName);
    const inGreen  = (h.greenPlayers||[]).includes(playerName);
    const inBlack  = (h.blackPlayers||[]).includes(playerName);
    if (!inOrange && !inGreen && !inBlack) return null;

    const w = (h.winner||'').toLowerCase().trim();
    if (!w || w === 'egal') return false;

    if (inOrange) return w.includes('portocaliu') || w.includes('orange');
    if (inGreen)  return w.includes('verde') || w.includes('green');
    if (inBlack)  return w.includes('negru') || w.includes('black');
    return false;
}

function getSynergyScore(pName, mateName){
    let together = 0, wins = 0;
    db.history.forEach(h => {
        const inOrange = (h.orangePlayers||[]).includes(pName) && (h.orangePlayers||[]).includes(mateName);
        const inGreen  = (h.greenPlayers||[]).includes(pName)  && (h.greenPlayers||[]).includes(mateName);
        const inBlack  = (h.blackPlayers||[]).includes(pName)  && (h.blackPlayers||[]).includes(mateName);
        if (!inOrange && !inGreen && !inBlack) return;
        together++;
        const won = playerWonMatch(h, pName);
        if (won === true) wins++;
    });
    if (together < 2) return 0.5;
    return wins / together;
}

function getTeamSynergyBonus(playerName, teammates){
    if (!teammates.length) return 0;
    const scores = teammates.map(m => getSynergyScore(playerName, m.name));
    const avg = scores.reduce((s, v) => s + v, 0) / scores.length;
    return (avg - 0.5) * 1.0;
}

function getCurrentTeammates(p){
    if (!p.status || !['orange','green','bench'].includes(p.status)) return [];
    return db.players.filter(pl => pl.status===p.status && pl.name!==p.name);
}

// ── Performanță Goluri (relativ la grupul de meciuri jucate) ────────
// Înlocuiește vechiul calcul "goluri brute * pondere" dintr-un scor de
// performanță: un jucător cu 5 goluri din 3 meciuri nu e comparabil
// direct cu unul cu 5 goluri din 15 meciuri, deci comparăm fiecare
// jucător cu MEDIA grupului lui de jucători cu ACELAȘI matchesPlayed.
const DEFAULT_GOAL_BONUS_WEIGHT = 0.6; // ia locul fostului `s.goals*0.6`
let GOAL_BONUS_WEIGHT = DEFAULT_GOAL_BONUS_WEIGHT;
const DEFAULT_ASSIST_BONUS_WEIGHT = 0.4; // echivalentul goal bonus weight, dar pentru asisturi
let ASSIST_BONUS_WEIGHT = DEFAULT_ASSIST_BONUS_WEIGHT;

/**
 * computeGoalDeltaScores — primește un array de statistici de jucători
 * `{ name, goals, matchesPlayed, ... }` (de regulă o fereastră de timp:
 * săptămâna curentă, sezonul curent etc.) și întoarce ACELAȘI array,
 * augmentat cu:
 *   - groupAvgGoals: media golurilor jucătorilor cu același matchesPlayed
 *   - deltaGoals:    goluri proprii − groupAvgGoals
 *   - goalScore:     deltaGoals * goalBonusWeight (component în scorul final)
 * Jucătorii cu matchesPlayed=0 nu au grup relevant → deltaGoals=0.
 */
// Sub acest prag, grupul "același nr. exact de meciuri" e prea mic ca să
// însemne ceva statistic — de ex. un jucător cu un nr. UNIC de meciuri
// jucate (nimeni altcineva exact la fel) ajungea comparat DOAR cu el
// însuși, deci media grupului = golurile/asisturile lui, delta mereu 0,
// indiferent cât de bun era (bug real — vezi cazul "Gabi" la asisturi).
const MIN_DELTA_GROUP_SIZE = 3;

function computeGoalDeltaScores(playersStats, goalBonusWeight = GOAL_BONUS_WEIGHT){
    // 1) Grupare după numărul exact de meciuri jucate.
    const groups = {}; // matchesPlayed -> { totalGoals, count }
    playersStats.forEach(s=>{
        const mp = s.matchesPlayed;
        if(!mp) return;
        if(!groups[mp]) groups[mp] = { totalGoals:0, count:0 };
        groups[mp].totalGoals += (s.goals||0);
        groups[mp].count += 1;
    });
    // 2) Medie pe grup: Medie_Goluri_Grup = Total_Goluri_Grup / Numar_Jucatori_Grup
    const avgByGroup = {};
    Object.keys(groups).forEach(mp=>{
        avgByGroup[mp] = groups[mp].count ? groups[mp].totalGoals / groups[mp].count : 0;
    });
    // Rată generală (goluri per meci jucat) pe TOT lotul activ — fallback
    // pentru grupuri sub MIN_DELTA_GROUP_SIZE (vezi comentariul de mai sus).
    const totalGoalsAll = playersStats.reduce((s,x)=>s+(x.goals||0),0);
    const totalMatchesAll = playersStats.reduce((s,x)=>s+(x.matchesPlayed||0),0);
    const globalRate = totalMatchesAll ? totalGoalsAll/totalMatchesAll : 0;
    // 3) Delta + 4) Punctaj_Goluri = deltaGoals * goalBonusWeight
    return playersStats.map(s=>{
        const grp = s.matchesPlayed ? groups[s.matchesPlayed] : null;
        const usedGlobalAvg = !!s.matchesPlayed && (!grp || grp.count < MIN_DELTA_GROUP_SIZE);
        const groupAvg = !s.matchesPlayed ? 0 : (usedGlobalAvg ? globalRate * s.matchesPlayed : avgByGroup[s.matchesPlayed]);
        const deltaGoals = (s.goals||0) - groupAvg;
        return { ...s, groupAvgGoals: groupAvg, deltaGoals, goalScore: deltaGoals * goalBonusWeight, usedGlobalAvg };
    });
}

// ── Totaluri de asisturi per jucător, din istoricul deja încărcat ──
// h.playerAssists ({ playerName: assists }) e populat la procesarea
// meciurilor (vezi loadAll în app.js) — exact "datele existente" cerute,
// nu o sursă nouă.
function getAllPlayersAssistTotals(){
    const totals = {};
    db.history.forEach(h=>{
        Object.entries(h.playerAssists||{}).forEach(([name,a])=>{ totals[name] = (totals[name]||0) + a; });
    });
    return totals;
}

/**
 * computeAssistDeltaScores — analog cu computeGoalDeltaScores, dar pentru
 * asisturi: primește `{ name, assists, matchesPlayed }` per jucător și
 * întoarce ACELAȘI array augmentat cu groupAvgAssists / deltaAssists /
 * assistScore (deltaAssists * assistBonusWeight).
 */
function computeAssistDeltaScores(playersStats, assistBonusWeight = ASSIST_BONUS_WEIGHT){
    const groups = {}; // matchesPlayed -> { totalAssists, count }
    playersStats.forEach(s=>{
        const mp = s.matchesPlayed;
        if(!mp) return;
        if(!groups[mp]) groups[mp] = { totalAssists:0, count:0 };
        groups[mp].totalAssists += (s.assists||0);
        groups[mp].count += 1;
    });
    const avgByGroup = {};
    Object.keys(groups).forEach(mp=>{
        avgByGroup[mp] = groups[mp].count ? groups[mp].totalAssists / groups[mp].count : 0;
    });
    // Rată generală (asisturi per meci jucat) pe TOT lotul activ — fallback
    // pentru grupuri sub MIN_DELTA_GROUP_SIZE (același bug ca la goluri).
    const totalAssistsAll = playersStats.reduce((s,x)=>s+(x.assists||0),0);
    const totalMatchesAll = playersStats.reduce((s,x)=>s+(x.matchesPlayed||0),0);
    const globalRate = totalMatchesAll ? totalAssistsAll/totalMatchesAll : 0;
    return playersStats.map(s=>{
        const grp = s.matchesPlayed ? groups[s.matchesPlayed] : null;
        const usedGlobalAvg = !!s.matchesPlayed && (!grp || grp.count < MIN_DELTA_GROUP_SIZE);
        const groupAvg = !s.matchesPlayed ? 0 : (usedGlobalAvg ? globalRate * s.matchesPlayed : avgByGroup[s.matchesPlayed]);
        const deltaAssists = (s.assists||0) - groupAvg;
        return { ...s, groupAvgAssists: groupAvg, deltaAssists, assistScore: deltaAssists * assistBonusWeight, usedGlobalAvg };
    });
}

// ── Defensivă / Goluri încasate ─────────────────────────────────────
// Media golurilor încasate de echipa jucătorului per meci (rând din
// match_history) la care a participat. Sursa: golurile marcate de
// echipa/echipele ADVERSE în același rând (penalty-urile de departajare
// NU se numără). Rândurile fără date de goluri sunt ignorate (nu se
// presupune 0), ca media să nu fie falsificată.
const DEFAULT_DEFENSE_PENALTY_WEIGHT = 0.5; // puncte OVR per gol/meci peste (−) sau sub (+) media lotului
const DEFAULT_EA_FORM_DEFENSE_CAP    = 3;   // plafon (±) puncte OVR din semnalul defensiv
const DEFAULT_DEFENSE_MIN_GAMES      = 5;   // minim meciuri pentru Top Defensivă ȘI pentru semnalul din Form
let DEFENSE_PENALTY_WEIGHT = DEFAULT_DEFENSE_PENALTY_WEIGHT;
let EA_FORM_DEFENSE_CAP    = DEFAULT_EA_FORM_DEFENSE_CAP;
let DEFENSE_MIN_GAMES      = DEFAULT_DEFENSE_MIN_GAMES;

/** Goluri normale pe culoare {orange,green,black} pentru un rând de istoric; null dacă nu există date. */
function getRowGoalsByTeam(h){
    const COLS = ['orange','green','black'];
    const t = { orange:0, green:0, black:0 };
    // 1) match_goals (h.goalsList) — sursa cea mai sigură
    if (Array.isArray(h.goalsList) && h.goalsList.length){
        let found=false;
        h.goalsList.forEach(g=>{ if(!g.is_penalty && t[g.team]!==undefined){ t[g.team]+=(g.goals||1); found=true; } });
        if (found) return t;
    }
    // 2) total pre-calculat pe echipă
    if (h.teamGoals && COLS.some(c=>(h.teamGoals[c]||0)>0)){
        COLS.forEach(c=>{ t[c]=h.teamGoals[c]||0; });
        return t;
    }
    // 3) golurile din ture (rounds_detail), pt. sesiunile 3 echipe
    if (Array.isArray(h.roundsDetail) && h.roundsDetail.length){
        let found=false;
        h.roundsDetail.forEach(r=>(r.goals||[]).forEach(g=>{ if(t[g.team]!==undefined){ t[g.team]+=1; found=true; } }));
        return found ? t : null;
    }
    // 4) meci simplu 2 echipe: scorul e chiar golurile (Portocaliu:Verde)
    const m = String(h.score||'').match(/^\s*(\d+)\s*:\s*(\d+)\s*$/);
    if (m){ t.orange=parseInt(m[1]); t.green=parseInt(m[2]); return t; }
    return null;
}

/** { numeJucător: { games, conceded } } pentru un sezon (null = sezonul curent). */
function computeGoalsConcededStats(history, seasonName = null){
    const stats = {};
    (history||[]).forEach(h=>{
        if ((h.season||null) !== seasonName) return;
        const tg = getRowGoalsByTeam(h); if(!tg) return;
        const teams = [['orange',h.orangePlayers],['green',h.greenPlayers],['black',h.blackPlayers]]
            .filter(([,pl])=>Array.isArray(pl) && pl.length);
        teams.forEach(([col,pl])=>{
            const conc = teams.reduce((s,[oc])=> oc===col ? s : s + tg[oc], 0);
            pl.forEach(n=>{ const s = stats[n] || (stats[n]={games:0,conceded:0}); s.games++; s.conceded += conc; });
        });
    });
    return stats;
}

/** Depunctare/bonus defensiv: −(media jucătorului − media lotului) × pondere, plafonat. */
function eaComputeDefenseDelta(p){
    if (!DEFENSE_PENALTY_WEIGHT) return { delta:0, note:null };
    const stats = computeGoalsConcededStats(db.history, null);
    const mine = stats[p.name];
    if (!mine || mine.games < DEFENSE_MIN_GAMES) return { delta:0, note:null };
    let tg=0, tm=0;
    Object.values(stats).forEach(s=>{ if(s.games>=DEFENSE_MIN_GAMES){ tg+=s.conceded; tm+=s.games; } });
    if (!tm) return { delta:0, note:null };
    const leagueRate = tg/tm, myRate = mine.conceded/mine.games;
    const raw = -(myRate - leagueRate) * DEFENSE_PENALTY_WEIGHT;
    const delta = Math.round(Math.max(-EA_FORM_DEFENSE_CAP, Math.min(EA_FORM_DEFENSE_CAP, raw)));
    const note = `${mine.conceded} goluri încasate în ${mine.games} meciuri (${myRate.toFixed(1)}/meci) vs media lotului (${leagueRate.toFixed(1)}) → ${delta>=0?'+':''}${delta} OVR`;
    return { delta, note };
}

// ── Activitate recentă (absențe) — folosit de Form Rating ────────────
function getActivityMultiplier(p){
    const recentMatches = db.history.slice(0, 8);
    if (recentMatches.length < 3) return 1.0;
    let absent = 0;
    recentMatches.forEach(h => {
        const played = (h.orangePlayers||[]).includes(p.name) || (h.greenPlayers||[]).includes(p.name) || (h.blackPlayers||[]).includes(p.name);
        if (!played) absent++;
    });
    return Math.max(0.80, 1.0 - absent * 0.06);
}

/**
 * ═══════════════════════════════════════════════════════════════════
 * MOTOR EA FC / FIFA — atribute SETATE MANUAL de admin + bonus mic din
 * tag-uri, OVR pozițional, Weak Foot ★ / Skill Moves ★, Base OVR +
 * Form Rating.
 * ═══════════════════════════════════════════════════════════════════
 */

const EA_ATTR_KEYS = ['PAC','SHO','PAS','DRI','DEF','PHY'];
const GK_ATTR_KEYS = ['DIV','HAN','KIC','REF','POS','SPD'];
const EA_DIRECT_KEYS = ['PAC','SHO','PAS','DRI','DEF','PHY'];

// Valoarea de start pentru un atribut nesetat încă de admin — un
// jucător nou pornește de la un profil "mediu" pe toate, și adminul îl
// ajustează manual din modal.
const EA_MANUAL_DEFAULT = 40;

// Cât de mult poate un tag să tragă (în sus/jos) un atribut — și cât
// de "tare" contează, per unitate de profil. Astea 2 sunt SINGURELE
// cadrane reglabile din panoul de admin acum (restul e control manual
// direct pe jucător).
const DEFAULT_EA_TAG_BONUS_CAP = 8;    // puncte OVR, max per atribut
const DEFAULT_EA_TAG_BONUS_SCALE = 1.0; // multiplicator de intensitate
let EA_TAG_BONUS_CAP = DEFAULT_EA_TAG_BONUS_CAP;
let EA_TAG_BONUS_SCALE = DEFAULT_EA_TAG_BONUS_SCALE;

/**
 * eaGetManualAttrs — valorile SETATE DE ADMIN pentru un jucător (1-99,
 * întregi). Dacă nu s-a setat nimic încă, toate pornesc de la
 * EA_MANUAL_DEFAULT. NU calculează nimic din statistici — e input
 * direct, citit din p.manualAttrs (coloana `manual_attrs`, jsonb).
 */
function eaGetManualAttrs(p, isGk){
    const keys = isGk ? GK_ATTR_KEYS : EA_ATTR_KEYS;
    const saved = p.manualAttrs || {};
    const out = {};
    keys.forEach(k=>{
        const v = parseFloat(saved[k]);
        out[k] = (!isNaN(v)) ? Math.max(1, Math.min(99, Math.round(v))) : EA_MANUAL_DEFAULT;
    });
    return out;
}

/**
 * getPlayerDirectEaProfile — suma `tag.effects` (cele 6 chei EA
 * in-line: pac/sho/pas/dri/def/phy) peste tag-urile ACTIVE ale UNUI
 * SINGUR jucător, NECLAMPUITĂ, cu chei rezultat în format EA
 * (PAC/SHO/PAS/DRI/DEF/PHY) — gata de folosit peste EA_ATTR_KEYS.
 * Fără GK: schema `effects` acoperă doar cele 6 atribute de câmp;
 * portarii nu primesc bonus din tag-uri (ca înainte de refactor,
 * pentru chei GK nu exista mapare directă oricum).
 */
function getPlayerDirectEaProfile(p){
    const profile = {};
    EA_DIRECT_KEYS.forEach(k=>{ profile[k]=0; });
    getPlayerActiveTagObjects(p).forEach(obj=>{
        const fx = obj.tag?.effects || {};
        EFFECT_KEYS.forEach(k=>{
            const v = parseFloat(fx[k]);
            if(!isNaN(v)) profile[k.toUpperCase()] += v;
        });
    });
    return profile;
}

/**
 * eaComputeTagBonus — bonus/penalizare per atribut EA, DOAR din
 * tag-urile active — plafonat la ±EA_TAG_BONUS_CAP puncte. Se adună
 * peste valoarea manuală (eaGetManualAttrs), nu o înlocuiește.
 * Portarii (isGk) nu au bonus din tag-uri: `effects` e definit doar
 * pentru atributele de câmp (PAC/SHO/PAS/DRI/DEF/PHY).
 */
function eaComputeTagBonus(p, isGk){return Object.fromEntries((isGk?GK_ATTR_KEYS:EA_ATTR_KEYS).map(k=>[k,0]));}
/**
 * eaComputeOutfieldAttributes — atributele finale (1-99) ale unui
 * jucător de câmp: manual (setat de admin) + bonus tag-uri, clampuit.
 */
function eaComputeOutfieldAttributes(p){
    const manual = eaGetManualAttrs(p, false);
    const bonus  = eaComputeTagBonus(p, false);
    const out = { _manual: manual, _bonus: bonus };
    EA_ATTR_KEYS.forEach(k=>{ out[k] = Math.max(1, Math.min(99, manual[k] + bonus[k])); });
    return out;
}
/** La fel, pentru portari: DIV/HAN/KIC/REF/POS/SPD. */
function eaComputeGkAttributes(p){
    const manual = eaGetManualAttrs(p, true);
    const bonus  = eaComputeTagBonus(p, true);
    const out = { _manual: manual, _bonus: bonus };
    GK_ATTR_KEYS.forEach(k=>{ out[k] = Math.max(1, Math.min(99, manual[k] + bonus[k])); });
    return out;
}

/** Weak Foot ★ / Skill Moves ★ (1-5), derivate din atributele finale
 * (manual + bonus). Formulă simplă, ușor de recalibrat direct în cod. */
function eaComputeStarRatings(attrs){
    const skillMoves = Math.max(1, Math.min(5, Math.round(1 + (attrs.DRI - 40) / 13)));
    const weakFoot    = Math.max(1, Math.min(5, Math.round(1 + ((attrs.PAS + attrs.SHO)/2 - 40) / 14)));
    return { skillMoves, weakFoot };
}

// ── Matrice de ponderi per poziție (transformă cele 6 atribute în OVR) ──
const EA_POSITION_WEIGHTS = {
    FWD: { PAC:.20, SHO:.35, PAS:.10, DRI:.25, DEF:.02, PHY:.08 },
    MID: { PAC:.12, SHO:.10, PAS:.30, DRI:.25, DEF:.13, PHY:.10 },
    DEF: { PAC:.15, SHO:.03, PAS:.12, DRI:.10, DEF:.45, PHY:.15 },
};

/**
 * eaComputeBaseOVR — OVR (1-99) din atributele finale (manual + bonus
 * tag-uri), ponderat pe poziție. Pentru portari, medie ponderată a
 * atributelor GK.
 */
function eaComputeBaseOVR(p){
    const group = getPlayerPrimaryGroup(p) || 'MID';
    if (group === 'GK'){
        const gk = eaComputeGkAttributes(p);
        const ovr = Math.round((gk.DIV + gk.HAN + gk.REF + gk.POS + gk.KIC*0.6 + gk.SPD*0.4) / 5);
        return { ovr: Math.max(1, Math.min(99, ovr)), group, attrs: gk, isGk: true };
    }
    const attrs = eaComputeOutfieldAttributes(p);
    const weights = EA_POSITION_WEIGHTS[group] || EA_POSITION_WEIGHTS.MID;
    const ovr = Math.round(EA_ATTR_KEYS.reduce((s,k)=> s + attrs[k]*weights[k], 0));
    return { ovr: Math.max(1, Math.min(99, ovr)), group, attrs, isGk: false };
}

/**
 * eaComputeTagImpact — cât Base OVR câștigă/pierde jucătorul DOAR din
 * tag-ul `tagId`, izolat de restul. Delta e ACELAȘI număr indiferent
 * dacă tag-ul e activ acum sau nu (efectul marginal de "a avea
 * tag-ul") — doar `isActive` schimbă cum îl explici în UI.
 */
function eaComputeTagImpact(p, tagId){
    const tid = String(tagId);
    const current = (p.adminTags||[]).map(String);
    const isActive = current.includes(tid);

    const withSet = new Set(current); withSet.add(tid);
    const withoutSet = new Set(current); withoutSet.delete(tid);

    const pWith = { ...p, adminTags: [...withSet] };
    const pWithout = { ...p, adminTags: [...withoutSet] };

    const ovrWith = eaComputeBaseOVR(pWith).ovr;
    const ovrWithout = eaComputeBaseOVR(pWithout).ovr;
    return { delta: ovrWith - ovrWithout, isActive };
}

// ── FORM RATING — modificator ± peste Base OVR ──────────────────────
// Win Rate recent, Chimia cu coechipierii, POTM, MVP, Activitatea
// recentă (absențe), penalizarea de Dezechilibru și Performanța la
// Goluri (relativ la grupul de meciuri jucate) — semnale DE MOMENT,
// nu skill intrinsec (ăla e Base OVR, de mai sus). Toate constantele
// de mai jos sunt VARIABILE (let), reglabile din panoul de admin —
// vezi ALGO_FIELDS mai jos, care le expune UI-ului din Setări.
const DEFAULT_EA_FORM_WINRATE_SCALE  = 14;
const DEFAULT_EA_FORM_WINRATE_CAP    = 6;
const DEFAULT_EA_FORM_CHEM_SCALE     = 8;
const DEFAULT_EA_FORM_CHEM_CAP       = 4;
const DEFAULT_EA_FORM_POTM_SCALE     = 20;
const DEFAULT_EA_FORM_POTM_CAP       = 3;
const DEFAULT_EA_FORM_MVP_SCALE      = 16;
const DEFAULT_EA_FORM_MVP_CAP        = 2;
const DEFAULT_EA_FORM_ACTIVITY_SCALE = 20;
const DEFAULT_EA_FORM_IMBALANCE_PER  = 1.5;
const DEFAULT_EA_FORM_TOTAL_CAP      = 12;
const DEFAULT_EA_FORM_GOALS_CAP      = 4; // plafon puncte OVR din bonusul de goluri
const DEFAULT_EA_FORM_ASSISTS_CAP    = 3; // plafon puncte OVR din bonusul de asisturi
const DEFAULT_CAREER_ACHV_SCALE      = 1;   // puncte OVR per realizare istorică (MVP+POTM+premiu custom)
const DEFAULT_CAREER_ACHV_CAP        = 6;   // plafon puncte OVR din realizări istorice

let EA_FORM_WINRATE_SCALE  = DEFAULT_EA_FORM_WINRATE_SCALE;
let EA_FORM_WINRATE_CAP    = DEFAULT_EA_FORM_WINRATE_CAP;
let EA_FORM_CHEM_SCALE     = DEFAULT_EA_FORM_CHEM_SCALE;
let EA_FORM_CHEM_CAP       = DEFAULT_EA_FORM_CHEM_CAP;
let EA_FORM_POTM_SCALE     = DEFAULT_EA_FORM_POTM_SCALE;
let EA_FORM_POTM_CAP       = DEFAULT_EA_FORM_POTM_CAP;
let EA_FORM_MVP_SCALE      = DEFAULT_EA_FORM_MVP_SCALE;
let EA_FORM_MVP_CAP        = DEFAULT_EA_FORM_MVP_CAP;
let EA_FORM_ACTIVITY_SCALE = DEFAULT_EA_FORM_ACTIVITY_SCALE;
let EA_FORM_IMBALANCE_PER  = DEFAULT_EA_FORM_IMBALANCE_PER;
let EA_FORM_TOTAL_CAP      = DEFAULT_EA_FORM_TOTAL_CAP;
let EA_FORM_GOALS_CAP      = DEFAULT_EA_FORM_GOALS_CAP;
let EA_FORM_ASSISTS_CAP    = DEFAULT_EA_FORM_ASSISTS_CAP;
let CAREER_ACHV_SCALE      = DEFAULT_CAREER_ACHV_SCALE;
let CAREER_ACHV_CAP        = DEFAULT_CAREER_ACHV_CAP;

/**
 * eaComputeCareerAchievementsDelta — bonus DIN AFARA sezonului curent:
 * suma MVP + POTM + premii custom, CUMULATE din TOATE sezoanele
 * (p.careerMvpCount / careerPotmCount / careerAwardsCount, populate la
 * loadAll() din toată istoria + tabelul player_awards). Există EXACT ca
 * să nu se piardă un jucător cu palmares solid, dar cu puține meciuri
 * ÎN SEZONUL CURENT — semnalele POTM/MVP de mai jos sunt rate (premii/
 * meciuri ÎN SEZONUL CURENT) și se pot dilua la 0 dacă a jucat multe
 * meciuri cu un singur premiu; ăsta e complementar, nu diluat de nimic.
 */
function eaComputeCareerAchievementsDelta(p){
    const mvp = p.careerMvpCount||0, potm = p.careerPotmCount||0, awards = p.careerAwardsCount||0;
    const totalCount = mvp + potm + awards;
    if (!totalCount) return { delta:0, note:null };
    const delta = Math.round(Math.min(totalCount * CAREER_ACHV_SCALE, CAREER_ACHV_CAP));
    const note = `${mvp} MVP + ${potm} POTM + ${awards} premii custom — cumulate din TOATE sezoanele`;
    return { delta, note };
}

/**
 * eaComputeGoalBonusDelta — Punctaj_Goluri (deltaGoals * goalBonusWeight)
 * pentru UN jucător, calculat față de grupul TUTUROR jucătorilor cu
 * activitate (games>0) și ACELAȘI număr de meciuri jucate — nu doar
 * fereastra săptămânii (aia rămâne separat, pentru cardul "Echipa
 * Săptămânii"). Plafonat la ±EA_FORM_GOALS_CAP, ca oricare alt semnal
 * de Form Rating.
 */
function eaComputeGoalBonusDelta(p){
    if(!p.games) return { delta:0, note:null };
    const roster = db.players
        .filter(pl=>pl.games>0)
        .map(pl=>({ name: pl.name, goals: pl.totalGoals||0, matchesPlayed: pl.games }));
    const scored = computeGoalDeltaScores(roster, GOAL_BONUS_WEIGHT);
    const mine = scored.find(s=>s.name===p.name);
    if(!mine) return { delta:0, note:null };
    const delta = Math.round(Math.max(-EA_FORM_GOALS_CAP, Math.min(EA_FORM_GOALS_CAP, mine.goalScore)));
    const note = `${mine.goals} goluri din ${p.games} meciuri vs media grupului${mine.usedGlobalAvg?' (medie generală, grup prea mic)':''} (${mine.groupAvgGoals.toFixed(1)}) → ${delta>=0?'+':''}${delta} OVR`;
    return { delta, note };
}

/**
 * eaComputeAssistBonusDelta — analog cu eaComputeGoalBonusDelta, dar pentru
 * asisturi: Punctaj_Asisturi (deltaAssists * assistBonusWeight) pentru UN
 * jucător, față de grupul tuturor jucătorilor cu activitate (games>0) și
 * ACELAȘI număr de meciuri jucate. Plafonat la ±EA_FORM_ASSISTS_CAP.
 */
function eaComputeAssistBonusDelta(p){
    if(!p.games) return { delta:0, note:null };
    const assistTotals = getAllPlayersAssistTotals();
    const roster = db.players
        .filter(pl=>pl.games>0)
        .map(pl=>({ name: pl.name, assists: assistTotals[pl.name]||0, matchesPlayed: pl.games }));
    const scored = computeAssistDeltaScores(roster, ASSIST_BONUS_WEIGHT);
    const mine = scored.find(s=>s.name===p.name);
    if(!mine) return { delta:0, note:null };
    const delta = Math.round(Math.max(-EA_FORM_ASSISTS_CAP, Math.min(EA_FORM_ASSISTS_CAP, mine.assistScore)));
    const note = `${mine.assists} asisturi din ${p.games} meciuri vs media grupului${mine.usedGlobalAvg?' (medie generală, grup prea mic)':''} (${mine.groupAvgAssists.toFixed(1)}) → ${delta>=0?'+':''}${delta} OVR`;
    return { delta, note };
}

function eaComputeFormDelta(p, context = {}){
    if (!p.games || p.games < 3) return { delta:0, signals:[] };
    const signals = [];
    let total = 0;

    const recent = db.history.slice(0, 8);
    let played=0, wins=0;
    recent.forEach(h=>{ const w=playerWonMatch(h,p.name); if(w===null) return; played++; if(w) wins++; });
    if (played >= 3){
        const recentWr = wins/played, baseWr = getWinrateShrunk(p);
        const d = Math.round(Math.max(-EA_FORM_WINRATE_CAP, Math.min(EA_FORM_WINRATE_CAP, (recentWr-baseWr) * EA_FORM_WINRATE_SCALE)));
        if (d){ total+=d; signals.push({icon:'📈', label:'Win Rate (ultimele 8 meciuri)', note:`${Math.round(recentWr*100)}% (${played} meciuri jucate din ultimele 8 ale grupului) vs ${Math.round(baseWr*100)}% general`, delta:d}); }
    }

    const teammates = Array.isArray(context.teammates) ? context.teammates : getCurrentTeammates(p);
    if (teammates.length){
        const chemRaw = getTeamSynergyBonus(p.name, teammates);
        const d = Math.round(Math.max(-EA_FORM_CHEM_CAP, Math.min(EA_FORM_CHEM_CAP, chemRaw * EA_FORM_CHEM_SCALE)));
        if (d){ total+=d; signals.push({icon:'🧪', label:'Chimie', note:`win-rate cu ${teammates.length} coechipieri: ${Math.round((chemRaw+0.5)*100)}%`, delta:d}); }
    }

    const potmRate = (p.potmCount||0)/p.games;
    const dPotm = Math.round(Math.min(potmRate*EA_FORM_POTM_SCALE, EA_FORM_POTM_CAP));
    if (dPotm){ total+=dPotm; signals.push({icon:'⭐', label:'POTM (sezon curent)', note:`${p.potmCount||0} din ${p.games} meciuri jucate în sezonul curent`, delta:dPotm}); }

    const mvpRate = (p.mvpCount||0)/p.games;
    const dMvp = Math.round(Math.min(mvpRate*EA_FORM_MVP_SCALE, EA_FORM_MVP_CAP));
    if (dMvp){ total+=dMvp; signals.push({icon:'👑', label:'MVP (sezon curent)', note:`${p.mvpCount||0} din ${p.games} meciuri jucate în sezonul curent`, delta:dMvp}); }

    const actMult = getActivityMultiplier(p);
    const dAct = Math.round((actMult-1) * EA_FORM_ACTIVITY_SCALE);
    if (dAct){ total+=dAct; signals.push({icon:'📅', label:'Activitate recentă', note: 'absențe în ultimele meciuri', delta:dAct}); }

    const imbalLoss = Math.min(p.lastImbalanceLoss||0, 3);
    const dImbal = imbalLoss>0 ? -Math.round(imbalLoss * EA_FORM_IMBALANCE_PER) : 0;
    if (dImbal){ total+=dImbal; signals.push({icon:'⚠️', label:'Dezechilibru', note:`${imbalLoss} meci(uri) pierdut(e) cu 3+ goluri`, delta:dImbal}); }

    const goalBonus = eaComputeGoalBonusDelta(p);
    if (goalBonus.delta){ total+=goalBonus.delta; signals.push({icon:'⚽', label:'Performanță goluri (sezon curent)', note:goalBonus.note, delta:goalBonus.delta}); }

    const assistBonus = eaComputeAssistBonusDelta(p);
    if (assistBonus.delta){ total+=assistBonus.delta; signals.push({icon:'👟', label:'Performanță asisturi', note:assistBonus.note, delta:assistBonus.delta}); }

    const defense = eaComputeDefenseDelta(p);
    if (defense.delta){ total+=defense.delta; signals.push({icon:'🛡️', label:'Defensivă (goluri încasate)', note:defense.note, delta:defense.delta}); }

    const career = eaComputeCareerAchievementsDelta(p);
    if (career.delta){ total+=career.delta; signals.push({icon:'🏆', label:'Realizări istorice (toate sezoanele)', note:career.note, delta:career.delta}); }

    const clamped = Math.max(-EA_FORM_TOTAL_CAP, Math.min(EA_FORM_TOTAL_CAP, total));
    return { delta: clamped, signals };
}

/**
 * eaGetPlayerCard — punctul de intrare principal pentru UI. Base OVR
 * (manual + bonus tag-uri), Form Rating, Current (=Base+Form),
 * atribute, weak foot/skill moves.
 */
function arenaDynamicDelta(p){const v=Number(p?.dynamicRating??p?.arena_dynamic_rating??0);return Number.isFinite(v)?Math.max(-20,Math.min(20,v)):0;}
function arenaDynamicEffective(base,delta){return Math.max(1,Math.min(99,Number(base)+Number(delta)));}
function arenaDynamicText(v){v=Number(v)||0;return Math.abs(v)<.005?'0':(v>0?'+':'')+v.toFixed(2).replace(/\.?0+$/,'');}
function arenaDynamicColor(v){return v>0?'#238660':v<0?'#b52e35':'#718078';}
function eaGetPlayerCard(p, context = {}){
    const base = eaComputeBaseOVR(p);
    const formResult = { delta:arenaDynamicDelta(p), signals:[] }; // Only the server Elo adjustment affects effective OVR.
    const effective = arenaDynamicEffective(base.ovr,formResult.delta);
    const current = Math.round(effective);
    const stars = base.isGk ? { skillMoves:1, weakFoot:3 } : eaComputeStarRatings(base.attrs);
    return {
        group: base.group,
        isGk: base.isGk,
        baseOVR: base.ovr,
        formDelta: formResult.delta,
        formSignals: formResult.signals,
        currentOVR: current,
        effectiveOVR: effective,
        dynamicRating: formResult.delta,
        attrs: base.attrs, // include _manual și _bonus per atribut
        skillMoves: stars.skillMoves,
        weakFoot: stars.weakFoot,
    };
}

/**
 * eaComputeTeamLineOVR — media Current OVR a unei echipe, per linie de
 * poziție (GK/DEF/MID/FWD).
 */
function eaComputeTeamLineOVR(teamPlayers){
    const lines = { GK:[], DEF:[], MID:[], FWD:[] };
    teamPlayers.forEach(p=>{
        const g = getPlayerPrimaryGroup(p) || 'MID';
        (lines[g]||lines.MID).push(eaGetPlayerCard(p).currentOVR);
    });
    const avg = arr => arr.length ? Math.round(arr.reduce((s,v)=>s+v,0)/arr.length) : null;
    return {
        GK:avg(lines.GK), DEF:avg(lines.DEF), MID:avg(lines.MID), FWD:avg(lines.FWD),
        overall: avg(teamPlayers.map(p=>eaGetPlayerCard(p).currentOVR)),
    };
}

/**
 * getSmartRating — PĂSTRAT ca nume (folosit peste tot în app.js/
 * setari.html), returnează OVR-ul EA (1-99, întreg). `context` e
 * propagat la Chimie — folosit de doBalance() la echilibrarea echipelor.
 */
function getSmartRating(p, context = {}){
    return eaGetPlayerCard(p, context).currentOVR;
}

/**
 * ═══════════════════════════════════════════════════════════════════
 * ALGO_FIELDS — REGISTRU CENTRAL al tuturor "cadranelor" reglabile ale
 * formulei OVR. SINGURUL loc unde se declară un factor nou — panoul de
 * Algoritm din Setări (buildAlgorithmPanel, în app.js/setari.html)
 * generează UI-ul AUTOMAT din acest array, grupat pe `group`, și
 * salvează/încarcă fiecare `key` din/în tabelul Supabase `algo_settings`.
 * Așa rămân sincronizate garantat: OVR-ul calculat, ce vede admin-ul în
 * panou, și ce se salvează în DB — nu mai există liste separate.
 * ═══════════════════════════════════════════════════════════════════
 */
// Tactical descriptors only. No effect on player OVR or individual attributes.
const ARENA_PLAYSTYLES = {
 box_to_box:{label:'Box-to-box',icon:'↕',desc:'Susține atacul și apărarea; efort repetat pe toată lungimea terenului.',group:'field'},
 quick_step:{label:'Exploziv',icon:'⚡',desc:'Accelerații, demarcări și reveniri rapide.',group:'field'},
 pressing:{label:'Pressing',icon:'⏱',desc:'Pune presiune și recuperează rapid mingea.',group:'field'},
 playmaker:{label:'Playmaker',icon:'🎯',desc:'Construiește jocul și creează ocazii prin pase.',group:'field'},
 finisher:{label:'Finalizator',icon:'🥅',desc:'Caută spații și finalizează ocaziile.',group:'field'},
 anchor:{label:'Ancoră defensivă',icon:'🛡',desc:'Acoperă spațiile și protejează ultima linie.',group:'field'},
 ball_carrier:{label:'Conducător de minge',icon:'↗',desc:'Depășește adversari și avansează cu mingea.',group:'field'},
 target:{label:'Pivot',icon:'◆',desc:'Protejează mingea și oferă sprijin cu spatele la poartă.',group:'field'},
 sweeper:{label:'Portar mobil',icon:'↗',desc:'Iese la minge și susține construcția.',group:'GK'},
 shot_stopper:{label:'Shot stopper',icon:'🧤',desc:'Reflexe și intervenții pe linia porții.',group:'GK'},
 distributor:{label:'Distribuitor',icon:'🎯',desc:'Lansează rapid atacuri prin pase și degajări.',group:'GK'}
};
function normalizePlaystyles(values){return [...new Set((Array.isArray(values)?values:[]).filter(v=>typeof v==='string'&&Object.prototype.hasOwnProperty.call(ARENA_PLAYSTYLES,v)))].sort();}
function getPlayerPlaystyles(p){const group=getPlayerPrimaryGroup(p)==='GK'?'GK':'field';return normalizePlaystyles(p.playstyles).filter(k=>ARENA_PLAYSTYLES[k].group===group);}
// Separate weights: affect team generation only, never individual OVR.
function arenaExtraAttrs(p){return Object.fromEntries(['STA','WRK','IQ','TMW'].map(k=>{const n=p.manualAttrs?.[k];return [k,n!=null&&Number.isFinite(Number(n))?Math.max(1,Math.min(99,Math.round(Number(n)))):50];}));}
const ARENA_BALANCE_DEFAULTS = {rating:1.6,positions:5,attributes:1,keepers:1,pace:2.5,mobility:1.5,playstyles:5,collective:1.8,depth:3,diversity:.8,impact:1.6,complement:2.2,endurance:1.2,antistack:2};
const arenaBalanceWeights = {...ARENA_BALANCE_DEFAULTS};
const ARENA_BALANCE_FIELDS = Object.entries({rating:['Diferență de OVR',5],positions:['Distribuție poziții',15],attributes:['Diferențe atribute câmp',5],keepers:['Diferențe atribute portari',5],pace:['Viteză PAC și jucători rapizi',6],mobility:['Mobilitate / efort box-to-box',6],playstyles:['Distribuție PlayStyles',15],collective:['Capacități colective (STA, WRK, IQ, TMW)',8],depth:['Distribuția jucătorilor-cheie și nivelurilor',12],diversity:['Diversitate față de ultimele întâlniri',5],impact:['Impact tactic individual',6],complement:['Complementaritate PlayStyles',8],endurance:['Rezistență spre finalul meciului',6],antistack:['Anti-Stack: distribuția liderilor',8]}).map(([k,[label,max]])=>({key:'balance_v2_'+k,group:'Echilibrare echipe',label,unit:'×',min:0,max,step:.1,default:ARENA_BALANCE_DEFAULTS[k],get:()=>arenaBalanceWeights[k],set:v=>{arenaBalanceWeights[k]=Math.max(0,Math.min(max,Number.isFinite(v)?v:ARENA_BALANCE_DEFAULTS[k]));}}));
const ALGO_FIELDS = ARENA_BALANCE_FIELDS; // Only active controls; historical statistics keep legacy config read-only.
const LEGACY_ALGO_FIELDS = [
    // ── Base OVR — Bonus din Tag-uri ──
    { key:'ea_tag_bonus_cap', group:'🏷️ Bonus Tag-uri (Base OVR)',
      label:'Cât poate un tag să tragă un atribut', unit:'OVR',
      min:0, max:20, step:1, default:DEFAULT_EA_TAG_BONUS_CAP,
      get:()=>EA_TAG_BONUS_CAP, set:v=>{EA_TAG_BONUS_CAP=v;} },
    { key:'ea_tag_bonus_scale', group:'🏷️ Bonus Tag-uri (Base OVR)',
      label:'Intensitatea bonusului de tag-uri', unit:'×',
      min:0, max:3, step:0.1, default:DEFAULT_EA_TAG_BONUS_SCALE,
      get:()=>EA_TAG_BONUS_SCALE, set:v=>{EA_TAG_BONUS_SCALE=v;} },

    // ── Form Rating — Win Rate recent ──
    { key:'ea_form_winrate_scale', group:'📈 Win Rate recent (Form)',
      label:'Cât de mult contează diferența față de media generală', unit:'×',
      min:0, max:30, step:1, default:DEFAULT_EA_FORM_WINRATE_SCALE,
      get:()=>EA_FORM_WINRATE_SCALE, set:v=>{EA_FORM_WINRATE_SCALE=v;} },
    { key:'ea_form_winrate_cap', group:'📈 Win Rate recent (Form)',
      label:'Plafon (±) puncte OVR', unit:'OVR',
      min:0, max:15, step:1, default:DEFAULT_EA_FORM_WINRATE_CAP,
      get:()=>EA_FORM_WINRATE_CAP, set:v=>{EA_FORM_WINRATE_CAP=v;} },

    // ── Form Rating — Chimie ──
    { key:'ea_form_chem_scale', group:'🧪 Chimie cu coechipierii (Form)',
      label:'Intensitatea bonusului de chimie', unit:'×',
      min:0, max:20, step:1, default:DEFAULT_EA_FORM_CHEM_SCALE,
      get:()=>EA_FORM_CHEM_SCALE, set:v=>{EA_FORM_CHEM_SCALE=v;} },
    { key:'ea_form_chem_cap', group:'🧪 Chimie cu coechipierii (Form)',
      label:'Plafon (±) puncte OVR', unit:'OVR',
      min:0, max:10, step:1, default:DEFAULT_EA_FORM_CHEM_CAP,
      get:()=>EA_FORM_CHEM_CAP, set:v=>{EA_FORM_CHEM_CAP=v;} },

    // ── Form Rating — POTM ──
    { key:'ea_form_potm_scale', group:'⭐ POTM (Form)',
      label:'Intensitatea bonusului de POTM', unit:'×',
      min:0, max:40, step:1, default:DEFAULT_EA_FORM_POTM_SCALE,
      get:()=>EA_FORM_POTM_SCALE, set:v=>{EA_FORM_POTM_SCALE=v;} },
    { key:'ea_form_potm_cap', group:'⭐ POTM (Form)',
      label:'Plafon (+) puncte OVR', unit:'OVR',
      min:0, max:10, step:1, default:DEFAULT_EA_FORM_POTM_CAP,
      get:()=>EA_FORM_POTM_CAP, set:v=>{EA_FORM_POTM_CAP=v;} },

    // ── Form Rating — MVP ──
    { key:'ea_form_mvp_scale', group:'👑 MVP (Form)',
      label:'Intensitatea bonusului de MVP', unit:'×',
      min:0, max:40, step:1, default:DEFAULT_EA_FORM_MVP_SCALE,
      get:()=>EA_FORM_MVP_SCALE, set:v=>{EA_FORM_MVP_SCALE=v;} },
    { key:'ea_form_mvp_cap', group:'👑 MVP (Form)',
      label:'Plafon (+) puncte OVR', unit:'OVR',
      min:0, max:10, step:1, default:DEFAULT_EA_FORM_MVP_CAP,
      get:()=>EA_FORM_MVP_CAP, set:v=>{EA_FORM_MVP_CAP=v;} },

    // ── Form Rating — Activitate recentă ──
    { key:'ea_form_activity_scale', group:'📅 Activitate recentă (Form)',
      label:'Cât penalizează absențele recente', unit:'×',
      min:0, max:40, step:1, default:DEFAULT_EA_FORM_ACTIVITY_SCALE,
      get:()=>EA_FORM_ACTIVITY_SCALE, set:v=>{EA_FORM_ACTIVITY_SCALE=v;} },

    // ── Form Rating — Dezechilibru ──
    { key:'ea_form_imbalance_per', group:'⚠️ Dezechilibru (Form)',
      label:'Penalizare per meci pierdut cu 3+ goluri', unit:'OVR/meci',
      min:0, max:5, step:0.1, default:DEFAULT_EA_FORM_IMBALANCE_PER,
      get:()=>EA_FORM_IMBALANCE_PER, set:v=>{EA_FORM_IMBALANCE_PER=v;} },

    // ── Form Rating — Performanță Goluri (NOU) ──
    { key:'goal_bonus_weight', group:'⚽ Performanță Goluri (Form)',
      label:'Pondere per gol peste/sub media grupului (matchesPlayed)', unit:'×',
      min:0, max:3, step:0.1, default:DEFAULT_GOAL_BONUS_WEIGHT,
      get:()=>GOAL_BONUS_WEIGHT, set:v=>{GOAL_BONUS_WEIGHT=v;} },
    { key:'ea_form_goals_cap', group:'⚽ Performanță Goluri (Form)',
      label:'Plafon (±) puncte OVR', unit:'OVR',
      min:0, max:15, step:1, default:DEFAULT_EA_FORM_GOALS_CAP,
      get:()=>EA_FORM_GOALS_CAP, set:v=>{EA_FORM_GOALS_CAP=v;} },

    // ── Form Rating — Performanță Asisturi (NOU) ──
    { key:'assist_bonus_weight', group:'👟 Performanță Asisturi (Form)',
      label:'Pondere per assist peste/sub media grupului (matchesPlayed)', unit:'×',
      min:0, max:3, step:0.1, default:DEFAULT_ASSIST_BONUS_WEIGHT,
      get:()=>ASSIST_BONUS_WEIGHT, set:v=>{ASSIST_BONUS_WEIGHT=v;} },
    { key:'ea_form_assists_cap', group:'👟 Performanță Asisturi (Form)',
      label:'Plafon (±) puncte OVR', unit:'OVR',
      min:0, max:15, step:1, default:DEFAULT_EA_FORM_ASSISTS_CAP,
      get:()=>EA_FORM_ASSISTS_CAP, set:v=>{EA_FORM_ASSISTS_CAP=v;} },

    // ── Form Rating — Defensivă / Goluri încasate (NOU) ──
    { key:'defense_penalty_weight', group:'🛡️ Defensivă / Goluri încasate (Form)',
      label:'Depunctare per gol/meci încasat peste media lotului (sub medie = bonus)', unit:'OVR/gol',
      min:0, max:3, step:0.1, default:DEFAULT_DEFENSE_PENALTY_WEIGHT,
      get:()=>DEFENSE_PENALTY_WEIGHT, set:v=>{DEFENSE_PENALTY_WEIGHT=v;} },
    { key:'ea_form_defense_cap', group:'🛡️ Defensivă / Goluri încasate (Form)',
      label:'Plafon (±) puncte OVR', unit:'OVR',
      min:0, max:15, step:1, default:DEFAULT_EA_FORM_DEFENSE_CAP,
      get:()=>EA_FORM_DEFENSE_CAP, set:v=>{EA_FORM_DEFENSE_CAP=v;} },
    { key:'defense_min_games', group:'🛡️ Defensivă / Goluri încasate (Form)',
      label:'Minim meciuri pentru calificare (Form + Top Defensivă)', unit:'meciuri',
      min:1, max:30, step:1, default:DEFAULT_DEFENSE_MIN_GAMES,
      get:()=>DEFENSE_MIN_GAMES, set:v=>{DEFENSE_MIN_GAMES=v;} },

    // ── Form Rating — Realizări Istorice (NOU — toate sezoanele) ──
    { key:'career_achv_scale', group:'🏆 Realizări Istorice (Form, toate sezoanele)',
      label:'Puncte per realizare (MVP + POTM + premiu custom, cumulate)', unit:'OVR/premiu',
      min:0, max:5, step:0.5, default:DEFAULT_CAREER_ACHV_SCALE,
      get:()=>CAREER_ACHV_SCALE, set:v=>{CAREER_ACHV_SCALE=v;} },
    { key:'career_achv_cap', group:'🏆 Realizări Istorice (Form, toate sezoanele)',
      label:'Plafon (+) puncte OVR', unit:'OVR',
      min:0, max:20, step:1, default:DEFAULT_CAREER_ACHV_CAP,
      get:()=>CAREER_ACHV_CAP, set:v=>{CAREER_ACHV_CAP=v;} },

    // ── Form Rating — Plafon total ──
    { key:'ea_form_total_cap', group:'🧮 Plafon Total Form Rating',
      label:'Suma tuturor semnalelor de mai sus e limitată la (±)', unit:'OVR',
      min:0, max:30, step:1, default:DEFAULT_EA_FORM_TOTAL_CAP,
      get:()=>EA_FORM_TOTAL_CAP, set:v=>{EA_FORM_TOTAL_CAP=v;} },
];

/** Payload gata de trimis la `sb.from('algo_settings').upsert(...)`. */
function algoFieldsPayloadForSave(){
    return ALGO_FIELDS.map(f=>({ key:f.key, value:f.get() }));
}
/** Aplică rândurile citite din `algo_settings` (key,value) peste ALGO_FIELDS. */
function applyAlgoSettingsRows(rows){
    (rows||[]).forEach(row=>{
        const f = [...ALGO_FIELDS,...LEGACY_ALGO_FIELDS].find(x=>x.key===row.key);
        if(!f) return;
        const v = parseFloat(row.value);
        if(!isNaN(v)) f.set(v);
    });
    [...ALGO_FIELDS,...LEGACY_ALGO_FIELDS].forEach(f=>{ if(isNaN(f.get())) f.set(f.default); });
}
/** Resetează toate cadranele la valorile implicite. */
function resetAlgoFieldsToDefaults(){ ALGO_FIELDS.forEach(f=>f.set(f.default)); }
/** Snapshot curent (pt. preview înainte/după și "anulează"). */
function snapshotAlgoFields(){
    const s={}; ALGO_FIELDS.forEach(f=>{ s[f.key]=f.get(); }); return s;
}
function restoreAlgoFieldsSnapshot(snap){
    if(!snap) return;
    ALGO_FIELDS.forEach(f=>{ if(snap[f.key]!=null) f.set(snap[f.key]); });
}
