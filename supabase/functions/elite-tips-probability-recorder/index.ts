import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const HISTORY_PUBLIC_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "sb_publishable_pJHkwxJZTkhm7CglOTPDwA_MSX_MRg0";
const db = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false, autoRefreshToken: false } });
const MODEL_VERSION = "xkp-elite-poisson-v1.0.0";
const MODEL_NAME = "XKP venue-aware weighted Poisson; pre-kickoff ESPN history only";
const ARCHIVE_PREFIX = "ELITE_REFERENCE|";
const MAX_CAPTURE_FIXTURES = 6;
const MAX_SETTLE_FIXTURES = 6;

const LEAGUES: Record<string,string[]> = {
  "turkey league":["tur.1"],"england premier league":["eng.1"],"italy league":["ita.1"],
  "spain league":["esp.1"],"germany league":["ger.1"],"france league":["fra.1"],
  "portugal league":["por.1"],"netherlands league":["ned.1"],"scotland league":["sco.1"],
  "denmark league":["den.1"],"switzerland league":["sui.1"],"belgium league":["bel.1"],
  "greece league":["gre.1"],"champions league":["uefa.champions"],
  "uefa league":["uefa.europa","uefa.europa.conf"],"uefa nationel":["uefa.nations"],
  "champions league women":["uefa.wchampions"],"germany cup":["ger.dfb_pokal"],
  "england efl cup":["eng.league_cup"],"england league cup":["eng.league_cup"],
  "england fa cup":["eng.fa"],"england 1 league":["eng.3"],
  "england championship":["eng.2"],"england champions league":["eng.2"],
  "germany 2 league":["ger.2"],"france 2 league":["fra.2"],"italy b league":["ita.2"],
  "italy cup":["ita.coppa_italia"],"spain 2 league":["esp.2"],"spain segunda":["esp.2"],
  "spain cup":["esp.copa_del_rey"],"netherland 2 league":["ned.2"],
  "netherland cup":["ned.cup"],"netherland league":["ned.1"],
  "brazil league":["bra.1"],"mexico league":["mex.1"],"norway league":["nor.1"],
  "sweden league":["swe.1"],"austria league":["aut.1"],"argentina league":["arg.1"],
  "argentina b league":["arg.2"],"portugal cup":["por.taca.portugal"],"usa league":["usa.1"]
};

