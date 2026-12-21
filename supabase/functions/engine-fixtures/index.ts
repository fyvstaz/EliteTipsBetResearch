// Synchronized from Supabase production Edge Function version 5 on 2026-12-09.
const ALLOWED_ORIGINS=new Set(["https://fyvstaz.github.io"]);
const LEAGUES:Record<string,string[]> = {
 "Turkey League":["tur.1"],"England Premier League":["eng.1"],"Italy League":["ita.1"],
 "Spain League":["esp.1"],"Germany League":["ger.1"],"France League":["fra.1"],
 "Portugal League":["por.1"],"Netherlands League":["ned.1"],"Scotland League":["sco.1"],
 "Denmark League":["den.1"],"Switzerland League":["sui.1"],"Belgium League":["bel.1"],
 "Greece League":["gre.1"],"Champions League":["uefa.champions"],
 "Uefa League":["uefa.europa","uefa.europa.conf"],"Uefa Nationel":["uefa.nations"],
 "Champions League Women":["uefa.wchampions"],"Germany Cup":["ger.dfb_pokal"],
 "England EFL Cup":["eng.league_cup"],"England League Cup":["eng.league_cup"],
 "England FA Cup":["eng.fa"],"England 1 League":["eng.3"],"England Championship":["eng.2"],
 "Germany 2 League":["ger.2"],"France 2 League":["fra.2"],"Italy B League":["ita.2"],
 "Italy Cup":["ita.coppa_italia"],"Spain 2 League":["esp.2"],"Spain Cup":["esp.copa_del_rey"],
 "Netherland 2 League":["ned.2"],"Netherland Cup":["ned.cup"],
 "Brazil League":["bra.1"],"Mexico League":["mex.1"],"Norway League":["nor.1"],
 "Sweden League":["swe.1"],"Austria League":["aut.1"],"Argentina League":["arg.1"],"Argentina B League":["arg.2"],"Portugal Cup":["por.taca.portugal"],"USA League":["usa.1"]
};
function cors(req:Request){const origin=req.headers.get("origin")??"";return {"access-control-allow-origin":ALLOWED_ORIGINS.has(origin)?origin:"https://fyvstaz.github.io","access-control-allow-headers":"authorization, apikey, content-type","access-control-allow-methods":"POST, OPTIONS","access-control-max-age":"86400","vary":"Origin"}}
function reply(req:Request,data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{...cors(req),"content-type":"application/json","cache-control":"no-store"}})}
async function getJson(url:string){const r=await fetch(url,{headers:{accept:"application/json","user-agent":"EliteTipsResearch/1.0"}});if(!r.ok)throw new Error("ESPN HTTP "+r.status);return await r.json()}
function previousDate(date:string){const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10)}
function localDate(value:string){return new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value))}
function localTime(value:string){return new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(value))}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors(req)});
 if(req.method!=="POST")return reply(req,{error:"POST required"},405);
 const origin=req.headers.get("origin")??"",apiKey=req.headers.get("apikey")??"",bearer=(req.headers.get("authorization")??"").replace(/^Bearer\s+/i,"");
 if(!(apiKey.startsWith("sb_publishable_")||apiKey.startsWith("eyJ"))||bearer!==apiKey||(origin&&!ALLOWED_ORIGINS.has(origin)))return reply(req,{error:"Unauthorized"},401);
 try{
  const body=await req.json(),targetDate=String(body?.date??"");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)||Number.isNaN(Date.parse(targetDate+"T00:00:00Z")))return reply(req,{error:"A local date in YYYY-MM-DD format is required"},400);
  const dates=[targetDate,previousDate(targetDate)];
  const jobs=Object.entries(LEAGUES).flatMap(([league,slugs])=>slugs.flatMap(slug=>dates.map(date=>({league,slug,date}))));
  const responses=await Promise.all(jobs.map(async job=>{try{const data=await getJson("https://site.api.espn.com/apis/site/v2/sports/soccer/"+job.slug+"/scoreboard?dates="+job.date.replace(/-/g,""));if(data?.code)return {job,events:[],error:String(data.message??"ESPN scoreboard unavailable")};return {job,events:Array.isArray(data?.events)?data.events:[],error:null}}catch(error){return {job,events:[],error:error instanceof Error?error.message:"Scoreboard request failed"}}}));
  const byId=new Map<string,any>(),coverage=new Map<string,any>();
  for(const result of responses){const {league,slug,date}=result.job;if(!coverage.has(league))coverage.set(league,{league,slugs:LEAGUES[league],dates:[],events:0,errors:[]});const item=coverage.get(league);item.dates.push(date);item.events+=result.events.length;if(result.error)item.errors.push({slug,error:result.error});
   for(const event of result.events){const comp=event?.competitions?.[0]??{},competitors=comp.competitors??[],home=competitors.find((x:any)=>x.homeAway==="home"),away=competitors.find((x:any)=>x.homeAway==="away");if(!home||!away)continue;const kickoff=String(event.date??comp.date??"");if(!kickoff)continue;const status=comp.status??event.status??{},type=status.type??{},id=String(event.id??comp.id??"");if(!id)continue;
    byId.set(slug+"::"+id,{id,league,league_slug:slug,date:localDate(kickoff),local_date:localDate(kickoff),kickoff,match_time:localTime(kickoff),home:String(home.team?.displayName??home.team?.name??""),away:String(away.team?.displayName??away.team?.name??""),home_score:home.score?.value??home.score?.displayValue??home.score??null,away_score:away.score?.value??away.score?.displayValue??away.score??null,state:String(type.state??""),status:String(type.description??type.detail??type.name??""),completed:type.completed===true,source:"ESPN"});
   }
  }
  const allEvents=[...byId.values()],events=allEvents.filter(e=>e.local_date===targetDate),fixtures=events.filter(e=>e.state==="pre"&&!e.completed).sort((a,b)=>String(a.kickoff).localeCompare(String(b.kickoff)));
  return reply(req,{source:"ESPN",date:targetDate,generated_at:new Date().toISOString(),fixtures,scanned_events:events.length,live_excluded:events.filter(e=>e.state==="in").length,completed_excluded:events.filter(e=>e.completed).length,coverage:[...coverage.values()],supported_competitions:Object.keys(LEAGUES).length,fixture_slugs:jobs.length/2});
 }catch(error){console.error("ESPN fixture feed failed",error);return reply(req,{error:error instanceof Error?error.message:"ESPN fixture lookup failed"},502)}
});