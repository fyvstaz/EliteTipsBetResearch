import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false, autoRefreshToken: false } });
const CATEGORIES = ["Low Risk Tips","Football","Football VIP","Daily 10+ Odds","Correct Score VIP","Big Risk Big Money","Basketball Tips","Tennis Tips","Combo Tips","Over-Under","Popular Bets","Single Game","Elite VIP","Special VIP","Fixed VIP","HT-FT VIP","Daily 50+Odds VIP","All Sports VIP"];
const API_URL = "https://bettingtips-api.azurewebsites.net/Mobile/WithPage";
const UPSTREAM_CATEGORY: Record<string,string> = {"Football":"Just Football"};
const APP_ID = "16A4C3A1-9EBC-4D31-8555-9B16C106CA27";
const AES_KEY = "1BBE0E5E-4DAE-4B83-BF9A-C4029077B0BE";

function cors(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  const allow = origin === "https://fyvstaz.github.io";
  return {
    "access-control-allow-origin": allow ? origin : "https://fyvstaz.github.io",
    "access-control-allow-headers": "authorization, apikey, content-type",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-max-age": "86400",
    "vary": "Origin",
  };
}
function reply(req: Request, data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors(req), "content-type": "application/json", "cache-control": "no-store" } });
}
function first(obj: Record<string, unknown> | null, ...names: string[]): unknown {
  if (!obj) return null;
  for (const name of names) if (Object.prototype.hasOwnProperty.call(obj, name)) return obj[name];
  const low = new Map(Object.entries(obj).map(([k,v]) => [k.toLowerCase(),v]));
  for (const name of names) if (low.has(name.toLowerCase())) return low.get(name.toLowerCase());
  return null;
}
async function decrypt(value: unknown): Promise<string> {
  if (typeof value !== "string" || !value) return value == null ? "" : String(value);
  try {
    const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
    if (!bytes.length || bytes.length % 16 !== 0) return value;
    const keyBytes = new TextEncoder().encode(AES_KEY.slice(0,16));
    const key = await crypto.subtle.importKey("raw", keyBytes, {name:"AES-CBC"}, false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt({name:"AES-CBC",iv:keyBytes},key,bytes);
    return new TextDecoder("utf-8",{fatal:true}).decode(plain);
  } catch { return value; }
}
async function hashText(value: string) {
  const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}

function lagosToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const fields = Object.fromEntries(parts.filter(p => p.type !== "literal").map(p => [p.type,p.value]));
  return fields.year + "-" + fields.month + "-" + fields.day;
}
function normalizedCouponDate(value: unknown): string {
  const s=String(value??"").trim();
  const iso=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(iso)return iso[1]+"-"+iso[2]+"-"+iso[3];
  const d=s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if(!d)return "";
  const day=Number(d[1]),month=Number(d[2]),year=Number(d[3]);
  if(day<1||day>31||month<1||month>12)return "";
  return year+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0");
}
function sourcePending(status: unknown): boolean {
  const s=String(status??"").toLowerCase();
  return s.includes("dca7ade1-99e5-4ac4-8e74-f4cffe2b387b") || ["pending","upcoming","not started","scheduled","not settled"].some(x=>s.includes(x));
}
async function parse(payload: unknown, category: string, page: number, day: boolean, rawRef: string) {
  if (payload && typeof payload==="object" && !Array.isArray(payload)) {
    const root=first(payload as Record<string,unknown>,"AppResult","Result","Data","Categories","CategoryList","CategoriesList");
    if (root && typeof root==="object") payload=root;
  }
  let cats: unknown[];
  if (Array.isArray(payload)) cats=payload;
  else if (payload && typeof payload==="object") {
    const obj=payload as Record<string,unknown>;
    const list=first(obj,"categories","Categories","CategoryList","Coupons","CouponList","AppResult");
    if (Array.isArray(list)) cats=list;
    else if (Object.keys(obj).length===0) cats=[];
    else if (["Coupons","CouponList","Matches","MatchList","Coupon","Match"].some(n=>Object.keys(obj).some(k=>k.toLowerCase()===n.toLowerCase()))) cats=[obj];
    else throw new Error("Unknown upstream JSON structure");
  } else throw new Error("Upstream JSON must be object or array");
  const out: Record<string,unknown>[]=[];
  for (const c0 of cats) {
    if (!c0 || typeof c0!=="object" || Array.isArray(c0)) throw new Error("Malformed category");
    const c=c0 as Record<string,unknown>;
    if (!["coupons","couponlist","coupon","matches","matchlist","match"].some(n=>Object.keys(c).some(k=>k.toLowerCase()===n))) throw new Error("Category lacks coupon/match list");
    const catName=first(c,"Name","CategoryName","name");
    const catDecoded=catName==null?category:(await decrypt(catName))||category;
    let coupons=first(c,"Coupons","CouponList","coupons");
    if (coupons==null) coupons=first(c,"Coupon","coupon","Matches","matches")!=null?[c]:[];
    if (!Array.isArray(coupons)) throw new Error("Coupons is not an array");
    for (const coupon0 of coupons) {
      if (!coupon0 || typeof coupon0!=="object" || Array.isArray(coupon0)) throw new Error("Malformed coupon");
      const coupon=coupon0 as Record<string,unknown>;
      const couponName=await decrypt(first(coupon,"Name"));
      const couponDate=await decrypt(first(coupon,"Date"));
      const couponInfo=await decrypt(first(coupon,"Information"));
      const couponId=first(coupon,"Id","ID","CouponId","couponId");
      let matches=first(coupon,"Matches","MatchList","matches","Match","match");
      if (matches && typeof matches==="object" && !Array.isArray(matches)) matches=[matches];
      if (matches!=null && !Array.isArray(matches)) throw new Error("Matches is not array/object");
      for (const m0 of (Array.isArray(matches)?matches:[])) {
        if (!m0 || typeof m0!=="object" || Array.isArray(m0)) throw new Error("Malformed match");
        const m=m0 as Record<string,unknown>;
        const fields=["Home","Visitor","Bet","Rate","Status","Date","Time","League","HomeScore","VisitorScore"];
        const values: Record<string,string>={};
        for (const field of fields) values[field]=await decrypt(first(m,field));
        const matchId=first(m,"Id","ID","MatchId","matchId","PublicRow");
        out.push({
          category:catDecoded||category,api_category:category,
          coupon_id:couponId==null?null:String(couponId),coupon_name:couponName,coupon_date:couponDate,coupon_information:couponInfo,
          match_id:matchId==null?null:String(matchId),home:values.Home,away:values.Visitor,league:values.League,
          match_date:day && normalizedCouponDate(couponDate)===lagosToday() && sourcePending(values.Status) ? normalizedCouponDate(couponDate) : values.Date,match_time:values.Time,selection:values.Bet,odds:values.Rate,status:values.Status,
          home_score:values.HomeScore,away_score:values.VisitorScore,api_page:page,api_day:day,raw_ref:rawRef,original:m
        });
      }
    }
  }
  return out;
}
async function getPage(category:string,day:boolean,page:number) {
  const url=new globalThis.URL(API_URL);
  url.searchParams.set("id",APP_ID);url.searchParams.set("cat",UPSTREAM_CATEGORY[category]??category);url.searchParams.set("day",String(day));url.searchParams.set("page",String(page));
  url.searchParams.set("_refresh",String(Date.now()));
  let lastError:unknown=null;
  for(let attempt=0;attempt<3;attempt++){
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),20000);
    try{
      const response=await fetch(url.toString(),{cache:"no-store",signal:controller.signal,headers:{accept:"application/json","cache-control":"no-cache","user-agent":"EliteTipsSupabaseEdge/2.0"}});
      const text=await response.text();
      if(!response.ok)throw new Error("Elite feed HTTP "+response.status);
      let payload:unknown;try{payload=JSON.parse(text)}catch{throw new Error("Feed returned invalid JSON")}
      return {payload,text,status:response.status};
    }catch(error){
      lastError=error;
      if(attempt===2)break;
      await new Promise(resolve=>setTimeout(resolve,500*(2**attempt)));
    }finally{clearTimeout(timeout)}
  }
  throw new Error("Elite upstream request failed after 3 attempts: "+(lastError instanceof Error?lastError.message:"unknown network error"));
}
async function collect(category:string,day:boolean,maxPages:number) {
  const started=new Date().toISOString();const seen=new Set<string>();
  let pages=0,records=0,endReached=false,nextPage=0;
  for(let request=0;request<maxPages;request++){
    const page=nextPage;pages++;const retrieved=new Date().toISOString();const result=await getPage(category,day,page);
    const digest=await hashText(result.text);
    const raw={category,day,page,retrieved_at:retrieved,http_status:result.status,response_time_ms:null,sha256:digest,json_text:result.text,error:""};
    const history=await db.from("elite_tips_raw_response_history").insert(raw).select("id").single();
    if(history.error)throw new Error("Raw history write failed: "+history.error.message);
    const current=await db.from("elite_tips_raw_responses").upsert(raw,{onConflict:"category,day,page"});
    if(current.error)throw new Error("Raw cache write failed: "+current.error.message);
    const signature=await hashText(JSON.stringify(result.payload));
    if(seen.has(signature)){endReached=true;break}seen.add(signature);
    const parsed=await parse(result.payload,category,page,day,"supabase://elite_tips_raw_response_history/"+history.data.id);
    if(parsed.length){
      const mapped=parsed.map(r=>({
        category:r.category,api_category:r.api_category,coupon_id:r.coupon_id,coupon_name:r.coupon_name,coupon_date:r.coupon_date,coupon_information:r.coupon_information,
        match_id:r.match_id,home:r.home,away:r.away,league:r.league,match_date:r.match_date,match_time:r.match_time,selection:r.selection,odds:r.odds,status:r.status,
        home_score:r.home_score,away_score:r.away_score,api_page:r.api_page,api_day:r.api_day,raw_ref:r.raw_ref,original_json:JSON.stringify(r.original??null),
        retrieved_at:retrieved,last_seen_at:started,is_stale:false
      }));
      const upsert=await db.from("elite_tips_predictions").upsert(mapped,{onConflict:"api_category,api_day,api_page,coupon_id,match_id"});
      if(upsert.error)throw new Error("Prediction write failed: "+upsert.error.message);
      const snapshots=parsed.map(r=>({prediction_key:[r.api_category,r.api_day,r.coupon_id,r.match_id].map(v=>String(v??"None")).join("|"),snapshot_json:JSON.stringify(r),retrieved_at:retrieved}));
      const snap=await db.from("elite_tips_snapshots").insert(snapshots);
      if(snap.error)throw new Error("Snapshot write failed: "+snap.error.message);
      records+=parsed.length;
    }
    const meta=result.payload&&typeof result.payload==="object"&&!Array.isArray(result.payload)?result.payload as Record<string,unknown>:null;
    const hasNext=first(meta,"HasNextPage","hasNextPage");
    const advertisedNext=Number(first(meta,"NextPage","nextPage"));
    if(hasNext===false||(!parsed.length&&hasNext!==true)){endReached=true;break}
    if(hasNext===true){nextPage=Number.isInteger(advertisedNext)&&advertisedNext>page?advertisedNext:page+1;continue}
    if(!parsed.length){endReached=true;break}
    nextPage=page+1;
  }
  if(!endReached)return {category,day,pages,records,completed:false,error:"Pagination did not terminate cleanly; no reconciliation was run."};
  const stale=await db.from("elite_tips_predictions").update({is_stale:true}).eq("api_category",category).eq("api_day",day).lt("last_seen_at",started).eq("is_stale",false).select("id");
  if(stale.error)throw new Error("Stale reconciliation failed: "+stale.error.message);
  return {category,day,pages,records,completed:true,stale_marked:stale.data?.length??0};
}

