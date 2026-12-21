import { MODEL_VERSION, fitOpponentAdjustedPoisson, predictFootballMarkets, normalizeTeamName } from "../_shared/football-model-v2.mjs";
import { predictFootballMarketsV1Baseline } from "../_shared/football-model-v1-baseline.mjs";
import { MARKET_ROUTER_VERSION, routeFootballMarkets } from "../_shared/football-market-router.mjs";

// Shadow-only Our Engine endpoint. It reads ESPN data and returns candidate forecasts.
// It does not call or write to the Elite Reference Feed or the production prediction archive.
const ALLOWED_ORIGINS = new Set(["https://fyvstaz.github.io"]);
const LEAGUES = {
  "England Premier League":"eng.1","Spain League":"esp.1","Germany League":"ger.1",
  "Italy League":"ita.1","France League":"fra.1","Netherlands League":"ned.1",
  "Portugal League":"por.1","Scotland League":"sco.1","England Championship":"eng.2",
  "Germany 2 League":"ger.2"
};
const V2_OPTIONS = Object.freeze({ halfLifeDays: 90, ridge: 0.75, step: 0.45, iterations: 32, interceptRidge: 0 });
const cors=(req:Request)=>{
  const origin=req.headers.get("origin")??"";
  return {"access-control-allow-origin":ALLOWED_ORIGINS.has(origin)?origin:"https://fyvstaz.github.io",
    "access-control-allow-headers":"content-type, x-shadow-token","access-control-allow-methods":"POST, OPTIONS",
    "access-control-max-age":"86400","vary":"Origin"};
};
const reply=(req:Request,data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors(req),"content-type":"application/json","cache-control":"no-store"}});
const isIsoDate=(value:unknown)=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value??"")))return false;
  const parsed=new Date(String(value)+"T00:00:00Z");
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===String(value);
};
const localDate=(value:string)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
const norm=(value:unknown)=>String(value??"").replace(/&amp;/gi,"&").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
const scoreValue=(value:any):any=>value&&typeof value==="object"?value.value??value.displayValue??null:value??null;
const responseCache=new Map<string,{expiresAt:number;data:any}>();
const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
const sha256Hex=async(value:string)=>{
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
};
const getJson=async (url:string):Promise<any>=>{
  const cached=responseCache.get(url);
  if(cached&&cached.expiresAt>Date.now())return cached.data;
  let lastError:any;
  for(let attempt=0;attempt<3;attempt++){
    try{
      const response=await fetch(url,{headers:{accept:"application/json","user-agent":"OurEngineV2Shadow/1.0"},signal:AbortSignal.timeout(15000)});
      if(response.status===429||response.status>=500){lastError=new Error("ESPN HTTP "+response.status);if(attempt<2)await sleep(350*(2**attempt));continue;}
      if(!response.ok)throw new Error("ESPN HTTP "+response.status);
      const data=await response.json();
      const ttl=url.includes("/scoreboard?")?60_000:30*60_000;
      responseCache.set(url,{expiresAt:Date.now()+ttl,data});
      return data;
    }catch(error){lastError=error;if(attempt<2)await sleep(350*(2**attempt));}
  }
  throw lastError??new Error("ESPN request failed");
};
async function mapLimit(items:any[],limit:number,fn:(item:any,index:number)=>Promise<any>):Promise<any[]>{
  const out=new Array(items.length);let cursor=0;
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{
    while(true){const i=cursor++;if(i>=items.length)return;try{out[i]=await fn(items[i],i);}catch(error){out[i]={error:error instanceof Error?error.message:"Request failed"};}}
  }));
  return out;
}
function previousDate(date:string){const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10);}

