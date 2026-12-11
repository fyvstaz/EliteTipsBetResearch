import { createClient } from "npm:@supabase/supabase-js@2";
const SUPABASE_URL=Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db=createClient(SUPABASE_URL,SERVICE_ROLE,{auth:{persistSession:false,autoRefreshToken:false}});
const PENDING="https://bettingtips-api.azurewebsites.net/Media/MatchStatus/dca7ade1-99e5-4ac4-8e74-f4cffe2b387b.png";
const WON="https://bettingtips-api.azurewebsites.net/Media/MatchStatus/e3190eb4-3e86-4e9f-aac4-1c5825076a24.png";
const LOST="https://bettingtips-api.azurewebsites.net/Media/MatchStatus/4db424f1-8999-4ef7-b67c-1ab77e1477da.png";
const ORIGIN="https://fyvstaz.github.io";
const cors={ "access-control-allow-origin":ORIGIN,"access-control-allow-headers":"authorization, apikey, content-type","access-control-allow-methods":"POST, OPTIONS","content-type":"application/json","cache-control":"no-store" };
function reply(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:cors})}
function norm(s:unknown){return String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/&amp;/g,"&").replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ")}
function dateISO(v:unknown){const s=String(v??"").trim();let m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return m[1]+"-"+m[2]+"-"+m[3];m=s.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/);if(m)return m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0");return ""}
function scoreNum(v:any){const n=Number(typeof v==="object"?(v.value??v.displayValue):v);return Number.isFinite(n)&&n>=0?n:null}
function teamMatch(a:string,b:string){const x=norm(a),y=norm(b);return !!x&&!!y&&(x===y||(Math.min(x.length,y.length)>=7&&(x.includes(y)||y.includes(x))))}
async function json(url:string){const r=await fetch(url,{headers:{accept:"application/json","user-agent":"XKP-EliteResultsResolver/1.0"},signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error("ESPN "+r.status);return r.json()}
function outcome(h:number,a:number){return h>a?"1":h<a?"2":"X"}
function settle(selection:string,fh:number,fa:number,hh:number|null,ha:number|null,home:string,away:string){
 const s=norm(selection),ft=outcome(fh,fa);
 const ht=hh!==null&&ha!==null?outcome(hh,ha):null;
 const htft=selection.match(/(?:HT\s*[-/]?\s*FT\s*)?([1xX2])\s*[/\-]\s*([1xX2])/i);
 if(htft){if(ht===null)return null;const convert=(v:string)=>v.toUpperCase()==="X"?"X":v;return convert(htft[1])===ht&&convert(htft[2])===ft}
 if(/both teams? (to )?score|btts/.test(s)){const yes=fh>0&&fa>0;return /no|not|false/.test(s)?!yes:yes}
 const total=fh+fa,threshold=s.match(/(?:over|under|o|u)\s*(\d+(?:\.\d+)?)/i);
 if(threshold){const n=Number(threshold[1]);return /under|\bu\s*\d/i.test(s)?total<n:total>n}
 if(/double chance|win or draw|draw or win/.test(s)){if(/home|1x|1 x/.test(s)&&/draw|double chance|1x|1 x/.test(s))return fh>=fa;if(/away|x2|x 2/.test(s)&&/draw|double chance|x2|x 2/.test(s))return fa>=fh}
 const exact=s.match(/(?:correct score|exact score)?\s*(\d+)\s*[-:]\s*(\d+)/);if(exact&&(/correct score|exact score/.test(s)||s===exact[0].trim()))return fh===Number(exact[1])&&fa===Number(exact[2]);
 if(/draw|tie/.test(s)&&!/(?:or|double)/.test(s))return fh===fa;
 if(/home win|home wins|home winner|\b1\b/.test(s))return fh>fa;
 if(/away win|away wins|away winner|\b2\b/.test(s))return fa>fh;
 const hn=norm(home),an=norm(away);if(hn&&s.includes(hn))return fh>fa;if(an&&s.includes(an))return fa>fh;
 return null
}
async function resolve(){
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const cutoff=new Date(today+"T12:00:00Z");cutoff.setUTCDate(cutoff.getUTCDate()-90);const from=cutoff.toISOString().slice(0,10);
 const {data:rows,error}=await db.from("elite_tips_predictions").select("id,api_category,coupon_date,match_date,home,away,selection,status,home_score,away_score,original_json").eq("status",PENDING).gte("match_date",from).lte("match_date",today).order("match_date",{ascending:true}).limit(1200);
 if(error)throw new Error("Pending rows query: "+error.message);
 const byDate=new Map<string,any[]>();for(const row of rows??[]){const d=dateISO(row.match_date||row.coupon_date);if(!d)continue;if(!byDate.has(d))byDate.set(d,[]);byDate.get(d)!.push(row)}
 let scanned=0,matched=0,settled=0,won=0,lost=0,htftSkipped=0,unsupported=0;const errs:string[]=[];
 for(const [date,items] of byDate){
  let payload:any;try{payload=await json("https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates="+date.replace(/-/g,"")+"&limit=500")}catch(e){errs.push(date+": "+String(e));continue}
  const events=payload?.events??[];scanned+=items.length;
  for(const row of items){
   const found:any[]=[];
   for(const e of events){const c=e?.competitions?.[0],cs=c?.competitors??[],h=cs.find((x:any)=>x.homeAway==="home"),a=cs.find((x:any)=>x.homeAway==="away"),t=(c?.status??e?.status??{}).type??{};if(!h||!a||t.completed!==true||t.state!=="post")continue;
    const matchDate=dateISO(e.date??c.date);if(matchDate!==date)continue;
    if(teamMatch(row.home,h.team?.displayName??h.team?.name)&&teamMatch(row.away,a.team?.displayName??a.team?.name))found.push({e,c,h,a,flip:false});
    else if(teamMatch(row.home,a.team?.displayName??a.team?.name)&&teamMatch(row.away,h.team?.displayName??h.team?.name))found.push({e,c,h:a,a:h,flip:true});
   }
   if(found.length!==1)continue;
   const m=found[0],fh=scoreNum(m.h.score),fa=scoreNum(m.a.score);if(fh===null||fa===null)continue;
   let hh:number|null=null,ha:number|null=null;
   const linesH=m.h.linescores??[],linesA=m.a.linescores??[];
   if(linesH.length&&linesA.length){hh=scoreNum(linesH[0]);ha=scoreNum(linesA[0]);}
   if(hh===null||ha===null){
    try{const summary=await json("https://site.api.espn.com/apis/site/v2/sports/soccer/"+String(m.e?.league?.slug??"all")+"/summary?event="+encodeURIComponent(String(m.e.id)));
     const kh=summary?.header?.competitions?.[0]?.competitors??[];const sh=kh.find((x:any)=>teamMatch(row.home,x.team?.displayName??x.team?.name)),sa=kh.find((x:any)=>teamMatch(row.away,x.team?.displayName??x.team?.name));
     const lh=sh?.linescores??[],la=sa?.linescores??[];if(lh.length&&la.length){hh=scoreNum(lh[0]);ha=scoreNum(la[0]);}
    }catch(_){}
   }
   matched++;
   const isHTFT=/ht\s*[-/]?\s*ft/i.test(String(row.selection??""))||String(row.api_category)==="HT-FT VIP";
   if(isHTFT&&(hh===null||ha===null)){htftSkipped++;continue}
   const wonResult=settle(String(row.selection??""),fh,fa,hh,ha,String(row.home??""),String(row.away??""));
   if(wonResult===null){unsupported++;continue}
   const originalRaw=String(row.original_json??"");let original:any={};try{original=JSON.parse(originalRaw)||{}}catch{original={raw_original_json:originalRaw}};original.xkp_verified_result={source:"ESPN",halftime_home_score:hh,halftime_away_score:ha,fulltime_home_score:fh,fulltime_away_score:fa,verified_at:new Date().toISOString()};const upd={status:wonResult?WON:LOST,home_score:String(fh),away_score:String(fa),original_json:JSON.stringify(original)};
   const wr=await db.from("elite_tips_predictions").update(upd).eq("id",row.id).eq("status",PENDING).select("id").maybeSingle();
   if(wr.error){errs.push("row "+row.id+": "+wr.error.message);continue}
   if(wr.data){settled++;if(wonResult)won++;else lost++}
  }
 }
 return {source:"ESPN soccer scoreboard and match summary",lookback_days:90,rows_scanned:scanned,unique_dates:byDate.size,verified_matches:matched,settled,won,lost,htft_missing_half_score:htftSkipped,unsupported_market:unsupported,errors:errs.slice(0,20)}
}
Deno.serve(async(req:Request)=>{if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return reply({error:"POST required"},405);const origin=req.headers.get("origin")??"",key=req.headers.get("apikey")??"",bearer=(req.headers.get("authorization")??"").replace(/^Bearer\s+/i,"");if((origin&&origin!==ORIGIN)||bearer!==key||!(key.startsWith("sb_publishable_")||key.startsWith("eyJ")))return reply({error:"Unauthorized"},401);try{return reply({ok:true,result:await resolve()})}catch(e){console.error(e);return reply({error:e instanceof Error?e.message:"Resolver failed"},502)}});