async function quarantineUnreliableSettlements() {
  const all:any[]=[];
  for(let offset=0;offset<10000;offset+=1000){
    const page=await db.from("elite_tips_predictions")
      .select("id,league,match_date,home,away,home_score,away_score,status")
      .range(offset,offset+999);
    if(page.error)throw new Error("Result integrity scan failed: "+page.error.message);
    all.push(...(page.data||[]));
    if((page.data||[]).length<1000)break;
  }
  const settled=all.filter(row=>{
    const status=String(row.status||"").toLowerCase();
    return status.includes("e3190eb4-3e86-4e9f-aac4-1c5825076a24")||
      status.includes("4db424f1-8999-4ef7-b67c-1ab77e1477da")||status==="won"||status==="lost";
  });
  const quarantine=new Set<string>();
  let basketballZeroZero=0;
  const fixtures=new Map<string,any[]>();
  for(const row of settled){
    const hs=Number(row.home_score),as=Number(row.away_score);
    const basketball=/basketball|nba|wnba|euroleague|eurocup/i.test(String(row.league||""));
    if(basketball&&hs===0&&as===0){quarantine.add(String(row.id));basketballZeroZero++;}
    const date=normalizeDate(row.match_date);
    const key=[norm(row.league),date,norm(row.home),norm(row.away)].join("|");
    if(date&&norm(row.league)&&norm(row.home)&&norm(row.away)){
      if(!fixtures.has(key))fixtures.set(key,[]);
      fixtures.get(key)!.push(row);
    }
  }
  let conflictingFixtures=0;
  for(const rows of fixtures.values()){
    const scores=new Set(rows.map(row=>String(row.home_score??"")+"-"+String(row.away_score??"")));
    if(scores.size>1){
      conflictingFixtures++;
      rows.forEach(row=>quarantine.add(String(row.id)));
    }
  }
  const ids=[...quarantine].filter(Boolean);
  let updated=0;
  for(let i=0;i<ids.length;i+=100){
    const batch=ids.slice(i,i+100);
    const result=await db.from("elite_tips_predictions")
      .update({status:"pending - result verification required"})
      .in("id",batch).select("id");
    if(result.error)throw new Error("Could not quarantine unreliable results: "+result.error.message);
    updated+=result.data?.length||0;
  }
  return {ok:true,scanned:all.length,settled_scanned:settled.length,
    conflicting_fixtures:conflictingFixtures,basketball_zero_zero:basketballZeroZero,
    quarantined_rows:updated,policy:"Source status and score retained in original_json/raw-response history; public settlement status withheld pending verification."};
}

