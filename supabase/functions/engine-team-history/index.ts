// Synchronized from Supabase production Edge Function version 5 on 2026-12-09.
const ALLOWED_ORIGINS = new Set(["https://fyvstaz.github.io"]);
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
  "sweden league":["swe.1"],"austria league":["aut.1"],"argentina league":["arg.1"],"argentina b league":["arg.2"],"portugal cup":["por.taca.portugal"],"usa league":["usa.1"]
};
function cors(req:Request) {
  const origin=req.headers.get("origin")??"";
  return {"access-control-allow-origin":ALLOWED_ORIGINS.has(origin)?origin:"https://fyvstaz.github.io",
    "access-control-allow-headers":"authorization, apikey, content-type",
    "access-control-allow-methods":"POST, OPTIONS","access-control-max-age":"86400","vary":"Origin"};
}
function reply(req:Request,data:unknown,status=200) {
  return new Response(JSON.stringify(data),{status,headers:{...cors(req),"content-type":"application/json","cache-control":"no-store"}});
}
function norm(value:unknown) {
  return String(value??"").replace(/&amp;/gi,"&").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
}
function localDate(value:string) { return new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value)); }
function scoreValue(value:any) { if(value&&typeof value==="object")return value.value??value.displayValue??null;return value??null; }
async function getJson(url:string) {
  const response=await fetch(url,{headers:{accept:"application/json","user-agent":"EliteTipsResearch/1.0"}});
  if(!response.ok)throw new Error("ESPN HTTP "+response.status+" for "+url);
  return await response.json();
}
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors(req)});
  if(req.method!=="POST")return reply(req,{error:"POST required"},405);
  const origin=req.headers.get("origin")??"",apiKey=req.headers.get("apikey")??"",bearer=(req.headers.get("authorization")??"").replace(/^Bearer\s+/i,"");
  const keyFormat=apiKey.startsWith("sb_publishable_")||apiKey.startsWith("eyJ");
  if(!keyFormat||bearer!==apiKey||(origin&&!ALLOWED_ORIGINS.has(origin)))return reply(req,{error:"Unauthorized"},401);
  try{
    const body=await req.json(),league=String(body?.league??"").trim(),slugs=LEAGUES[league.toLowerCase()];
    const requested=Array.isArray(body?.teams)?body.teams.map((x:unknown)=>String(x??"").trim()).filter(Boolean):[];
    if(!slugs||requested.length<2||requested.length>30)return reply(req,{error:"Supported league and 2–30 team names required",supported_leagues:Object.keys(LEAGUES)},400);
    const competitions=await Promise.all(slugs.map(async(slug)=>{
      try{
        const directory=await getJson("https://site.api.espn.com/apis/site/v2/sports/soccer/"+slug+"/teams?limit=1000");
        const teams=(directory?.sports?.[0]?.leagues?.[0]?.teams??[]).map((x:any)=>x?.team).filter(Boolean);
        const matched=requested.map(name=>{
          const key=norm(name),exact=teams.find((t:any)=>[t.displayName,t.name,t.location,t.shortDisplayName].some((v:any)=>norm(v)===key));
          const fuzzy=exact??teams.find((t:any)=>[t.displayName,t.name,t.location,t.shortDisplayName].some((v:any)=>{const n=norm(v);return n.length>=6&&(n.includes(key)||key.includes(n));}));
          return {requested:name,team:fuzzy??null,slug};
        });
        const found=matched.filter(x=>x.team),unique=[...new Map(found.map(x=>[String(x.team.id),x.team])).values()];
        const schedules=await Promise.all(unique.map(async(team:any)=>{
          try{
            const data=await getJson("https://site.api.espn.com/apis/site/v2/sports/soccer/"+slug+"/teams/"+team.id+"/schedule");
            return {slug,team:team.displayName??team.name,events:Array.isArray(data?.events)?data.events:[],error:null};
          }catch(error){return {slug,team:team.displayName??team.name,events:[],error:error instanceof Error?error.message:"Schedule fetch failed"}}
        }));
        return {slug,matched,schedules,error:null};
      }catch(error){return {slug,matched:[],schedules:[],error:error instanceof Error?error.message:"Competition lookup failed"}}
    }));
    const matchedByRequest=new Map<string,{requested:string,matched:string|null,id:string|null,slug:string|null}>();
    const byId=new Map<string,any>(),scheduleErrors:any[]=[];
    for(const competition of competitions){
      for(const item of competition.matched||[])if(item.team&&!matchedByRequest.has(item.requested))matchedByRequest.set(item.requested,{requested:item.requested,matched:item.team.displayName??item.team.name??null,id:String(item.team.id??""),slug:competition.slug});
      for(const schedule of competition.schedules||[]){
        if(schedule.error)scheduleErrors.push({slug:schedule.slug,team:schedule.team,error:schedule.error});
        for(const event of schedule.events){
          const comp=event?.competitions?.[0]??{},competitors=comp.competitors??[],home=competitors.find((x:any)=>x.homeAway==="home"),away=competitors.find((x:any)=>x.homeAway==="away");
          if(!home||!away)continue;
          const status=comp.status??event.status??{},type=status.type??{},id=String(event.id??comp.id??"");if(!id)continue;
          byId.set(competition.slug+"::"+id,{
            id,league,league_slug:competition.slug,
            date:localDate(String(event.date??comp.date??"")),kickoff:event.date??comp.date??null,
            home:String(home.team?.displayName??home.team?.name??""),away:String(away.team?.displayName??away.team?.name??""),
            home_score:scoreValue(home.score),away_score:scoreValue(away.score),state:String(type.state??""),
            status:String(type.description??type.detail??type.name??""),completed:type.completed===true,source:"ESPN"
          });
        }
      }
    }
    const events=[...byId.values()].sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    const matches=events.filter(e=>e.completed&&e.home_score!==null&&e.away_score!==null&&Number.isFinite(Number(e.home_score))&&Number.isFinite(Number(e.away_score)));
    return reply(req,{source:"ESPN",league,league_slugs:slugs,requested_teams:requested,
      matched_teams:requested.map(name=>matchedByRequest.get(name)??{requested:name,matched:null,id:null,slug:null}),
      schedule_errors:scheduleErrors,competition_errors:competitions.filter(x=>x.error).map(x=>({slug:x.slug,error:x.error})),
      events,matches,completed_results:matches.length});
  }catch(error){console.error("ESPN team history lookup failed",error);return reply(req,{error:error instanceof Error?error.message:"ESPN lookup failed",source:"ESPN"},502)}
});