Deno.serve(async (req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors(req)});
  if(req.method!=="POST")return reply(req,{error:"POST required"},405);
  const origin=req.headers.get("origin")??"";
  if(origin&&!ALLOWED_ORIGINS.has(origin))return reply(req,{error:"Origin not allowed"},403);
  const expectedToken=Deno.env.get("ENGINE_V2_SHADOW_TOKEN")??"";
  if(expectedToken.length<32)return reply(req,{error:"Shadow endpoint is not configured"},503);
  const suppliedToken=req.headers.get("x-shadow-token")??"";
  if(suppliedToken!==expectedToken)return reply(req,{error:"Unauthorised shadow request"},401);
  try{
    const body:any=await req.json(),date=String(body?.date??"");
    if(!isIsoDate(date))return reply(req,{error:"A real Lagos-local YYYY-MM-DD calendar date is required"},400);
    const targetYear=Number(date.slice(0,4));
    const seasons:number[]=Array.isArray(body?.seasons)?[...new Set((body.seasons as unknown[]).map(Number))]:[targetYear-1,targetYear];
    if(seasons.length<1||seasons.length>2||seasons.some(y=>!Number.isInteger(y)||y<2010||y>targetYear))return reply(req,{error:"Provide one or two valid season years"},400);
    const base="https://site.api.espn.com/apis/site/v2/sports/soccer/";
    const scoreboardJobs=Object.entries(LEAGUES).flatMap(([league,slug])=>[date,previousDate(date)].map(day=>({league,slug,day})));
    const scoreboardResults=await mapLimit(scoreboardJobs,10,job=>getJson(base+job.slug+"/scoreboard?dates="+job.day.replace(/-/g,"")));
    const fixturesById=new Map<string,any>(),scoreboardErrors:any[]=[];
    for(let i=0;i<scoreboardResults.length;i++){
      const result=scoreboardResults[i],job=scoreboardJobs[i];
      if(result?.error){scoreboardErrors.push({league:job.league,date:job.day,error:result.error});continue;}
      for(const event of result?.events??[]){
        const competition=event?.competitions?.[0]??{},competitors=competition.competitors??[];
        const home=competitors.find((x:any)=>x.homeAway==="home"),away=competitors.find((x:any)=>x.homeAway==="away");
        if(!home||!away)continue;
        const kickoff=String(event.date??competition.date??"");
        if(!kickoff||localDate(kickoff)!==date)continue;
        const status=competition.status??event.status??{},type=status.type??{};
        if(type.state!=="pre"||type.completed===true)continue;
        const id=String(event.id??competition.id??"");if(!id)continue;
        fixturesById.set(job.slug+"::"+id,{id,league:job.league,league_slug:job.slug,date,kickoff,
          home:String(home.team?.displayName??home.team?.name??""),away:String(away.team?.displayName??away.team?.name??"")});
      }
    }
    const fixtures:any[]=[...fixturesById.values()].sort((a,b)=>a.kickoff.localeCompare(b.kickoff));
    if(!fixtures.length)return reply(req,{source:"Our Engine",model_version:MARKET_ROUTER_VERSION,component_model_versions:{v1:"venue-aware-weighted-poisson-v1-frozen-baseline",v2:MODEL_VERSION},v2_options:V2_OPTIONS,date,generated_at:new Date().toISOString(),fixture_count:0,prediction_count:0,predictions:[],message:"No upcoming fixtures for the requested date",scoreboard_errors:scoreboardErrors});
    const groups=new Map<string,any>();
    for(const fixture of fixtures){
      if(!groups.has(fixture.league))groups.set(fixture.league,{slug:fixture.league_slug,fixtures:[],teams:new Set()});
      const group=groups.get(fixture.league);group.fixtures.push(fixture);group.teams.add(fixture.home);group.teams.add(fixture.away);
    }
    // Fetch team directories first, then use one global concurrency limit for all schedules.
    const groupEntries=[...groups.entries()];
    const directories=await mapLimit(groupEntries,5,async([league,group]:[string,any])=>{
      const directory=await getJson(base+group.slug+"/teams?limit=1000");
      const directoryTeams:any[]=(directory?.sports?.[0]?.leagues?.[0]?.teams??[]).map((x:any)=>x?.team).filter(Boolean);
      const matched=[...group.teams].map(name=>{
        const key=norm(name),exact=directoryTeams.find((t:any)=>[t.displayName,t.name,t.location,t.shortDisplayName].some((v:any)=>norm(v)===key));
        const fuzzy=exact??directoryTeams.find((t:any)=>[t.displayName,t.name,t.location,t.shortDisplayName].some((v:any)=>{const n=norm(v);return n.length>=6&&(n.includes(key)||key.includes(n));}));
        return {name,team:fuzzy??null};
      });
      const unique=[...new Map(matched.filter(x=>x.team).map(x=>[String(x.team.id),x.team])).values()];
      return {league,slug:group.slug,requestedTeams:group.teams.size,matched,unique};
    });
    const scheduleJobs:any[]=[];
    for(const directory of directories)for(const team of directory.unique)for(const season of seasons)scheduleJobs.push({...directory,team,season});
    const scheduleResults=await mapLimit(scheduleJobs,12,job=>getJson(base+job.slug+"/teams/"+job.team.id+"/schedule?season="+job.season));
    const matchesByLeague=new Map<string,Map<string,any>>(groupEntries.map(([league])=>[league,new Map<string,any>()]));
    const coverage=new Map<string,any>(directories.map((d:any)=>[d.league,{league:d.league,requested_teams:d.requestedTeams,matched_teams:d.unique.length,
      schedule_requests:d.unique.length*seasons.length,completed_results:0,schedule_errors:[],unmatched_teams:d.matched.filter((x:any)=>!x.team).map((x:any)=>x.name)}]));
    for(let i=0;i<scheduleResults.length;i++){
      const result=scheduleResults[i],job=scheduleJobs[i],stats=coverage.get(job.league)!;
      if(result?.error){stats.schedule_errors.push({team:job.team.displayName??job.team.name,season:job.season,error:result.error});continue;}
      const targetMap=matchesByLeague.get(job.league)!;
      for(const event of result?.events??[]){
        const competition=event?.competitions?.[0]??{},competitors=competition.competitors??[];
        const home=competitors.find((x:any)=>x.homeAway==="home"),away=competitors.find((x:any)=>x.homeAway==="away");
        if(!home||!away)continue;
        const kickoff=String(event.date??competition.date??"");if(!kickoff)continue;
        const status=competition.status??event.status??{},type=status.type??{};
        const hs=scoreValue(home.score),as=scoreValue(away.score);
        if(!(type.completed===true||type.state==="post")||hs===null||as===null||!Number.isFinite(Number(hs))||!Number.isFinite(Number(as)))continue;
        const id=String(event.id??competition.id??"");if(!id)continue;
        targetMap.set(job.slug+"::"+id,{id,league:job.league,league_slug:job.slug,season:job.season,date:localDate(kickoff),
          home:String(home.team?.displayName??home.team?.name??""),away:String(away.team?.displayName??away.team?.name??""),
          home_score:Number(hs),away_score:Number(as)});
      }
    }
    const histories=new Map<string,any[]>();
    for(const [league,map] of matchesByLeague){const rows=[...map.values()];histories.set(league,rows);coverage.get(league)!.completed_results=rows.length;}
    const fitByLeague=new Map<string,any>();
    for(const [league,matches] of histories)fitByLeague.set(league,fitOpponentAdjustedPoisson(matches,date,V2_OPTIONS));
    const historyFingerprints=new Map<string,string>();
    const fingerprintFor=async(league:string,priorHistory:any[])=>{
      if(historyFingerprints.has(league))return historyFingerprints.get(league)!;
      const canonical=JSON.stringify(priorHistory.slice().sort((a:any,b:any)=>a.date.localeCompare(b.date)||String(a.id).localeCompare(String(b.id))).map((m:any)=>[m.id,m.date,m.home,m.away,m.home_score,m.away_score]));
      const fingerprint=await sha256Hex(canonical);
      historyFingerprints.set(league,fingerprint);
      return fingerprint;
    };
    const predictions:any[]=await Promise.all(fixtures.map(async(fixture:any)=>{
      const fit=fitByLeague.get(fixture.league);
      const prediction=predictFootballMarkets(fit,fixture.home,fixture.away,{minimumLeagueMatches:50,minimumMatches:6});
      const allHistory=histories.get(fixture.league)??[];
      const priorHistory=allHistory.filter((match:any)=>match.date<date);
      const v1Prediction=prediction?predictFootballMarketsV1Baseline(priorHistory,fixture.home,fixture.away):null;
      const routed=routeFootballMarkets(v1Prediction,prediction);
      const homeKey=normalizeTeamName(fixture.home),awayKey=normalizeTeamName(fixture.away);
      const homeSample=fit?.appearances.get(homeKey)??0,awaySample=fit?.appearances.get(awayKey)??0;
      const historyFingerprint=prediction?await fingerprintFor(fixture.league,priorHistory):null;
      const modelInputs=prediction&&fit?{
        schema:"xkp-football-opp-adjusted-poisson-v2",
        as_of_date_exclusive:date,
        history_source:"ESPN",
        history_match_count:fit.trainingMatchCount,
        history_fingerprint:historyFingerprint,
        target_fixture:{id:fixture.id,league:fixture.league,home:fixture.home,away:fixture.away,date:fixture.date},
        mu_home:fit.muHome,mu_away:fit.muAway,
        attack:Object.fromEntries(fit.attack),defence:Object.fromEntries(fit.defence),
        appearances:Object.fromEntries(fit.appearances),
        parameters:fit.options,
        v1_model_version:v1Prediction?.modelVersion??null,
        v2_model_version:prediction?.modelVersion??null,
        market_router_version:routed?.modelVersion??null,
        market_routing_policy:routed?.routingPolicy??null,
        market_model_versions:routed?.marketModelVersions??null
      }:null;
      return {fixture_id:fixture.id,league:fixture.league,league_slug:fixture.league_slug,date:fixture.date,kickoff:fixture.kickoff,
        home:fixture.home,away:fixture.away,model_version:routed?.modelVersion??MARKET_ROUTER_VERSION,
        sport:"football",model:"our-engine-market-router-v1-candidate",history_source:"ESPN",
        sample_quality:routed?"sufficient":"insufficient",home_venue_sample:null,away_venue_sample:null,
        home_used_all_venues:true,away_used_all_venues:true,rho:prediction?.dixonColesRho??0,
        feature_snapshot_schema:"xkp-model-inputs-v1",model_inputs:modelInputs,
        component_model_versions:{v1:v1Prediction?.modelVersion??null,v2:prediction?.modelVersion??null},
        market_model_versions:routed?.marketModelVersions??null,market_routing_policy:routed?.routingPolicy??null,
        as_of_date_exclusive:date,status:routed?"shadow_candidate":"insufficient_history",
        expected_home_goals:prediction?.expectedHomeGoals??null,expected_away_goals:prediction?.expectedAwayGoals??null,
        home_sample:homeSample,away_sample:awaySample,training_match_count:fit?.trainingMatchCount??0,
        history_fingerprint:historyFingerprint,markets:routed?.markets??null,
        raw_v1_markets:v1Prediction?.markets??null,raw_v2_markets:prediction?.markets??null};
    }));
    return reply(req,{source:"Our Engine",model_version:MARKET_ROUTER_VERSION,component_model_versions:{v1:"venue-aware-weighted-poisson-v1-frozen-baseline",v2:MODEL_VERSION},v2_options:V2_OPTIONS,date,generated_at:new Date().toISOString(),
      as_of_rule:"Only completed ESPN results with Africa/Lagos date strictly before the fixture date are used.",
      fixture_count:fixtures.length,prediction_count:predictions.filter(x=>x.status==="shadow_candidate").length,
      history_coverage:[...coverage.values()],scoreboard_errors:scoreboardErrors,
      persistence:"disabled: shadow-only endpoint; no production archive writes",predictions});
  }catch(error){console.error("Our Engine v2 shadow forecast failed",error);return reply(req,{error:error instanceof Error?error.message:"Candidate forecast failed",source:"Our Engine",model_version:MODEL_VERSION},502);}
});
