const ORIGIN="https://fyvstaz.github.io";
const BASKETBALL:Record<string,string>={"NBA":"nba","WNBA":"wnba"};
const TOURS:Record<string,string>={"ATP Tour":"atp","WTA Tour":"wta"};
function headers(req:Request){return {"access-control-allow-origin":ORIGIN,"access-control-allow-headers":"authorization, apikey, content-type","access-control-allow-methods":"POST, OPTIONS","access-control-max-age":"86400","vary":"Origin"}}
function reply(req:Request,data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{...headers(req),"content-type":"application/json","cache-control":"no-store"}})}
function plusDays(date:string,n:number){const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function localDate(value:string){return new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value))}
function score(v:any){if(v&&typeof v==="object")return v.value??v.displayValue??null;return v??null}
async function getJson(url:string){const r=await fetch(url,{headers:{accept:"application/json","user-agent":"EliteTipsResearch/1.0"}});if(!r.ok)throw new Error("ESPN HTTP "+r.status);return await r.json()}
function tennisCompetitions(data:any,tour:string){const out:any[]=[];for(const event of data?.events??[])for(const grouping of event?.groupings??[]){const groupSlug=String(grouping?.grouping?.slug??grouping?.slug??"");if(!groupSlug.includes("singles"))continue;for(const c of grouping?.competitions??[]){const players=(c.competitors??[]).slice().sort((a:any,b:any)=>Number(a.order??0)-Number(b.order??0));if(players.length<2)continue;const a=players[0],b=players[1],date=String(c.date??c.startDate??event.date??"");if(!date)continue;out.push({id:String(c.id),league:tour,league_slug:TOURS[tour],tournament:String(event.name??"Tennis tournament"),round:String(c.round?.displayName??""),note:String(c.notes?.[0]?.text??""),date:localDate(date),kickoff:date,home:String(a.athlete?.displayName??"TBD"),away:String(b.athlete?.displayName??"TBD"),home_id:String(a.athlete?.id??a.id??""),away_id:String(b.athlete?.id??b.id??""),state:String(c.status?.type?.state??""),completed:c.status?.type?.completed===true,home_winner:a.winner===true,away_winner:b.winner===true,home_score:Array.isArray(a.linescores)?a.linescores.filter((x:any)=>x?.winner===true).length:null,away_score:Array.isArray(b.linescores)?b.linescores.filter((x:any)=>x?.winner===true).length:null,source:"ESPN"});}}return out}
async function tennisRange(tour:string,from:string,to:string){const slug=TOURS[tour];const data=await getJson("https://site.api.espn.com/apis/site/v2/sports/tennis/"+slug+"/scoreboard?dates="+from.replace(/-/g,"")+"-"+to.replace(/-/g,""));return tennisCompetitions(data,tour)}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:headers(req)});
 if(req.method!=="POST")return reply(req,{error:"POST required"},405);
 const origin=req.headers.get("origin")??"",key=req.headers.get("apikey")??"",bearer=(req.headers.get("authorization")??"").replace(/^Bearer\s+/i,"");
 if((origin&&origin!==ORIGIN)||bearer!==key||!(key.startsWith("sb_publishable_")||key.startsWith("eyJ")))return reply(req,{error:"Unauthorized"},401);
 try{
  const body=await req.json(),action=String(body?.action??""),sport=String(body?.sport??"");
  if(action==="fixtures"&&sport==="basketball"){
   const date=String(body?.date??"");if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return reply(req,{error:"Valid local date required"},400);
   const jobs=Object.entries(BASKETBALL).flatMap(([league,slug])=>Array.from({length:9},(_,i)=>i-1).map(n=>({league,slug,date:plusDays(date,n)})));
   const results=await Promise.all(jobs.map(async j=>{try{const d=await getJson("https://site.api.espn.com/apis/site/v2/sports/basketball/"+j.slug+"/scoreboard?dates="+j.date.replace(/-/g,"")+"&limit=400");return {job:j,events:d.events??[],error:null}}catch(e){return {job:j,events:[],error:e instanceof Error?e.message:"Scoreboard error"}}}));
   const map=new Map<string,any>(),coverage:any[]=[];
   for(const x of results){coverage.push({league:x.job.league,date:x.job.date,events:x.events.length,error:x.error});for(const e of x.events){const c=e.competitions?.[0],teams=c?.competitors??[],h=teams.find((v:any)=>v.homeAway==="home"),a=teams.find((v:any)=>v.homeAway==="away");if(!h||!a)continue;const d=String(e.date??c.date??"");if(!d||localDate(d)<date||localDate(d)>plusDays(date,7))continue;const st=c.status??e.status??{},t=st.type??{};if(t.state!=="pre"||t.completed===true)continue;const id=String(e.id??c.id??"");if(!id)continue;map.set(x.job.league+"::"+id,{id,league:x.job.league,date:localDate(d),match_time:new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(d)),kickoff:d,home:String(h.team?.displayName??h.team?.name??""),away:String(a.team?.displayName??a.team?.name??""),home_id:String(h.team?.id??h.id??""),away_id:String(a.team?.id??a.id??""),state:t.state,completed:false,source:"ESPN"});}}
   const fixtures=[...map.values()].sort((a,b)=>a.kickoff.localeCompare(b.kickoff));
   return reply(req,{sport,date,source:"ESPN",fixtures,coverage,fixture_count:fixtures.length,leagues:Object.keys(BASKETBALL)});
  }
  if(action==="fixtures"&&sport==="tennis"){
   const date=String(body?.date??"");if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return reply(req,{error:"Valid local date required"},400);
   const to=plusDays(date,14),tours=Object.keys(TOURS);
   const responses=await Promise.all(tours.map(async tour=>{try{return {tour,matches:await tennisRange(tour,date,to),error:null}}catch(e){return {tour,matches:[],error:e instanceof Error?e.message:"Tennis scoreboard error"}}}));
   const all=responses.flatMap(x=>x.matches),fixtures=all.filter(m=>m.state==="pre"&&!m.completed&&m.date>=date&&m.date<=to&&m.home_id&&m.away_id&&!/^(TBD|To Be Determined)$/i.test(m.home)&&!/^(TBD|To Be Determined)$/i.test(m.away));
   const unique=[...new Map(fixtures.map(x=>[x.league+"::"+x.id,x])).values()].sort((a,b)=>a.kickoff.localeCompare(b.kickoff));
   return reply(req,{sport,date,source:"ESPN",fixtures:unique,fixture_count:unique.length,coverage:responses.map(x=>({tour:x.tour,fixtures:x.matches.length,error:x.error})),history_window_days:180});
  }
  if(action==="history"&&sport==="basketball"){
   const league=String(body?.league??""),slug=BASKETBALL[league],teams=Array.isArray(body?.teams)?body.teams:[];
   if(!slug||!teams.length||teams.length>40)return reply(req,{error:"Supported basketball league and team IDs required"},400);
   const results=await Promise.all(teams.map(async team=>{const id=String(team.id??"");if(!id)return {team:team.name,events:[],error:"Missing team ID"};try{const d=await getJson("https://site.api.espn.com/apis/site/v2/sports/basketball/"+slug+"/teams/"+encodeURIComponent(id)+"/schedule");return {team:String(team.name??id),events:d.events??[],error:null}}catch(e){return {team:String(team.name??id),events:[],error:e instanceof Error?e.message:"Schedule error"}}}));
   const map=new Map<string,any>(),errors=results.filter(x=>x.error);
   for(const r of results)for(const e of r.events){const c=e.competitions?.[0],cs=c?.competitors??[],h=cs.find((v:any)=>v.homeAway==="home"),a=cs.find((v:any)=>v.homeAway==="away"),st=c?.status??e.status??{},t=st.type??{};if(!h||!a||t.completed!==true)continue;const hs=Number(score(h.score)),as=Number(score(a.score)),date=String(e.date??c.date??"");if(!Number.isFinite(hs)||!Number.isFinite(as)||!date)continue;const id=String(e.id??c.id??"");map.set(id,{id,league,date:localDate(date),kickoff:date,home:String(h.team?.displayName??h.team?.name??""),away:String(a.team?.displayName??a.team?.name??""),home_id:String(h.team?.id??h.id??""),away_id:String(a.team?.id??a.id??""),home_score:hs,away_score:as,completed:true,source:"ESPN"});}
   return reply(req,{sport,league,matches:[...map.values()].sort((a,b)=>a.date.localeCompare(b.date)),team_count:teams.length,errors});
  }
  if(action==="history"&&sport==="tennis"){
   const tour=String(body?.league??"");if(!TOURS[tour])return reply(req,{error:"ATP Tour or WTA Tour required"},400);
   const to=String(body?.before??"");if(!/^\d{4}-\d{2}-\d{2}$/.test(to))return reply(req,{error:"Valid before date required"},400);
   const from=plusDays(to,-180),matches=await tennisRange(tour,from,to);
   const completed=matches.filter(m=>m.completed&&m.state==="post"&&m.home_id&&m.away_id&&m.home_winner!==m.away_winner&&m.date<to&&!/(\bw\/o\b|\bwalkover\b|\bret\.?\b)/i.test((m.round||"")+" "+(m.note||"")));
   const requested=new Set((Array.isArray(body?.player_ids)?body.player_ids:[]).map((x:any)=>String(x)));
   const players=new Map<string,any>();
   for(const m of completed){for(const side of ["home","away"]){const id=m[side+"_id"],name=m[side];if(requested.size&&!requested.has(id))continue;if(!players.has(id))players.set(id,{id,name,played:0,wins:0,results:[]});const p=players.get(id);p.played++;if(m[side+"_winner"])p.wins++;p.results.push({date:m.date,won:m[side+"_winner"],match_id:m.id,opponent:m[side==="home"?"away":"home"]});}}
   for(const p of players.values())p.results.sort((a:any,b:any)=>b.date.localeCompare(a.date));
   return reply(req,{sport,league:tour,from,to,matches:requested.size?undefined:completed,players:[...players.values()],completed_matches:completed.length,player_count:players.size,source:"ESPN"});
  }
  if(action==="results"){
   const rows=Array.isArray(body?.rows)?body.rows:[];if(!rows.length||rows.length>100)return reply(req,{error:"1–100 archive rows required"},400);
   const byLeague=new Map<string,any[]>();for(const r of rows){const l=String(r.league??"");if(!byLeague.has(l))byLeague.set(l,[]);byLeague.get(l)!.push(r)}
   const found=new Map<string,any>();
   for(const [league,items] of byLeague){
    if(BASKETBALL[league]){
     const dates=[...new Set(items.flatMap(r=>[plusDays(String(r.match_date),-1),String(r.match_date),plusDays(String(r.match_date),1)]))];
     const payloads=await Promise.all(dates.map(async d=>{try{return await getJson("https://site.api.espn.com/apis/site/v2/sports/basketball/"+BASKETBALL[league]+"/scoreboard?dates="+d.replace(/-/g,"")+"&limit=400")}catch{return {events:[]}}}));
     for(const p of payloads)for(const e of p.events??[]){const c=e.competitions?.[0],cs=c?.competitors??[],h=cs.find((v:any)=>v.homeAway==="home"),a=cs.find((v:any)=>v.homeAway==="away"),t=(c?.status??e.status??{}).type??{};if(!h||!a||t.completed!==true)continue;const hs=score(h.score),as=score(a.score),date=String(e.date??c.date??"");if(hs===null||as===null||!date||!Number.isFinite(Number(hs))||!Number.isFinite(Number(as)))continue;const id=String(e.id??c.id??"");found.set(id,{id,league,date:localDate(date),home:String(h.team?.displayName??h.team?.name??""),away:String(a.team?.displayName??a.team?.name??""),home_score:Number(hs),away_score:Number(as),completed:true,source:"ESPN"})}
    }else if(TOURS[league]){
     const dates=items.map(r=>String(r.match_date)).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x));if(!dates.length)continue;
     const from=plusDays(dates.sort()[0],-1),to=plusDays(dates.sort().at(-1)!,1);
     const matches=await tennisRange(league,from,to);
     for(const m of matches)if(m.completed&&m.home_winner!==m.away_winner&&!/(\\bw\\/o\\b|\\bwalkover\\b|\\bret\\.?\\b)/i.test((m.round||"")+" "+(m.note||""))){const hs=m.home_score===null||m.home_score===undefined?(m.home_winner?1:0):Number(m.home_score),as=m.away_score===null||m.away_score===undefined?(m.away_winner?1:0):Number(m.away_score);if(!Number.isFinite(hs)||!Number.isFinite(as))continue;found.set(m.id,{id:m.id,league,date:m.date,home:m.home,away:m.away,home_score:hs,away_score:as,winner_side:m.home_winner?"home":"away",completed:true,source:"ESPN"})}
    }
   }
   const normTeam=(value:any)=>String(value??"").replace(/&amp;/gi,"&").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
   const orient=(match:any,row:any)=>{
    const rh=normTeam(row.home),ra=normTeam(row.away),mh=normTeam(match.home),ma=normTeam(match.away);
    if(!rh||!ra||!mh||!ma)return match;
    if(rh===mh&&ra===ma)return match;
    if(rh===ma&&ra===mh)return {...match,home:row.home,away:row.away,home_score:match.away_score,away_score:match.home_score,winner_side:match.winner_side?(match.winner_side==="home"?"away":"home"):undefined};
    return null;
   };
   const resolve=(row:any)=>{
    const exact=found.get(String(row.match_id));if(exact){const oriented=orient(exact,row);if(oriented)return oriented}
    const home=normTeam(row.home),away=normTeam(row.away),target=Date.parse(String(row.match_date??"")+"T12:00:00Z");if(!home||!away||!Number.isFinite(target))return null;
    const candidates=[...found.values()].filter(m=>{const date=Date.parse(String(m.date??"")+"T12:00:00Z"),mh=normTeam(m.home),ma=normTeam(m.away);return m.completed===true&&Number.isFinite(date)&&((mh===home&&ma===away)||(mh===away&&ma===home))});
    let nearby=candidates.filter(m=>Math.abs(Date.parse(String(m.date)+"T12:00:00Z")-target)<=86400000);
    if(!nearby.length)nearby=candidates.filter(m=>Math.abs(Date.parse(String(m.date)+"T12:00:00Z")-target)<=259200000);
    if(!nearby.length)return null;
    const nearest=Math.min(...nearby.map(m=>Math.abs(Date.parse(String(m.date)+"T12:00:00Z")-target))),closest=nearby.filter(m=>Math.abs(Date.parse(String(m.date)+"T12:00:00Z")-target)===nearest);
    const signatures=new Set(closest.map(m=>{const x=orient(m,row);return x?[x.home_score,x.away_score,x.winner_side??""].join("|"):""}).filter(Boolean));
    if(signatures.size!==1)return null;
    return orient(closest[0],row);
   };
   return reply(req,{results:rows.map(resolve),matched:[...found.keys()].length,source:"ESPN"});
  }
  return reply(req,{error:"Unsupported action or sport"},400);
 }catch(error){console.error("Independent sports data error",error);return reply(req,{error:error instanceof Error?error.message:"Sports data lookup failed"},502)}
});