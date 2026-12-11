import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL=Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db=createClient(SUPABASE_URL,SERVICE_ROLE,{auth:{persistSession:false,autoRefreshToken:false}});
const headers={"content-type":"application/json","cache-control":"no-store","access-control-allow-origin":"*","access-control-allow-headers":"authorization, apikey, content-type","access-control-allow-methods":"POST, OPTIONS"};
function reply(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers});}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(req.method!=="POST")return reply({error:"POST required"},405);
 try{
  const body=await req.json().catch(()=>({}));
  const category=String(body?.category||"").trim();
  const allowedCategories=["Low Risk Tips","Football","Football VIP","Fixed VIP","Daily 10+ Odds","Daily 50+Odds VIP","Correct Score VIP","Big Risk Big Money","Basketball Tips","Tennis Tips","Elite VIP","All Sports VIP","HT-FT VIP","Single Game","Balanced Value","Higher Odds"];
  if(!allowedCategories.includes(category))return reply({error:"Unsupported public probability category"},400);
  const archiveCategories=["ELITE_REFERENCE|"+category,category];
  const {data:archives,error}=await db.from("engine_prediction_archive")
   .select("id,category,match_id,match_date,league,home,away,selection,probability,confidence_percent,fair_odds,model,history_source,status,created_at,updated_at")
   .in("category",archiveCategories).not("probability","is",null)
   .order("match_date",{ascending:false}).limit(1000);
  if(error)throw error;
  const rows=archives||[],ids=rows.map((row:any)=>row.id),versions:any[]=[];
  for(let offset=0;offset<ids.length;offset+=100){
   const {data,error:versionError}=await db.from("engine_prediction_versions")
    .select("archive_prediction_id,prediction_timestamp,timestamp_quality,version_origin,model_version")
    .in("archive_prediction_id",ids.slice(offset,offset+100))
    .order("prediction_timestamp",{ascending:false});
   if(versionError)throw versionError;
   versions.push(...(data||[]));
  }
  const latestVersion=new Map<string,any>();
  for(const version of versions)if(!latestVersion.has(version.archive_prediction_id))latestVersion.set(version.archive_prediction_id,version);
  const predictions=rows.map((row:any)=>{
   const version=latestVersion.get(row.id)||null;
   return {match_date:row.match_date,league:row.league,home:row.home,away:row.away,
    selection:row.selection,probability:Number(row.probability),
    confidence_percent:Number(row.confidence_percent),fair_odds:Number(row.fair_odds),
    model:row.model,history_source:row.history_source,status:row.status,
    prediction_timestamp:version?.prediction_timestamp||row.created_at,
    timestamp_quality:version?.timestamp_quality||"unknown",
    version_origin:version?.version_origin||"unknown",model_version:version?.model_version||null};
  });
  return reply({category,predictions,count:predictions.length});
 }catch(error){
  console.error("Public Elite probability lookup failed",error);
  return reply({error:error instanceof Error?error.message:"Probability lookup failed"},500);
 }
});