async function runProbabilityRecorder() {
  try {
    const response=await fetch(SUPABASE_URL+"/functions/v1/elite-tips-probability-recorder",{
      method:"POST",
      headers:{apikey:SERVICE_ROLE,Authorization:"Bearer "+SERVICE_ROLE,"Content-Type":"application/json"},
      body:JSON.stringify({action:"run"})
    });
    const payload=await response.json().catch(()=>({}));
    if(!response.ok)return {ok:false,error:payload.error||"Probability recorder HTTP "+response.status};
    return {ok:true,...(payload.result||{}),model_version:payload.model_version||null};
  } catch(error) {
    return {ok:false,error:error instanceof Error?error.message:"Probability recorder invocation failed"};
  }
}

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors(req)});
  if(req.method!=="POST")return reply(req,{error:"POST required"},405);
  const origin=req.headers.get("origin")??"";
  const apiKey=req.headers.get("apikey")??"";
  const bearer=(req.headers.get("authorization")??"").replace(/^Bearer\s+/i,"");
  const keyFormat=apiKey.startsWith("sb_publishable_")||apiKey.startsWith("eyJ");
  const browserOrigin=origin==="https://fyvstaz.github.io";
  // Supabase's gateway validates the public apikey. Some edge invocations
  // arrive without the caller's Authorization header, so do not reject an
  // otherwise valid publishable-key request solely because the gateway
  // removed that header. If a bearer is present, it must still match.
  if(!keyFormat||(bearer && bearer!==apiKey)||(origin && !browserOrigin))return reply(req,{error:"Unauthorized"},401);
  try{
    const body=await req.json();
    if(body?.action==="refresh_category"){
      const category=String(body?.category??"");
      const day=typeof body?.day==="boolean"?body.day:true;
      if(!CATEGORIES.includes(category))return reply(req,{error:"Valid category required"},400);
      const throttle=await db.rpc("try_elite_tips_refresh_global");
      if(throttle.error)throw throttle.error;
      if(throttle.data!==true)return reply(req,{error:"Refresh cooldown is active. Please wait about 12 seconds."},429);
      let result:any;
      try{result=await collect(category,day,20);}
      catch(error){result={category,day,completed:false,error:error instanceof Error?error.message:"Category refresh failed"};}
      let allFeedFallback=null;
      if(day){
        try{allFeedFallback=await collect(category,false,20);}
        catch(error){allFeedFallback={completed:false,error:error instanceof Error?error.message:"All-feed fallback refresh failed"};}
      }
      const integrity=await quarantineUnreliableSettlements();
      const probabilityRecorder=await runProbabilityRecorder();
      if(!result.completed)return reply(req,{error:"Category refresh incomplete; probability recorder still checked existing selections.",result,all_feed_fallback:allFeedFallback,integrity,probability_recorder:probabilityRecorder},502);
      return reply(req,{message:"Elite category refresh completed",result:{...result,all_feed_fallback:allFeedFallback,integrity,probability_recorder:probabilityRecorder}});
    }
    if(body?.action==="refresh_all"){
      const throttle=await db.rpc("try_elite_tips_refresh_global");
      if(throttle.error)throw throttle.error;
      if(throttle.data!==true)return reply(req,{error:"Refresh cooldown is active. Please wait about 12 seconds."},429);
      const categories=[];
      for(const item of CATEGORIES){
        try{categories.push(await collect(item,false,20));}
        catch(error){categories.push({category:item,day:false,completed:false,error:error instanceof Error?error.message:"Category refresh failed"});}
      }
      const completed=categories.filter(x=>x.completed===true).length;
      const integrity=await quarantineUnreliableSettlements();
      const probabilityRecorder=await runProbabilityRecorder();
      return reply(req,{message:"All-category Elite feed sync finished",result:{total_categories:CATEGORIES.length,completed_categories:completed,failed_categories:CATEGORIES.length-completed,categories,integrity,probability_recorder:probabilityRecorder}});
    }
    // The scheduled database invocation has no browser Origin header. Rotate through all
    // 18 categories and refresh the daily feed plus its all-feed fallback each minute.
    // Browser-triggered refreshes keep the explicitly selected category/day unchanged.
    const scheduledInvocation=!origin;
    const category=scheduledInvocation?CATEGORIES[Math.floor(Date.now()/60000)%CATEGORIES.length]:body?.category;
    const day=scheduledInvocation?true:body?.day;
    if(!CATEGORIES.includes(category)||typeof day!=="boolean")return reply(req,{error:"Valid category and boolean day required"},400);
    const throttle=await db.rpc("try_elite_tips_refresh_global");
    if(throttle.error)throw throttle.error;
    if(throttle.data!==true)return reply(req,{error:"Refresh cooldown is active. Please wait about 12 seconds."},429);
    let result:any;
    try{
      result=await collect(category,day,20);
    }catch(error){
      result={category,day,completed:false,error:error instanceof Error?error.message:"Category refresh failed"};
    }
    // Refresh the all-feed scope as well. The recorder still runs if either feed
    // request fails, so already-stored upcoming picks are not missed.
    let allFeedFallback=null;
    if(day){
      try{
        allFeedFallback=await collect(category,false,20);
      }catch(error){
        allFeedFallback={completed:false,error:error instanceof Error?error.message:"All-feed fallback refresh failed"};
      }
    }
    const integrity=await quarantineUnreliableSettlements();
    const probabilityRecorder=await runProbabilityRecorder();
    if(!result.completed)return reply(req,{error:"Feed refresh incomplete; existing selections were still checked by the probability recorder.",result,all_feed_fallback:allFeedFallback,integrity,probability_recorder:probabilityRecorder},502);
    return reply(req,{message:"Elite feed refresh completed",result:{...result,all_feed_fallback:allFeedFallback,integrity,probability_recorder:probabilityRecorder}});
  }catch(error){
    console.error("Supabase feed refresh failed",error);
    return reply(req,{error:error instanceof Error?error.message:"Refresh failed"},502);
  }
});