function reply(data: unknown, status=200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type":"application/json", "cache-control":"no-store" } });
}
function norm(value: unknown) {
  return String(value??"").replace(/&amp;/gi,"&").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
}
function clean(value: unknown) { return String(value??"").trim(); }
function normalizeDate(value: unknown): string {
  const s=clean(value);
  const iso=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(iso)return iso[1]+"-"+iso[2]+"-"+iso[3];
  const d=s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if(!d)return "";
  const first=Number(d[1]),second=Number(d[2]),year=Number(d[3]);
  const day=s.includes(".")||first>12?first:second,month=s.includes(".")||first>12?second:first;
  if(day<1||day>31||month<1||month>12)return "";
  return year+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0");
}
function lagosToday(now=new Date()): string {
  const p=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const v=Object.fromEntries(p.filter(x=>x.type!=="literal").map(x=>[x.type,x.value]));
  return v.year+"-"+v.month+"-"+v.day;
}
function parseKickoff(date:string,time:unknown): Date|null {
  const m=clean(time).match(/^(\d{1,2}):(\d{2})/);
  if(!m)return null;
  const hh=Number(m[1]),mm=Number(m[2]);
  if(hh>23||mm>59)return null;
  return new Date(date+"T"+String(hh).padStart(2,"0")+":"+String(mm).padStart(2,"0")+":00+01:00");
}
function isLiveOrSettled(status:unknown): boolean {
  const s=clean(status).toLowerCase();
  return s.includes("e3190eb4-3e86-4e9f-aac4-1c5825076a24") ||
    s.includes("4db424f1-8999-4ef7-b67c-1ab77e1477da") ||
    /\b(live|in[-\s]?play|in progress|half[-\s]?time|halftime|extra time|penalt(?:y|ies)|finished|full time|completed|won|lost|cancelled|canceled|abandoned)\b/.test(s);
}
function sourcePending(status:unknown): boolean {
  const s=clean(status).toLowerCase();
  if(isLiveOrSettled(s))return false;
  return !s || s.includes("dca7ade1-99e5-4ac4-8e74-f4cffe2b387b") ||
    ["pending","upcoming","not started","scheduled","not settled"].some(x=>s.includes(x));
}
function isUpcoming(date:string,kickoff:Date|null,now=new Date()): boolean {
  const today=lagosToday(now);
  if(date>today)return true;
  if(date<today||!kickoff)return false;
  return kickoff.getTime()>now.getTime();
}
async function sha256(value:string):Promise<string> {
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
function sourceKey(row:any,date:string):string {
  const coupon=clean(row.coupon_id)||clean(row.coupon_name)+":"+normalizeDate(row.coupon_date);
  return [clean(row.api_category),String(row.api_page??0),coupon,clean(row.match_id),norm(row.selection),date].join("::");
}
function teamSide(value:string,home:string,away:string):"home"|"away"|null {
  const x=norm(value),h=norm(home),a=norm(away);
  const match=(n:string,t:string)=>n===t||(n.length>=6&&t.length>=6&&(n.includes(t)||t.includes(n)));
  if(match(x,h))return "home";
  if(match(x,a))return "away";
  return null;
}
type Rule = { kind:string; market:string; label:string; side?:string; line?:number; min?:number; max?:number; scores?:number[][] };
function parseSelection(selection:string,home:string,away:string):Rule|null {
  const raw=selection.trim(),s=raw.toLowerCase().replace(/[–—]/g,"-").replace(/\s+/g," ");
  if(!s)return null;
  if(/\b(ht|half time|half-time|first half|second half|htft|ht-ft)\b/i.test(s))return null;
  const btts=s.match(/both\s+teams?\s+(?:to\s+)?score\s+(yes|no)/i);
  if(btts)return {kind:"btts",market:"BTTS",label:btts[1].toLowerCase()==="yes"?"Yes":"No",side:btts[1].toLowerCase()};
  if(/\bbtts\s*(yes|no)\b/i.test(s)) {
    const yes=/yes/i.test(s);return {kind:"btts",market:"BTTS",label:yes?"Yes":"No",side:yes?"yes":"no"};
  }
  if(s==="draw"||s==="x")return {kind:"draw",market:"1X2",label:"Draw"};
  if(s==="home"||s==="1"||s==="home wins")return {kind:"team_win",market:"1X2",label:"Home",side:"home"};
  if(s==="away"||s==="2"||s==="away wins")return {kind:"team_win",market:"1X2",label:"Away",side:"away"};
  if(s==="1x"||s==="home or draw")return {kind:"double_chance",market:"Double Chance",label:"1X",side:"1x"};
  if(s==="x2"||s==="away or draw")return {kind:"double_chance",market:"Double Chance",label:"X2",side:"x2"};
  if(s==="12"||s==="home or away")return {kind:"double_chance",market:"Double Chance",label:"12",side:"12"};

  let m=s.match(/^(over|under)\s*(\d+(?:[.,]\d+)?)\s*\+?\s*(?:goals?)?$/i);
  if(!m)m=s.match(/^(over|under)\s*(\d+(?:[.,]\d+)?)\s*\+?\s*goals?$/i);
  if(m){
    const line=Number(m[2].replace(",","."));
    if(!Number.isFinite(line)||Math.abs(line*2-Math.round(line*2))>1e-8)return null;
    return {kind:m[1].toLowerCase()==="over"?"total_over":"total_under",market:"Goals",label:m[1][0].toUpperCase()+m[1].slice(1).toLowerCase()+" "+line,line};
  }
  m=s.match(/^total\s+score\s+(\d+)\s*-\s*(\d+)\s+goals?$/i);
  if(m){const min=Number(m[1]),max=Number(m[2]);if(max<min||max>20)return null;return {kind:"total_range",market:"Goals Range",label:min+"-"+max+" Goals",min,max};}
  m=s.match(/^(.+?)\s+over\s+(\d+(?:[.,]\d+)?)\s*\+?\s*goals?$/i);
  if(m){
    const side=teamSide(m[1],home,away),line=Number(m[2].replace(",","."));
    if(!side||!Number.isFinite(line)||Math.abs(line*2-Math.round(line*2))>1e-8)return null;
    return {kind:"team_total_over",market:"Team Goals",label:(side==="home"?"Home":"Away")+" Over "+line,side,line};
  }
  m=s.match(/^(.+?)\s+under\s+(\d+(?:[.,]\d+)?)\s*\+?\s*goals?$/i);
  if(m){
    const side=teamSide(m[1],home,away),line=Number(m[2].replace(",","."));
    if(!side||!Number.isFinite(line)||Math.abs(line*2-Math.round(line*2))>1e-8)return null;
    return {kind:"team_total_under",market:"Team Goals",label:(side==="home"?"Home":"Away")+" Under "+line,side,line};
  }
  m=s.match(/^(.+?)\s+(-\d+(?:[.,]\d+)?)\s+wins?$/i);
  if(m){
    const side=teamSide(m[1],home,away),handicap=Number(m[2].replace(",","."));
    if(!side||!Number.isFinite(handicap)||Math.abs(handicap*2-Math.round(handicap*2))>1e-8)return null;
    return {kind:"handicap",market:"Asian Handicap",label:(side==="home"?"Home":"Away")+" "+handicap,side,line:handicap};
  }
  m=s.match(/^(.+?)\s+win\s+or\s+draw$/i);
  if(m){
    const side=teamSide(m[1],home,away);
    if(!side)return null;
    return {kind:"team_win_or_draw",market:"Double Chance",label:side==="home"?"1X":"X2",side};
  }
  m=s.match(/^(.+?)\s+wins?$/i);
  if(m){
    const side=teamSide(m[1],home,away);
    if(!side)return null;
    return {kind:"team_win",market:"1X2",label:side==="home"?"Home":"Away",side};
  }
  const scoreMatches=[...s.matchAll(/(\d{1,2})\s*-\s*(\d{1,2})/g)];
  if(scoreMatches.length && (/\bscore\b|\bor\b/.test(s)||/^\d{1,2}\s*-\s*\d{1,2}$/.test(s))){
    const scores=scoreMatches.map(x=>[Number(x[1]),Number(x[2])]);
    if(scores.some(([h,a])=>h>10||a>10))return null;
    const unique=[...new Map(scores.map(pair=>[pair.join("-"),pair])).values()];
    return {kind:"exact_scores",market:"Correct Score",label:unique.map(x=>x.join("-")).join(" or "),scores:unique};
  }
  return null;
}
function avg(values:number[],fallback:number):number {
  return values.length?values.reduce((a,b)=>a+b,0)/values.length:fallback;
}
function weighted(values:number[],fallback:number,decay=.90):number {
  if(!values.length)return fallback;
  const last=values.length-1,weights=values.map((_,i)=>Math.pow(decay,last-i));
  return values.reduce((sum,v,i)=>sum+v*weights[i],0)/weights.reduce((a,b)=>a+b,0);
}
function calculateModel(history:any[],home:string,away:string,fixtureDate:string,kickoff:Date|null) {
  const valid=history.filter(r=>{
    const hs=Number(r.home_score),as=Number(r.away_score),date=normalizeDate(r.date);
    if(!date||!r.home||!r.away||!Number.isFinite(hs)||!Number.isFinite(as)||r.completed!==true)return false;
    if(kickoff&&r.kickoff&&Date.parse(r.kickoff)<kickoff.getTime())return true;
    return date<fixtureDate;
  }).map(r=>({...r,date:normalizeDate(r.date),home_score:Number(r.home_score),away_score:Number(r.away_score)}))
    .sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  const unique=[...new Map(valid.map(m=>[String(m.league_slug||"")+"|"+String(m.id||"")+"|"+m.date+"|"+norm(m.home)+"|"+norm(m.away),m])).values()];
  if(!unique.length)return {error:"No verified pre-kickoff ESPN match history"};
  const leagueHome=Math.max(.2,avg(unique.map(m=>m.home_score),1.45));
  const leagueAway=Math.max(.2,avg(unique.map(m=>m.away_score),1.15));
  function teamRows(team:string,venue:"home"|"away"){
    const name=norm(team);
    const all=unique.filter(m=>norm(m.home)===name||norm(m.away)===name).map(m=>{
      const isHome=norm(m.home)===name;
      return {...m,is_home:isHome,goals_for:isHome?m.home_score:m.away_score,goals_against:isHome?m.away_score:m.home_score};
    });
    const atVenue=all.filter(m=>venue==="home"?m.is_home:!m.is_home);
    const rows=(atVenue.length>=6?atVenue:all).slice(-12);
    return {rows,venue_count:atVenue.length,venue_specific:atVenue.length>=6};
  }
  function shrunk(rows:any[],key:"goals_for"|"goals_against",base:number){
    const sample=weighted(rows.map(m=>m[key]),base,.90),n=rows.length;
    return (sample*n+base*5)/(n+5);
  }
  const homeInfo=teamRows(home,"home"),awayInfo=teamRows(away,"away"),hr=homeInfo.rows,ar=awayInfo.rows;
  if(hr.length<6||ar.length<6)return {error:"Insufficient verified pre-match sample (home "+hr.length+"/6, away "+ar.length+"/6)",home_sample:hr.length,away_sample:ar.length};
  const leagueMean=(leagueHome+leagueAway)/2;
  const homeAttackBase=homeInfo.venue_specific?leagueHome:leagueMean,homeDefenseBase=homeInfo.venue_specific?leagueAway:leagueMean;
  const awayAttackBase=awayInfo.venue_specific?leagueAway:leagueMean,awayDefenseBase=awayInfo.venue_specific?leagueHome:leagueMean;
  const homeAttack=shrunk(hr,"goals_for",homeAttackBase)/homeAttackBase;
  const homeDefense=shrunk(hr,"goals_against",homeDefenseBase)/homeDefenseBase;
  const awayAttack=shrunk(ar,"goals_for",awayAttackBase)/awayAttackBase;
  const awayDefense=shrunk(ar,"goals_against",awayDefenseBase)/awayDefenseBase;
  const eh=Math.max(.05,Math.min(5,leagueHome*homeAttack*awayDefense));
  const ea=Math.max(.05,Math.min(5,leagueAway*awayAttack*homeDefense));
  function poisson(lam:number){
    lam=Math.max(.01,Math.min(8,lam));
    const p=[Math.exp(-lam)];
    for(let k=1;k<=10;k++)p.push(p[k-1]*lam/k);
    p[10]+=Math.max(0,1-p.reduce((a,b)=>a+b,0));
    return p;
  }
  const ph=poisson(eh),pa=poisson(ea),grid=ph.map(h=>pa.map(a=>h*a));
  let homeWin=0,draw=0,awayWin=0,btts=0;
  for(let h=0;h<=10;h++)for(let a=0;a<=10;a++){
    const p=grid[h][a];
    if(h>a)homeWin+=p;else if(h===a)draw+=p;else awayWin+=p;
    if(h>0&&a>0)btts+=p;
  }
  const modelInputs={
    schema:"xkp-elite-football-poisson-inputs-v1",
    league_home_mean:leagueHome,league_away_mean:leagueAway,league_sample_count:unique.length,
    home_recent_matches:hr.map(m=>({id:m.id??null,date:m.date,home:m.home,away:m.away,home_score:m.home_score,away_score:m.away_score,is_home:m.is_home,goals_for:m.goals_for,goals_against:m.goals_against})),
    away_recent_matches:ar.map(m=>({id:m.id??null,date:m.date,home:m.home,away:m.away,home_score:m.home_score,away_score:m.away_score,is_home:m.is_home,goals_for:m.goals_for,goals_against:m.goals_against})),
    parameters:{model_profile:"standard",dixon_coles:false,weight_decay:.90,prior_strength:5,venue_sample_minimum:6,team_history_limit:12,pre_kickoff_only:true},
    derived:{home_attack_base:homeAttackBase,home_defense_base:homeDefenseBase,away_attack_base:awayAttackBase,away_defense_base:awayDefenseBase,home_attack:homeAttack,home_defense:homeDefense,away_attack:awayAttack,away_defense:awayDefense},
    expected_home_goals:eh,expected_away_goals:ea
  };
  return {grid,home_sample:hr.length,away_sample:ar.length,home_venue_sample:homeInfo.venue_count,away_venue_sample:awayInfo.venue_count,expected_home_goals:eh,expected_away_goals:ea,home_win:homeWin,draw,away_win:awayWin,btts,model_inputs:modelInputs};
}
function probabilityFor(rule:Rule,model:any):number|null {
  if(!model?.grid)return null;
  let total=0;
  for(let h=0;h<=10;h++)for(let a=0;a<=10;a++){
    const p=Number(model.grid[h][a]||0);let yes=false;
    switch(rule.kind){
      case "team_win": yes=rule.side==="home"?h>a:a>h;break;
      case "draw": yes=h===a;break;
      case "double_chance": yes=rule.side==="1x"?h>=a:rule.side==="x2"?a>=h:h!==a;break;
      case "team_win_or_draw": yes=rule.side==="home"?h>=a:a>=h;break;
      case "btts": yes=rule.side==="yes"?(h>0&&a>0):(h===0||a===0);break;
      case "total_over": yes=h+a>Number(rule.line);break;
      case "total_under": yes=h+a<Number(rule.line);break;
      case "total_range": yes=h+a>=Number(rule.min)&&h+a<=Number(rule.max);break;
      case "team_total_over": yes=(rule.side==="home"?h:a)>Number(rule.line);break;
      case "team_total_under": yes=(rule.side==="home"?h:a)<Number(rule.line);break;
      case "handicap": yes=rule.side==="home"?h+Number(rule.line)>a:a+Number(rule.line)>h;break;
      case "exact_scores": yes=Boolean(rule.scores?.some(([x,y])=>x===h&&y===a));break;
    }
    if(yes)total+=p;
  }
  return Number.isFinite(total)?Math.max(0,Math.min(1,total)):null;
}
function settleRule(rule:Rule,hs:number,as:number):"WON"|"LOST"|null {
  let won:boolean|null=null;
  switch(rule.kind){
    case "team_win": won=rule.side==="home"?hs>as:as>hs;break;
    case "draw": won=hs===as;break;
    case "double_chance": won=rule.side==="1x"?hs>=as:rule.side==="x2"?as>=hs:hs!==as;break;
    case "team_win_or_draw": won=rule.side==="home"?hs>=as:as>=hs;break;
    case "btts": won=rule.side==="yes"?hs>0&&as>0:hs===0||as===0;break;
    case "total_over": won=hs+as>Number(rule.line);break;
    case "total_under": won=hs+as<Number(rule.line);break;
    case "total_range": won=hs+as>=Number(rule.min)&&hs+as<=Number(rule.max);break;
    case "team_total_over": won=(rule.side==="home"?hs:as)>Number(rule.line);break;
    case "team_total_under": won=(rule.side==="home"?hs:as)<Number(rule.line);break;
    case "handicap": won=rule.side==="home"?hs+Number(rule.line)>as:as+Number(rule.line)>hs;break;
    case "exact_scores": won=Boolean(rule.scores?.some(([x,y])=>x===hs&&y===as));break;
  }
  return won===null?null:won?"WON":"LOST";
}
async function fetchHistory(league:string,teams:string[]):Promise<any> {
  const key=HISTORY_PUBLIC_KEY;
  const response=await fetch(SUPABASE_URL+"/functions/v1/engine-team-history",{
    method:"POST",
    headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
    body:JSON.stringify({league,teams})
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"ESPN history lookup failed ("+response.status+")");
  const aliases=new Map<string,string>();
  for(const item of data.matched_teams||[])if(item?.matched)aliases.set(norm(item.requested),String(item.matched));
  return {...data,aliases};
}
function canonicalTeam(history:any,name:string):string {
  return history?.aliases?.get(norm(name))||name;
}
function findVerifiedResult(history:any,row:any):{home_score:number,away_score:number}|null {
  const home=norm(canonicalTeam(history,row.home)),away=norm(canonicalTeam(history,row.away)),date=normalizeDate(row.match_date);
  const candidates=(history.matches||[]).filter((m:any)=>{
    if(m.completed!==true||normalizeDate(m.date)!==date)return false;
    const h=norm(m.home),a=norm(m.away);
    return (h===home&&a===away)||(h===away&&a===home);
  });
  const unique=[...new Map(candidates.map((m:any)=>[String(m.id)+"|"+m.home_score+"|"+m.away_score,m])).values()];
  if(unique.length!==1)return null;
  const m=unique[0],hs=Number(m.home_score),as=Number(m.away_score);
  if(!Number.isFinite(hs)||!Number.isFinite(as))return null;
  return norm(m.home)===home?{home_score:hs,away_score:as}:{home_score:as,away_score:hs};
}
function archiveIdentity(row:any,hash:string) {
  const category=ARCHIVE_PREFIX+clean(row.api_category);
  const matchId="elite_"+hash.slice(0,48);
  return {category,match_id:matchId,id:"elite_reference::"+hash};
}
async function readActiveRows():Promise<any[]> {
  const out:any[]=[];
  for(let offset=0;offset<12000;offset+=1000){
    const {data,error}=await db.from("elite_tips_predictions")
      .select("id,api_category,api_day,api_page,coupon_id,coupon_name,coupon_date,match_id,home,away,league,match_date,match_time,selection,odds,status,retrieved_at,is_stale")
      .eq("is_stale",false).order("match_date",{ascending:true}).range(offset,offset+999);
    if(error)throw error;
    const batch=data||[];out.push(...batch);if(batch.length<1000)break;
  }
  return out;
}
async function getArchiveByIds(ids:string[]):Promise<Map<string,any>> {
  const out=new Map<string,any>();
  for(let i=0;i<ids.length;i+=100){
    const {data,error}=await db.from("engine_prediction_archive").select("id,category,match_id,status,model,probability,updated_at,created_at,match_date,league,home,away,selection,model_market,model_selection,home_score,away_score,result_source")
      .in("id",ids.slice(i,i+100));
    if(error)throw error;
    for(const row of data||[])out.set(row.id,row);
  }
  return out;
}
async function insertIneligible(row:any,date:string,sourceKeyValue:string,hash:string,reason:string,retryable:boolean,kickoff:Date|null) {
  const identity=archiveIdentity(row,hash);
  const archiveRow={
    ...identity,league:clean(row.league),match_date:date,kickoff:kickoff?.toISOString()??null,
    home:clean(row.home),away:clean(row.away),selection:clean(row.selection),odds:null,
    model_market:null,model_selection:null,probability:null,confidence_percent:null,fair_odds:null,
    home_sample:null,away_sample:null,home_venue_sample:null,away_venue_sample:null,
    expected_home_goals:null,expected_away_goals:null,
    model:(retryable?"RETRYABLE: ":"INELIGIBLE: ")+reason,history_source:"ESPN",
    status:"INELIGIBLE",home_score:null,away_score:null,result_source:null,
    coupon_name:(clean(row.api_category)+" | "+clean(row.coupon_name)).slice(0,240),
    coupon_total_odds:null,updated_at:new Date().toISOString()
  };
  const {error}=await db.from("engine_prediction_archive").upsert(archiveRow,{onConflict:"category,match_id",ignoreDuplicates:true});
  if(error&&error.code!=="23505")throw error;
  return {status:"ineligible",reason,retryable,source_key:sourceKeyValue};
}
async function writeInputSnapshot(hash:string,capturedAt:string,payload:any) {
  // The archive's unique category/match key is the idempotency gate. Avoid
  // scanning the large legacy snapshot table for duplicate keys.
  const key="XKP_ELITE_PROBABILITY_INPUT|"+hash;
  const {error}=await db.from("elite_tips_snapshots").insert({prediction_key:key,snapshot_json:JSON.stringify(payload),retrieved_at:capturedAt});
  if(error)throw error;
}
async function insertVersion(identity:any,capturedAt:string,rule:Rule,model:any,probability:number,sourceRow:any) {
  const version={
    archive_prediction_id:identity.id,category:identity.category,match_id:identity.match_id,
    league:clean(sourceRow.league),match_date:normalizeDate(sourceRow.match_date||sourceRow.coupon_date),
    kickoff:parseKickoff(normalizeDate(sourceRow.match_date||sourceRow.coupon_date),sourceRow.match_time)?.toISOString()??null,
    home:clean(sourceRow.home),away:clean(sourceRow.away),selection:clean(sourceRow.selection),
    model_market:rule.market,model_selection:rule.label,probability,
    confidence_percent:probability*100,fair_odds:Math.max(1.000001,1/probability),
    home_sample:model.home_sample,away_sample:model.away_sample,
    home_venue_sample:model.home_venue_sample,away_venue_sample:model.away_venue_sample,
    expected_home_goals:model.expected_home_goals,expected_away_goals:model.expected_away_goals,
    model:MODEL_NAME,history_source:"ESPN_PREMATCH",prediction_timestamp:capturedAt,model_version:MODEL_VERSION,
    coupon_name:clean(sourceRow.coupon_name)||null,coupon_total_odds:null,
    timestamp_quality:"server_recorded",version_origin:"production_save"
  };
  const {data,error}=await db.from("engine_prediction_versions").insert(version).select("id").maybeSingle();
  if(error&&error.code!=="23505")throw error;
  return data?.id??null;
}
async function captureOne(row:any,date:string,history:any,existing:any|null) {
  const now=new Date(),kickoff=parseKickoff(date,row.match_time),rawSelection=clean(row.selection);
  const sourceKeyValue=sourceKey(row,date),hash=await sha256(sourceKeyValue),identity=archiveIdentity(row,hash);
  if(existing&&existing.status!=="INELIGIBLE")return {status:"already_recorded"};
  if(existing&&existing.model&&!String(existing.model).startsWith("RETRYABLE:"))return {status:"already_ineligible"};
  if(date===lagosToday(now)&&!kickoff)return await insertIneligible(row,date,sourceKeyValue,hash,"Kickoff time unavailable for a same-day fixture",false,null);
  if(!isUpcoming(date,kickoff,now))return await insertIneligible(row,date,sourceKeyValue,hash,"Fixture is no longer safely pre-kickoff",false,kickoff);
  const league=clean(row.league),leagueKey=league.toLowerCase();
  if(!LEAGUES[leagueKey])return await insertIneligible(row,date,sourceKeyValue,hash,"League is outside the independent football history coverage",false,kickoff);
  const rule=parseSelection(rawSelection,clean(row.home),clean(row.away));
  if(!rule)return await insertIneligible(row,date,sourceKeyValue,hash,"Selection market is not supported by the current full-time probability model",false,kickoff);
  if(history?.error)return await insertIneligible(row,date,sourceKeyValue,hash,"ESPN history unavailable: "+String(history.error).slice(0,180),true,kickoff);
  const home=canonicalTeam(history,row.home),away=canonicalTeam(history,row.away);
  const matchedNames=new Set((history?.matched_teams||[]).filter((x:any)=>x?.matched).map((x:any)=>norm(x.requested)));
  if(!home||!away||!matchedNames.has(norm(row.home))||!matchedNames.has(norm(row.away)))
    return await insertIneligible(row,date,sourceKeyValue,hash,"One or both teams could not be matched to ESPN",true,kickoff);
  const model=calculateModel(history.matches||[],home,away,date,kickoff);
  if(model.error)return await insertIneligible(row,date,sourceKeyValue,hash,model.error,true,kickoff);
  const probability=probabilityFor(rule,model);
  if(probability===null||!Number.isFinite(probability)||probability<=0||probability>1)
    return await insertIneligible(row,date,sourceKeyValue,hash,"Model did not produce a valid market probability",true,kickoff);
  const capturedAt=new Date().toISOString();
  if(kickoff&&Date.parse(capturedAt)>=kickoff.getTime())
    return await insertIneligible(row,date,sourceKeyValue,hash,"Kickoff passed while model calculation was running",false,kickoff);
  const inputSnapshot={
    schema:"xkp-elite-probability-record-v1",source_prediction_key:sourceKeyValue,
    source_category:clean(row.api_category),source_prediction_id:row.id,source_match_id:clean(row.match_id),
    source_coupon_id:clean(row.coupon_id),coupon_name:clean(row.coupon_name),api_page:row.api_page,api_day:row.api_day,
    source_retrieved_at:row.retrieved_at??null,home:clean(row.home),away:clean(row.away),league,
    match_date:date,match_time:clean(row.match_time),selection:rawSelection,market_rule:rule,
    probability,model_version:MODEL_VERSION,model_name:MODEL_NAME,captured_at:capturedAt,
    model_inputs:model.model_inputs
  };
  const archiveRow={
    ...identity,league,match_date:date,kickoff:kickoff?.toISOString()??null,home:clean(row.home),away:clean(row.away),
    selection:rawSelection,odds:null,model_market:rule.market,model_selection:rule.label,
    probability,confidence_percent:probability*100,fair_odds:Math.max(1.000001,1/probability),
    home_sample:model.home_sample,away_sample:model.away_sample,home_venue_sample:model.home_venue_sample,
    away_venue_sample:model.away_venue_sample,expected_home_goals:model.expected_home_goals,
    expected_away_goals:model.expected_away_goals,model:MODEL_NAME,history_source:"ESPN_PREMATCH",status:"MODEL_ESTIMATE",
    home_score:null,away_score:null,result_source:null,coupon_name:(clean(row.api_category)+" | "+clean(row.coupon_name)).slice(0,240),
    coupon_total_odds:null,created_at:capturedAt,updated_at:capturedAt
  };
  let inserted=false;
  if(existing&&existing.status==="INELIGIBLE"){
    const {data,error}=await db.from("engine_prediction_archive").update({
      ...archiveRow,created_at:existing.created_at??capturedAt,updated_at:capturedAt
    }).eq("id",identity.id).eq("status","INELIGIBLE").like("model","RETRYABLE:%").select("id").maybeSingle();
    if(error)throw error;
    inserted=Boolean(data?.id);
  }else{
    const {data,error}=await db.from("engine_prediction_archive").insert(archiveRow).select("id").maybeSingle();
    if(error&&error.code!=="23505")throw error;
    inserted=Boolean(data?.id);
  }
  if(!inserted)return {status:"already_recorded"};
  await writeInputSnapshot(hash,capturedAt,inputSnapshot);
  await insertVersion(identity,capturedAt,rule,model,probability,row);
  return {status:"captured",source_key:sourceKeyValue,probability,market:rule.market,selection:rule.label};
}
async function buildHistoryBatches(fixtures:any[],maxFixtures:number) {
  const groups=new Map<string,any[]>();
  for(const fixture of fixtures){
    const league=clean(fixture.league);
    if(!LEAGUES[league.toLowerCase()])continue;
    if(!groups.has(league))groups.set(league,[]);
    groups.get(league)!.push(fixture);
  }
  const batches:any[]=[];
  for(const [league,items] of groups){
    for(let i=0;i<Math.min(items.length,maxFixtures);i+=12){
      const part=items.slice(i,i+12),teams=[...new Set(part.flatMap(x=>[clean(x.home),clean(x.away)]).filter(Boolean))];
      if(teams.length<2)continue;
      batches.push({league,fixtures:part,teams});
    }
  }
  const results=await Promise.all(batches.map(async batch=>{
    try{return {...batch,history:await fetchHistory(batch.league,batch.teams),error:null}}
    catch(error){return {...batch,history:null,error:error instanceof Error?error.message:"ESPN lookup failed"}}
  }));
  const byFixture=new Map<string,any>();
  for(const batch of results)for(const fixture of batch.fixtures){
    const key=[batch.league,normalizeDate(fixture.match_date),norm(fixture.home),norm(fixture.away)].join("|");
    byFixture.set(key,batch.history?{...batch.history,error:null}:{error:batch.error});
  }
  return byFixture;
}
function fixtureKey(row:any):string {
  return [clean(row.league),normalizeDate(row.match_date||row.coupon_date),norm(row.home),norm(row.away)].join("|");
}
async function ensureMissingVersions() {
  const {data:archives,error}=await db.from("engine_prediction_archive")
    .select("id,category,match_id,league,match_date,kickoff,home,away,selection,model_market,model_selection,probability,confidence_percent,fair_odds,home_sample,away_sample,home_venue_sample,away_venue_sample,expected_home_goals,expected_away_goals,model,history_source,coupon_name,created_at,updated_at,status")
    .like("category",ARCHIVE_PREFIX+"%").not("probability","is",null)
    .in("status",["MODEL_ESTIMATE","WON","LOST"]).order("updated_at",{ascending:true}).limit(500);
  if(error)throw error;
  const rows=archives||[];
  if(!rows.length)return 0;
  const ids=rows.map((r:any)=>r.id),existing=new Set<string>();
  for(let i=0;i<ids.length;i+=100){
    const {data,error:versionError}=await db.from("engine_prediction_versions").select("archive_prediction_id").in("archive_prediction_id",ids.slice(i,i+100));
    if(versionError)throw versionError;
    for(const v of data||[])existing.add(v.archive_prediction_id);
  }
  let repaired=0;
  for(const row of rows){
    if(existing.has(row.id))continue;
    const capturedAt=row.updated_at||row.created_at||new Date().toISOString();
    const version={
      archive_prediction_id:row.id,category:row.category,match_id:row.match_id,league:row.league,
      match_date:row.match_date,kickoff:row.kickoff,home:row.home,away:row.away,selection:row.selection,
      model_market:row.model_market,model_selection:row.model_selection,probability:Number(row.probability),
      confidence_percent:Number(row.confidence_percent),fair_odds:Number(row.fair_odds),
      home_sample:row.home_sample,away_sample:row.away_sample,home_venue_sample:row.home_venue_sample,
      away_venue_sample:row.away_venue_sample,expected_home_goals:row.expected_home_goals,
      expected_away_goals:row.expected_away_goals,model:row.model,history_source:row.history_source||"ESPN_PREMATCH",
      prediction_timestamp:capturedAt,model_version:MODEL_VERSION,coupon_name:row.coupon_name||null,
      coupon_total_odds:null,
      // This repair reconstructs only the probability summary from the mutable archive.
      // It does not recreate original feature inputs or prove the original capture time.
      // Calibration must exclude these rows until complete original evidence exists.
      timestamp_quality:"recovered_from_archive",version_origin:"partial_input_recovery"
    };
    const {error:insertError}=await db.from("engine_prediction_versions").insert(version);
    if(insertError&&insertError.code!=="23505")throw insertError;
    const hash=String(row.id).split("::")[1]||await sha256(row.id);
    const recovery={
      schema:"xkp-elite-probability-record-v1",record_type:"partial_version_recovery",
      recovery_note:"The probability and model summary were preserved in the archive. Detailed recent-match input rows were not saved during the initial capture attempt; this recovery record is explicitly partial.",
      archive_id:row.id,source_category:String(row.category).replace(ARCHIVE_PREFIX,""),
      match_id:row.match_id,league:row.league,match_date:row.match_date,home:row.home,away:row.away,
      selection:row.selection,model_market:row.model_market,model_selection:row.model_selection,
      probability:Number(row.probability),model_version:MODEL_VERSION,model_name:row.model,
      home_sample:row.home_sample,away_sample:row.away_sample,
      expected_home_goals:row.expected_home_goals,expected_away_goals:row.expected_away_goals,
      captured_at:capturedAt
    };
    const {error:snapshotError}=await db.from("elite_tips_snapshots").insert({
      prediction_key:"XKP_ELITE_PROBABILITY_RECOVERY|"+hash,
      snapshot_json:JSON.stringify(recovery),retrieved_at:capturedAt
    });
    if(snapshotError)console.error("Partial input recovery snapshot failed",snapshotError);
    repaired++;
  }
  return repaired;
}
async function settlePending() {
  const today=lagosToday();
  const {data,error}=await db.from("engine_prediction_archive")
    .select("id,category,match_id,league,match_date,home,away,selection,model_market,model_selection,status")
    .like("category",ARCHIVE_PREFIX+"%").eq("status","MODEL_ESTIMATE").lte("match_date",today)
    .order("match_date",{ascending:true}).limit(120);
  if(error)throw error;
  const rows=data||[],fixtures=[...new Map(rows.map(r=>[fixtureKey(r),r])).values()].slice(0,MAX_SETTLE_FIXTURES);
  if(!fixtures.length)return {checked:0,settled:0};
  const histories=await buildHistoryBatches(fixtures,MAX_SETTLE_FIXTURES);
  let settled=0;
  for(const row of rows){
    if(!fixtures.some(f=>fixtureKey(f)===fixtureKey(row)))continue;
    const history=histories.get(fixtureKey(row));if(!history||history.error)continue;
    const score=findVerifiedResult(history,row);if(!score)continue;
    const rule=parseSelection(row.selection,row.home,row.away);if(!rule)continue;
    const outcome=settleRule(rule,score.home_score,score.away_score);if(!outcome)continue;
    const {data:update,error:updateError}=await db.from("engine_prediction_archive").update({
      status:outcome,home_score:score.home_score,away_score:score.away_score,
      result_source:"ESPN",updated_at:new Date().toISOString()
    }).eq("id",row.id).eq("status","MODEL_ESTIMATE").select("id").maybeSingle();
    if(updateError)throw updateError;
    if(update?.id)settled++;
  }
  return {checked:fixtures.length,settled};
}
async function runRecorder() {
  const now=new Date(),today=lagosToday(now),rows=await readActiveRows();
  const candidates=new Map<string,any>();
  for(const row of rows){
    const date=normalizeDate(row.match_date||row.coupon_date);
    if(!date||date<today||!row.match_id||!row.home||!row.away||!sourcePending(row.status))continue;
    const kickoff=parseKickoff(date,row.match_time);
    if(!isUpcoming(date,kickoff,now))continue;
    const key=sourceKey(row,date),prior=candidates.get(key);
    if(!prior||row.api_day===true||String(row.retrieved_at||"")>String(prior.retrieved_at||""))candidates.set(key,{...row,_date:date,_source_key:key});
  }
  const candidateRows=[...candidates.values()].sort((a,b)=>{
    const ka=parseKickoff(a._date,a.match_time)?.getTime()??Date.parse(a._date+"T23:59:00+01:00");
    const kb=parseKickoff(b._date,b.match_time)?.getTime()??Date.parse(b._date+"T23:59:00+01:00");
    return ka-kb;
  });
  const hashes=await Promise.all(candidateRows.map(r=>sha256(r._source_key)));
  const ids=candidateRows.map((r,i)=>archiveIdentity(r,hashes[i]).id);
  const existing=await getArchiveByIds(ids);
  const eligibleForHistory:any[]=[];
  let ineligibleWritten=0,skipped=0;
  for(let i=0;i<candidateRows.length;i++){
    const row=candidateRows[i],archive=existing.get(ids[i]);
    if(archive&&archive.status!=="INELIGIBLE"){skipped++;continue}
    if(archive&&archive.model&&!String(archive.model).startsWith("RETRYABLE:")){skipped++;continue}
    const rule=parseSelection(clean(row.selection),clean(row.home),clean(row.away));
    const league=clean(row.league),date=row._date,kickoff=parseKickoff(date,row.match_time);
    if(date===today&&!kickoff){
      await insertIneligible(row,date,row._source_key,hashes[i],"Kickoff time unavailable for a same-day fixture",false,null);ineligibleWritten++;continue;
    }
    if(!LEAGUES[league.toLowerCase()]){
      await insertIneligible(row,date,row._source_key,hashes[i],"League is outside independent football history coverage",false,kickoff);ineligibleWritten++;continue;
    }
    if(!rule){
      await insertIneligible(row,date,row._source_key,hashes[i],"Selection market is not supported by the full-time Poisson model",false,kickoff);ineligibleWritten++;continue;
    }
    eligibleForHistory.push({...row,_hash:hashes[i],_archive:archive??null});
  }
  const fixtureMap=new Map<string,any>();
  for(const row of eligibleForHistory)if(!fixtureMap.has(fixtureKey(row)))fixtureMap.set(fixtureKey(row),row);
  const captureFixtures=[...fixtureMap.values()].slice(0,MAX_CAPTURE_FIXTURES);
  const histories=await buildHistoryBatches(captureFixtures,MAX_CAPTURE_FIXTURES);
  let captured=0,retryable=0;
  for(const row of eligibleForHistory){
    if(!captureFixtures.some(f=>fixtureKey(f)===fixtureKey(row)))continue;
    const history=histories.get(fixtureKey(row));
    const result=await captureOne(row,row._date,history,row._archive);
    if(result.status==="captured")captured++;
    else if(result.retryable)retryable++;
    else if(result.status==="ineligible")ineligibleWritten++;
    else skipped++;
  }
  const versionsRepaired=await ensureMissingVersions();
  const settlement=await settlePending();
  return {source_rows:rows.length,upcoming_distinct_selections:candidateRows.length,fixtures_considered:captureFixtures.length,versions_repaired:versionsRepaired,
    probabilities_captured:captured,ineligible_records_written:ineligibleWritten,retryable_waiting:retryable,
    already_recorded_or_skipped:skipped,settlement};
}

Deno.serve(async(req:Request)=>{
  if(req.method!=="POST")return reply({error:"POST required"},405);
  const apiKey=req.headers.get("apikey")??"",bearer=(req.headers.get("authorization")??"").replace(/^Bearer\s+/i,"");
  if(!SERVICE_ROLE||apiKey!==SERVICE_ROLE||bearer!==SERVICE_ROLE)return reply({error:"Internal service authorization required"},401);
  try{
    const body=await req.json().catch(()=>({}));
    if(body?.action!=="run")return reply({error:"Unsupported action"},400);
    const result=await runRecorder();
    return reply({message:"Elite probability recorder completed",model_version:MODEL_VERSION,result});
  }catch(error){
    console.error("Elite probability recorder failed",error);
    return reply({error:error instanceof Error?error.message:"Probability recorder failed"},500);
  }
});
