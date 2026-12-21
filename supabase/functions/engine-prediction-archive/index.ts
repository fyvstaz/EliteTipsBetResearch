// Verified byte-for-byte against Supabase production Edge Function version 34 on 2026-12-21.
const ALLOWED_ORIGINS=new Set(["https://fyvstaz.github.io"]);
const CATEGORIES=new Set(["Low Risk Tips","Football","Football VIP","Daily 10+ Odds","Correct Score VIP","Big Risk Big Money","Basketball Tips","Tennis Tips","Balanced Value","Higher Odds"]);
const LEAGUES=new Set(["Turkey League","England Premier League","Italy League","Spain League","Germany League","France League","Portugal League","Netherlands League","Scotland League","Denmark League","Switzerland League","Belgium League","Greece League","Champions League","Uefa League","Uefa Nationel","Champions League Women","Germany Cup","England EFL Cup","England League Cup","England FA Cup","England 1 League","England Championship","Germany 2 League","France 2 League","Italy B League","Italy Cup","Spain 2 League","Spain Cup","Netherland 2 League","Netherland Cup","Brazil League","Mexico League","Norway League","Sweden League","Austria League","Argentina League","Argentina B League","Portugal Cup","USA League","NBA","WNBA","ATP Tour","WTA Tour"]);
function cors(req:Request){const origin=req.headers.get("origin")??"";return {"access-control-allow-origin":ALLOWED_ORIGINS.has(origin)?origin:"https://fyvstaz.github.io","access-control-allow-headers":"authorization, apikey, content-type","access-control-allow-methods":"POST, OPTIONS","access-control-max-age":"86400","vary":"Origin"}}
function reply(req:Request,data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{...cors(req),"content-type":"application/json","cache-control":"no-store"}})}
function validDate(value:unknown){return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+"T00:00:00Z"))}
async function auditMetrics(category:string,rows:any[],supabaseUrl:string,adminKey:string){
 const settled=rows.filter(r=>["WON","LOST","VOID"].includes(String(r.status))&&Number.isFinite(Number(r.probability)));
 const header:Record<string,string>={apikey:adminKey,Accept:"application/json"};if(adminKey.startsWith("eyJ"))header.Authorization="Bearer "+adminKey;
 const response=await fetch(supabaseUrl+"/rest/v1/engine_odds_snapshots?select=*&category=eq."+encodeURIComponent(category)+"&limit=5000",{headers:header});
 const snapshots=await response.json().catch(()=>[]);
 if(!response.ok||!Array.isArray(snapshots))return {error:"Odds snapshot lookup failed",markets:[]};
 const grouped=new Map<string,any[]>();
 for(const row of settled){const market=String(row.model_market||"Unspecified");if(!grouped.has(market))grouped.set(market,[]);grouped.get(market).push(row)}
 const marketReports=[];
 for(const [market,items] of grouped){
  const outcomes=items.filter(r=>r.status==="WON"||r.status==="LOST"),n=outcomes.length,wins=outcomes.filter(r=>r.status==="WON").length;
  const ps=outcomes.map(r=>Number(r.probability)),ys=outcomes.map(r=>r.status==="WON"?1:0);
  const meanP=n?ps.reduce((a,b)=>a+b,0)/n:null,hit=n?wins/n:null,brier=n?ps.reduce((s,p,i)=>s+(p-ys[i])**2,0)/n:null;
  const logloss=n?ps.reduce((s,p,i)=>s-ys[i]*Math.log(Math.max(1e-8,p))-(1-ys[i])*Math.log(Math.max(1e-8,1-p)),0)/n:null;
  const bias=n?meanP-hit:null;
  const bins=[],binDefs=market==="Correct Score"?[[.08,.10,"8-10%"],[.10,.12,"10-12%"],[.12,.15,"12-15%"],[.15,.20,"15-20%"],[.20,1.000001,"20%+"]]:[[.6,.65,"60-64%"],[.65,.70,"65-69%"],[.70,.75,"70-74%"],[.75,.80,"75-79%"],[.80,.85,"80-84%"],[.85,.90,"85-89%"],[.90,1.000001,"90-100%"]];
  for(const [lo,hi,label] of binDefs){
   const subset=outcomes.filter(r=>Number(r.probability)>=lo&&Number(r.probability)<hi);if(!subset.length)continue;
   bins.push({bin:label,n:subset.length,mean_predicted:subset.reduce((s,r)=>s+Number(r.probability),0)/subset.length,actual_rate:subset.filter(r=>r.status==="WON").length/subset.length});
  }
  const ece=n?bins.reduce((sum,b)=>sum+b.n/n*Math.abs(b.mean_predicted-b.actual_rate),0):null,baseRate=n?wins/n:null,baseBrier=n?outcomes.reduce((sum,r)=>sum+(baseRate-(r.status==="WON"?1:0))**2,0)/n:null,brierSkill=baseBrier?1-brier/baseBrier:null;
  const versionParams=new URLSearchParams({select:"id,archive_prediction_id,category,match_id,league,match_date,model_market,model_selection,probability,fair_odds,prediction_timestamp,timestamp_quality,version_origin",category:"eq."+category,model_market:"eq."+market,timestamp_quality:"eq.server_recorded",version_origin:"eq.production_save",limit:"5000"});
  const versionResponse=await fetch(supabaseUrl+"/rest/v1/engine_prediction_versions?"+versionParams.toString(),{headers:header}),versionRows=await versionResponse.json().catch(()=>[]);
  const versions=versionResponse.ok&&Array.isArray(versionRows)?versionRows:[],archiveById=new Map(rows.map((r:any)=>[r.id,r]));
  function settleVersion(v:any,archive:any):string|null{
   if(!archive)return null;if(archive.status==="VOID")return "VOID";
   const hs=Number(archive.home_score),as=Number(archive.away_score);
   if(!Number.isFinite(hs)||!Number.isFinite(as)){
    if(v.model_market===archive.model_market&&v.model_selection===archive.model_selection&&["WON","LOST"].includes(String(archive.status)))return String(archive.status);
    return null;
   }
   const m=String(v.model_market||"").toLowerCase(),s=String(v.model_selection||"").trim(),sl=s.toLowerCase();
   let won:boolean|null=null;
   if(m==="1x2")won=sl==="home"?hs>as:sl==="draw"?hs===as:sl==="away"?as>hs:null;
   else if(m==="double chance")won=sl==="1x"?hs>=as:sl==="x2"?as>=hs:sl==="12"?hs!==as:null;
   else if(m==="goals"){const line=sl.match(/(over|under)\\s*(\\d+(?:\\.\\d+)?)/i);if(line){const total=hs+as,threshold=Number(line[2]);won=line[1].toLowerCase()==="over"?total>threshold:total<=threshold}}
   else if(m==="btts")won=sl==="yes"?hs>0&&as>0:sl==="no"?hs===0||as===0:null;
   else if(m==="correct score"){const score=sl.match(/^(\\d+)\\s*[-–:]\\s*(\\d+)$/);if(score)won=hs===Number(score[1])&&as===Number(score[2])}
   else if(m==="moneyline"||m==="match winner"){
    const compact=(x:string)=>String(x||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
    const pick=compact(s),home=compact(archive.home),away=compact(archive.away);
    won=pick==="home"||pick==="hometeam"||pick===home?hs>as:pick==="away"||pick==="awayteam"||pick===away?as>hs:null;
   }
   return won===null?null:won?"WON":"LOST";
  }
  const versionOutcomes=versions.map((v:any)=>{const archive=archiveById.get(v.archive_prediction_id),status=settleVersion(v,archive);return status?{...v,status,archive}:null}).filter((v:any)=>v&&["WON","LOST","VOID"].includes(v.status));
  const versionSettled=versionOutcomes.filter((v:any)=>v.status==="WON"||v.status==="LOST"),latestForecastByMatch=new Map<string,any>(),latestSettledByMatch=new Map<string,any>();
  for(const v of versions){const prior=latestForecastByMatch.get(v.match_id);if(!prior||Date.parse(v.prediction_timestamp)>Date.parse(prior.prediction_timestamp))latestForecastByMatch.set(v.match_id,v)}
  for(const v of versionSettled){const prior=latestSettledByMatch.get(v.match_id);if(!prior||Date.parse(v.prediction_timestamp)>Date.parse(prior.prediction_timestamp))latestSettledByMatch.set(v.match_id,v)}
  const calibrationVersions=[...latestSettledByMatch.values()],versionN=calibrationVersions.length,versionWins=calibrationVersions.filter((v:any)=>v.status==="WON").length,versionHit=versionN?versionWins/versionN:null,versionMeanP=versionN?calibrationVersions.reduce((sum:number,v:any)=>sum+Number(v.probability),0)/versionN:null,versionBrier=versionN?calibrationVersions.reduce((sum:number,v:any)=>sum+(Number(v.probability)-(v.status==="WON"?1:0))**2,0)/versionN:null,versionLogLoss=versionN?calibrationVersions.reduce((sum:number,v:any)=>sum-(v.status==="WON"?1:0)*Math.log(Math.max(1e-8,Number(v.probability)))-(v.status==="LOST"?1:0)*Math.log(Math.max(1e-8,1-Number(v.probability))),0)/versionN:null;
  const versionBins=[],versionBinDefs=market==="Correct Score"?[[.08,.10,"8-10%"],[.10,.12,"10-12%"],[.12,.15,"12-15%"],[.15,.20,"15-20%"],[.20,1.000001,"20%+"]]:[[.6,.65,"60-64%"],[.65,.70,"65-69%"],[.70,.75,"70-74%"],[.75,.80,"75-79%"],[.80,.85,"80-84%"],[.85,.90,"85-89%"],[.90,1.000001,"90-100%"]];
  for(const [lo,hi,label] of versionBinDefs){const subset=calibrationVersions.filter((v:any)=>Number(v.probability)>=lo&&Number(v.probability)<hi);if(!subset.length)continue;versionBins.push({bin:label,n:subset.length,mean_predicted:subset.reduce((sum:number,v:any)=>sum+Number(v.probability),0)/subset.length,actual_rate:subset.filter((v:any)=>v.status==="WON").length/subset.length})}
  const versionEce=versionN?versionBins.reduce((sum:number,b:any)=>sum+b.n/versionN*Math.abs(b.mean_predicted-b.actual_rate),0):null;
  const selectedSnapshots=snapshots.filter(s=>s.market===market&&s.selection_matches_prediction===true&&s.prediction_version_id&&s.verification_status!=="rejected");
  const bookmakerNames=[...new Set(selectedSnapshots.map(s=>s.bookmaker))],bookReports=[];
  const versionById=new Map(versions.map((v:any)=>[v.id,v])),closingQuoteGroups=new Map<string,any[]>();
  for(const s of snapshots.filter(s=>s.snapshot_type==="closing"&&s.prediction_version_id&&s.quote_group_id&&s.verification_status!=="rejected")){
   const key=[s.prediction_version_id,s.bookmaker,s.market,s.quote_group_id].join("|");if(!closingQuoteGroups.has(key))closingQuoteGroups.set(key,[]);closingQuoteGroups.get(key).push(s);
  }
  const marketBaselineByBookVersion=new Map<string,number>();
  function canonicalMarketOutcome(sourceMarket:string,selection:string,archive:any):string|null{
   const s=String(selection||"").trim().toLowerCase(),compact=(x:string)=>String(x||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
   if(sourceMarket==="1X2")return s==="home"||s==="home team"||compact(selection)===compact(archive.home)?"home":s==="draw"?"draw":s==="away"||s==="away team"||compact(selection)===compact(archive.away)?"away":null;
   if(sourceMarket==="Goals"){const m=s.match(/(over|under)\\s*2\\.5/);return m?m[1]:null}
   if(sourceMarket==="BTTS")return s==="yes"?"yes":s==="no"?"no":null;
   if(sourceMarket==="Moneyline"||sourceMarket==="Match Winner")return s==="home"||s==="home team"||compact(selection)===compact(archive.home)?"home":s==="away"||s==="away team"||compact(selection)===compact(archive.away)?"away":null;
   return null;
  }
  for(const group of closingQuoteGroups.values()){
   if(group.length<2)continue;const times=group.map(s=>Date.parse(s.price_timestamp)).filter(Number.isFinite);if(times.length!==group.length||Math.max(...times)-Math.min(...times)>90000)continue;
   const first=group[0],v=versionById.get(first.prediction_version_id),archive=v?archiveById.get(v.archive_prediction_id):null;if(!v||!archive)continue;
   const sourceMarket=String(first.market||""),canon=new Map<string,number>();let valid=true;
   for(const s of group){if(s.market!==sourceMarket||s.bookmaker!==first.bookmaker||s.quote_group_id!==first.quote_group_id){valid=false;break}const outcome=canonicalMarketOutcome(sourceMarket,String(s.selection||""),archive);if(!outcome||canon.has(outcome)){valid=false;break}const odd=Number(s.decimal_odds);if(!Number.isFinite(odd)||odd<=1){valid=false;break}canon.set(outcome,1/odd)}
   const expected=sourceMarket==="1X2"?["home","draw","away"]:sourceMarket==="Goals"?["over","under"]:sourceMarket==="BTTS"?["yes","no"]:sourceMarket==="Moneyline"||sourceMarket==="Match Winner"?["home","away"]:null;
   if(!valid||!expected||expected.some(k=>!canon.has(k)))continue;
   const sum=[...canon.values()].reduce((a,b)=>a+b,0);if(sum<=0)continue;const fair=new Map([...canon.entries()].map(([k,p])=>[k,p/sum]));
   const modelMarket=String(v.model_market||""),modelPick=String(v.model_selection||"").toLowerCase();let baseP:number|null=null;
   if(modelMarket==="Double Chance"&&sourceMarket==="1X2")baseP=modelPick==="1x"?(fair.get("home")||0)+(fair.get("draw")||0):modelPick==="x2"?(fair.get("draw")||0)+(fair.get("away")||0):modelPick==="12"?(fair.get("home")||0)+(fair.get("away")||0):null;
   else if(modelMarket===sourceMarket){const key=canonicalMarketOutcome(sourceMarket,String(v.model_selection||""),archive);baseP=key?fair.get(key)??null:null}
   if(baseP!==null)marketBaselineByBookVersion.set([first.bookmaker,v.id].join("|"),baseP);
  }
  for(const bookmaker of bookmakerNames){
   const entryByVersion=new Map(),closeByVersion=new Map();
   for(const s of selectedSnapshots.filter(s=>s.bookmaker===bookmaker)){
    const map=s.snapshot_type==="entry"?entryByVersion:s.snapshot_type==="closing"?closeByVersion:null;if(!map)continue;
    const prior=map.get(s.prediction_version_id),ts=Date.parse(s.price_timestamp);
    if(!prior||(s.snapshot_type==="entry"?ts<Date.parse(prior.price_timestamp):ts>Date.parse(prior.price_timestamp)))map.set(s.prediction_version_id,s);
   }
   const pricedByMatch=new Map<string,any>();for(const v of versionSettled){if(!entryByVersion.has(v.id))continue;const prior=pricedByMatch.get(v.match_id);if(!prior||Date.parse(v.prediction_timestamp)>Date.parse(prior.prediction_timestamp))pricedByMatch.set(v.match_id,v)}
   const priced=[...pricedByMatch.values()],profits=priced.map((v:any)=>{const o=Number(entryByVersion.get(v.id).decimal_odds);return v.status==="WON"?o-1:-1}),profit=profits.reduce((sum:number,p:number)=>sum+p,0),roi=priced.length?profit/priced.length:null;
   const clvByMatch=new Map<string,any>();for(const v of versions){if(!entryByVersion.has(v.id)||!closeByVersion.has(v.id))continue;const prior=clvByMatch.get(v.match_id);if(!prior||Date.parse(v.prediction_timestamp)>Date.parse(prior.prediction_timestamp))clvByMatch.set(v.match_id,v)}
   const clvPairs=[...clvByMatch.values()],clvs=clvPairs.map((v:any)=>Number(entryByVersion.get(v.id).decimal_odds)/Number(closeByVersion.get(v.id).decimal_odds)-1);
   const profitByDate=new Map();for(const v of priced){const date=String(v.match_date),o=Number(entryByVersion.get(v.id).decimal_odds),p=v.status==="WON"?o-1:-1;if(!profitByDate.has(date))profitByDate.set(date,[]);profitByDate.get(date).push(p)}
   let roiLower95=null;if(profits.length>=30&&profitByDate.size>=30){
    let seed=0;for(const ch of category+"|"+market+"|"+bookmaker)seed=(seed*31+ch.charCodeAt(0))>>>0;
    const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
    const dateKeys=[...profitByDate.keys()],boot=[];for(let b=0;b<1000;b++){let bp=0,bn=0;for(let k=0;k<dateKeys.length;k++){const arr=profitByDate.get(dateKeys[Math.floor(rand()*dateKeys.length)]);for(const p of arr){bp+=p;bn++}}if(bn)boot.push(bp/bn)}
    boot.sort((a:number,b:number)=>a-b);if(boot.length)roiLower95=boot[Math.floor(.025*(boot.length-1))];
   }
   const latestBookEntryMatches=new Set(selectedSnapshots.filter(s=>s.bookmaker===bookmaker&&s.snapshot_type==="entry"&&latestForecastByMatch.get(versionById.get(s.prediction_version_id)?.match_id)?.id===s.prediction_version_id).map(s=>versionById.get(s.prediction_version_id)?.match_id).filter(Boolean)),latestBookClosingMatches=new Set(selectedSnapshots.filter(s=>s.bookmaker===bookmaker&&s.snapshot_type==="closing"&&latestForecastByMatch.get(versionById.get(s.prediction_version_id)?.match_id)?.id===s.prediction_version_id).map(s=>versionById.get(s.prediction_version_id)?.match_id).filter(Boolean));
   const allEntryCoverage=latestForecastByMatch.size?latestBookEntryMatches.size/latestForecastByMatch.size:null,allClosingCoverage=latestForecastByMatch.size?latestBookClosingMatches.size/latestForecastByMatch.size:null;
   const baselineRows=calibrationVersions.filter((v:any)=>marketBaselineByBookVersion.has([bookmaker,v.id].join("|"))),modelBrierOnBaseline=baselineRows.length?baselineRows.reduce((sum:number,v:any)=>sum+(Number(v.probability)-(v.status==="WON"?1:0))**2,0)/baselineRows.length:null,marketBrier=baselineRows.length?baselineRows.reduce((sum:number,v:any)=>sum+(marketBaselineByBookVersion.get([bookmaker,v.id].join("|"))-(v.status==="WON"?1:0))**2,0)/baselineRows.length:null;const marketBrierSkill=marketBrier?1-modelBrierOnBaseline/marketBrier:null;bookReports.push({bookmaker,entry_prices:priced.length,entry_coverage_pct:versionN?priced.length/versionN:null,entry_coverage_latest_forecast_matches_pct:allEntryCoverage,closing_coverage_latest_forecast_matches_pct:allClosingCoverage,roi_per_unit:roi,roi_sample:priced.length,roi_distinct_matches:priced.length,roi_lower_95ci_cluster_bootstrap:roiLower95,roi_ci_clusters:profitByDate.size,closing_pairs:clvPairs.length,clv_distinct_matches:clvPairs.length,mean_clv_pct:clvs.length?clvs.reduce((sum:number,v:number)=>sum+v,0)/clvs.length*100:null,positive_clv_rate:clvs.length?clvs.filter(v=>v>0).length/clvs.length:null,complete_no_vig_market_baseline_sample:baselineRows.length,market_implied_brier:marketBrier,brier_skill_vs_no_vig_market:marketBrierSkill,clv_definition:"100*(entry decimal odds / closing decimal odds - 1); positive means the captured entry price beat the closing price",market_baseline_definition:"No-vig probabilities from a complete closing quote group of mutually exclusive market outcomes; 1X2-derived Double Chance baseline sums appropriate outcomes"});
  }
  const settledLatestIds=new Set(calibrationVersions.map((v:any)=>v.id)),forecastLatestIds=new Set([...latestForecastByMatch.values()].map((v:any)=>v.id));
  const uniqueEntry=new Set(selectedSnapshots.filter(s=>s.snapshot_type==="entry"&&settledLatestIds.has(s.prediction_version_id)).map(s=>versionById.get(s.prediction_version_id)?.match_id).filter(Boolean)),uniqueClose=new Set(selectedSnapshots.filter(s=>s.snapshot_type==="closing"&&settledLatestIds.has(s.prediction_version_id)).map(s=>versionById.get(s.prediction_version_id)?.match_id).filter(Boolean));
  const uniqueEntryAll=new Set(selectedSnapshots.filter(s=>s.snapshot_type==="entry"&&forecastLatestIds.has(s.prediction_version_id)).map(s=>versionById.get(s.prediction_version_id)?.match_id).filter(Boolean)),uniqueCloseAll=new Set(selectedSnapshots.filter(s=>s.snapshot_type==="closing"&&forecastLatestIds.has(s.prediction_version_id)).map(s=>versionById.get(s.prediction_version_id)?.match_id).filter(Boolean));
  const entryCoverage=versionN?uniqueEntry.size/versionN:null,closingCoverage=versionN?uniqueClose.size/versionN:null,entryCoverageAll=latestForecastByMatch.size?uniqueEntryAll.size/latestForecastByMatch.size:null,closingCoverageAll=latestForecastByMatch.size?uniqueCloseAll.size/latestForecastByMatch.size:null;
  const policy={min_sample:300,min_leagues:5,min_days:90,min_entry_coverage:.90,min_close_coverage:.90,max_ece:.05,roi_lower_95ci_gt:0,mean_clv_gt:0,positive_clv_rate_min:.55};
  const leagues=new Set(calibrationVersions.map((v:any)=>v.league)),dates=calibrationVersions.map((v:any)=>String(v.match_date)).sort(),span=dates.length?Math.max(0,(Date.parse(dates[dates.length-1]+"T00:00:00Z")-Date.parse(dates[0]+"T00:00:00Z"))/86400000):0;
  const isAccumulatorCategory=category==="Daily 10+ Odds"||category==="Big Risk Big Money",reasons=[];if(isAccumulatorCategory)reasons.push("Prospective per-leg forecast versions do not count as coupon-level outcomes; require 300 distinct settled coupon slates");else if(versionN<policy.min_sample)reasons.push("distinct settled match sample below 300");if(leagues.size<policy.min_leagues)reasons.push("fewer than 5 independent leagues in latest settled exact-timestamp matches");if(span<policy.min_days)reasons.push("less than 90 days of chronological coverage in latest settled matches");if(versionN?entryCoverage<policy.min_entry_coverage:true)reasons.push("verified entry-price coverage below 90% of latest settled match forecasts");if(versionN?closingCoverage<policy.min_close_coverage:true)reasons.push("verified closing-price coverage below 90% of latest settled match forecasts");if(!bookReports.some((b:any)=>Number(b.complete_no_vig_market_baseline_sample||0)>=policy.min_sample&&b.brier_skill_vs_no_vig_market!==null))reasons.push("No complete 300-distinct-match no-vig closing-market baseline yet; all mutually exclusive outcomes must be captured in a single quote group");reasons.push("ROI/CLV eligibility requires date-clustered confidence bounds, complete price coverage, no-vig Brier skill and all category gates; currently WITHHOLD");
  marketReports.push({market,sample_size:n,settled_wins:wins,settled_losses:n-wins,hit_rate:hit,mean_predicted_probability:meanP,calibration_bias:bias,brier_score:brier,log_loss:logloss,expected_calibration_error:ece,brier_skill_vs_base_rate:brierSkill,calibration_bins:bins,prospective_version_sample_size:versions.length,prospective_version_distinct_matches:latestForecastByMatch.size,prospective_version_settled_version_count:versionSettled.length,prospective_version_settled_sample_size:versionN,prospective_version_settled_distinct_matches:versionN,prospective_version_settled_wins:versionWins,prospective_version_hit_rate:versionHit,prospective_version_mean_probability:versionMeanP,prospective_version_brier:versionBrier,prospective_version_log_loss:versionLogLoss,prospective_version_ece:versionEce,entry_price_coverage_pct:entryCoverage,closing_price_coverage_pct:closingCoverage,entry_price_coverage_latest_forecast_matches_pct:entryCoverageAll,closing_price_coverage_latest_forecast_matches_pct:closingCoverageAll,bookmaker_metrics:bookReports,evidence_status:"WITHHOLD",gating_reasons:reasons,gate_policy:policy});
 }
 const runResponse=await fetch(supabaseUrl+"/rest/v1/engine_validation_runs?select=id,run_label,window_start,window_end,source_version,created_at,methodology,notes&validation_method=eq.chronological_walk_forward&order=created_at.desc&limit=1",{headers:header});const runRows=await runResponse.json().catch(()=>[]);let walkforward_validation={run:Array.isArray(runRows)&&runRows.length?runRows[0]:null,markets:[]},walkforward_error=null;if(!runResponse.ok)walkforward_error={stage:"validation_runs",status:runResponse.status,detail:String(runRows?.message||runRows?.details||"query failed").slice(0,240)};if(runResponse.ok&&Array.isArray(runRows)&&runRows.length){const runId=String(runRows[0].id),metricsUrl=supabaseUrl+"/rest/v1/engine_validation_category_metrics?select=category,market,sample_size,settled_wins,settled_losses,hit_rate,mean_predicted_probability,brier_score,log_loss,expected_calibration_error,brier_skill_vs_base_rate,distinct_leagues,calendar_span_days,evidence_status,gating_reasons,calibration_bins&run_id=eq."+encodeURIComponent(runId)+"&category=eq."+encodeURIComponent(category)+"&limit=20";const mr=await fetch(metricsUrl,{headers:header}),md=await mr.json().catch(()=>[]);if(mr.ok&&Array.isArray(md))walkforward_validation.markets=md;else walkforward_error={stage:"validation_category_metrics",status:mr.status,detail:String(md?.message||md?.details||"query failed").slice(0,240)};}return {category,settled_count:settled.length,odds_snapshot_count:snapshots.length,markets:marketReports,walkforward_validation,walkforward_error};
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors(req)});
 if(req.method!=="POST")return reply(req,{error:"POST required"},405);
 const origin=req.headers.get("origin")??"",apiKey=req.headers.get("apikey")??"",bearer=(req.headers.get("authorization")??"").replace(/^Bearer\s+/i,"");
 if(origin!=="https://fyvstaz.github.io")return reply(req,{error:"Origin not allowed"},403);
 let publishable:string[]=[];
 try{const parsed=JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")??"{}");publishable=Object.values(parsed).filter((v):v is string=>typeof v==="string")}catch{}
 const legacyAnon=Deno.env.get("SUPABASE_ANON_KEY")??"";
 if(!apiKey||bearer!==apiKey||(!publishable.includes(apiKey)&&apiKey!==legacyAnon))return reply(req,{error:"Unauthorized"},401);
 const supabaseUrl=Deno.env.get("SUPABASE_URL")??"";
 let adminKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";
 try{const secrets=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")??"{}");adminKey=secrets.default??adminKey}catch{}
 if(!supabaseUrl||!adminKey)return reply(req,{error:"Archive service is not configured"},503);
 try{
  const body=await req.json(),action=String(body?.action??""),category=String(body?.category??"");
  if(!CATEGORIES.has(category))return reply(req,{error:"A valid prediction category is required"},400);
  if(action==="odds_snapshot"){
   const incoming=Array.isArray(body?.snapshots)?body.snapshots:[];
   if(!incoming.length)return reply(req,{saved:0,notice:"No actual odds snapshots supplied"});
   if(incoming.length>200)return reply(req,{error:"Maximum 200 odds snapshots per request"},400);
   const ids=[...new Set(incoming.map((s:any)=>String(s.archive_prediction_id??"")))].filter(Boolean),versionIds=[...new Set(incoming.map((s:any)=>String(s.prediction_version_id??"")))].filter(Boolean);
   if(versionIds.length!==incoming.length)return reply(req,{error:"Every price snapshot must reference an immutable prediction_version_id"},400);
   const readHeaders:Record<string,string>={apikey:adminKey,Accept:"application/json"};if(adminKey.startsWith("eyJ"))readHeaders.Authorization="Bearer "+adminKey;
   const params=new URLSearchParams({select:"id,category,match_id,match_date,kickoff,created_at,status",id:"in.("+ids.join(",")+")",limit:"200"});
   const lookup=await fetch(supabaseUrl+"/rest/v1/engine_prediction_archive?"+params.toString(),{headers:readHeaders});
   const archived=await lookup.json().catch(()=>[]);
   if(!lookup.ok||!Array.isArray(archived))throw new Error("Archive prediction lookup failed before odds capture");
   const vp=new URLSearchParams({select:"id,archive_prediction_id,category,match_id,match_date,kickoff,model_market,model_selection,prediction_timestamp,probability,fair_odds,model_version,timestamp_quality,version_origin",id:"in.("+versionIds.join(",")+")",limit:"200"});
   const versionLookup=await fetch(supabaseUrl+"/rest/v1/engine_prediction_versions?"+vp.toString(),{headers:readHeaders}),versionRows=await versionLookup.json().catch(()=>[]);
   if(!versionLookup.ok||!Array.isArray(versionRows))throw new Error("Immutable prediction-version lookup failed before odds capture");
   const byId=new Map(archived.map((r:any)=>[r.id,r])),byVersion=new Map(versionRows.map((r:any)=>[r.id,r])),now=Date.now(),rows=[];
   for(const s of incoming){
    const archive=byId.get(String(s.archive_prediction_id??"")),predictionVersion=byVersion.get(String(s.prediction_version_id??"")),type=String(s.snapshot_type??""),bookmaker=String(s.bookmaker??"").trim(),market=String(s.market??"").trim(),selection=String(s.selection??"").trim(),source=String(s.odds_source??"").trim(),odds=Number(s.decimal_odds),priceTs=now;
    if(!archive||archive.category!==category||archive.status!=="MODEL_ESTIMATE"||!predictionVersion||predictionVersion.timestamp_quality!=="server_recorded"||predictionVersion.version_origin!=="production_save"||predictionVersion.archive_prediction_id!==archive.id||predictionVersion.category!==category||predictionVersion.match_id!==archive.match_id)return reply(req,{error:"Snapshot must reference a pending archive row and its matching server-recorded immutable forecast version"},400);
    if(type!=="entry"&&type!=="closing")return reply(req,{error:"snapshot_type must be entry or closing"},400);
    const modelMarket=String(predictionVersion.model_market||""),allowedQuoteMarkets=modelMarket==="Double Chance"?new Set(["Double Chance","1X2"]):new Set([modelMarket]),quoteGroupId=String(s.quote_group_id??"").trim();
    const compactOutcome=(x:string)=>String(x||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
    const validOutcome=market==="1X2"?["home","draw","away"].includes(selection.toLowerCase()):market==="Double Chance"?["1x","x2","12"].includes(selection.toLowerCase()):market==="Goals"?/^(over|under)\\s*2\\.5$/i.test(selection):market==="BTTS"?["yes","no"].includes(selection.toLowerCase()):market==="Moneyline"?["home","away",compactOutcome(archive.home),compactOutcome(archive.away)].includes(compactOutcome(selection)):market==="Match Winner"?["home","away",compactOutcome(archive.home),compactOutcome(archive.away)].includes(compactOutcome(selection)):market==="Correct Score"?/^\\d+\\s*[-–:]\\s*\\d+$/.test(selection):false;
    if(!bookmaker||!allowedQuoteMarkets.has(market)||!selection||!validOutcome||!quoteGroupId||!source||!Number.isFinite(odds)||odds<=1||odds>=1000||!Number.isFinite(priceTs))return reply(req,{error:"Snapshot requires an allowed market/outcome, quote group, bookmaker, source, timestamp and decimal price > 1"},400);
    const kickoff=predictionVersion.kickoff?Date.parse(predictionVersion.kickoff):Date.parse(String(predictionVersion.match_date)+"T23:59:59Z"),created=Date.parse(predictionVersion.prediction_timestamp);
    if(!Number.isFinite(kickoff)||priceTs>kickoff||priceTs>now+120000||priceTs<created)return reply(req,{error:"Odds timestamp must be after immutable forecast publication, not in the future, and before kickoff"},400);
    if(type==="closing"&&kickoff-priceTs>24*60*60*1000)return reply(req,{error:"Closing snapshot must be within 24 hours before kickoff"},400);
    const matchesPrediction=market===modelMarket&&selection.toLowerCase()===String(predictionVersion.model_selection||"").toLowerCase();
    const minimumEntryOdds=category==="Higher Odds"?1.70:category==="Balanced Value"?1.40:1.01;
    if(type==="entry"&&(odds<minimumEntryOdds||odds<=Number(predictionVersion.fair_odds)||((category==="Higher Odds"||category==="Balanced Value")&&!matchesPrediction)))return reply(req,{error:"Entry quote must match the model selection, meet the profile minimum, and exceed model fair odds."},400);
    rows.push({archive_prediction_id:archive.id,prediction_version_id:predictionVersion.id,quote_group_id:quoteGroupId,category,match_id:archive.match_id,market,selection,snapshot_type:type,bookmaker,decimal_odds:odds,odds_source:source,source_reference:s.source_reference??null,price_timestamp:new Date(priceTs).toISOString(),provider_event_id:s.provider_event_id??null,verification_status:String(s.verification_status||"captured")==="verified"?"verified":"captured",selection_matches_prediction:matchesPrediction,notes:s.notes??null});
   }
   const writeHeaders:Record<string,string>={apikey:adminKey,"Content-Type":"application/json",Prefer:"resolution=ignore-duplicates,return=representation"};if(adminKey.startsWith("eyJ"))writeHeaders.Authorization="Bearer "+adminKey;
   const write=await fetch(supabaseUrl+"/rest/v1/engine_odds_snapshots?on_conflict=archive_prediction_id%2Csnapshot_type%2Cbookmaker%2Cmarket%2Cselection%2Cprice_timestamp",{method:"POST",headers:writeHeaders,body:JSON.stringify(rows)});
   const result=await write.json().catch(()=>[]);
   if(!write.ok)throw new Error("Odds snapshot write failed ("+write.status+"): "+JSON.stringify(result).slice(0,400));
   return reply(req,{saved:Array.isArray(result)?result.length:rows.length,category,selection_matched_predictions:rows.filter(r=>r.selection_matches_prediction).length,notice:"Actual bookmaker prices stored with capture timestamp and provenance; model fair odds are not accepted as bookmaker prices."});
  }
  if(action==="audit_report"){
   const today=String(body?.today??"");if(!validDate(today))return reply(req,{error:"A local YYYY-MM-DD date is required"},400);
   const params=new URLSearchParams({select:"*",category:"eq."+category,match_date:"lt."+today,order:"match_date.desc,kickoff.desc",limit:"1000"});
   const readHeaders:Record<string,string>={apikey:adminKey,Accept:"application/json"};if(adminKey.startsWith("eyJ"))readHeaders.Authorization="Bearer "+adminKey;
   const response=await fetch(supabaseUrl+"/rest/v1/engine_prediction_archive?"+params.toString(),{headers:readHeaders}),rows=await response.json().catch(()=>[]);
   if(!response.ok||!Array.isArray(rows))throw new Error("Audit archive read failed");
   return reply(req,await auditMetrics(category,rows,supabaseUrl,adminKey));
  }
  if(action==="save"){
   const incoming=Array.isArray(body?.predictions)?body.predictions:[];
   if(!incoming.length)return reply(req,{saved:0,notice:"No qualifying predictions to archive"});
   if(incoming.length>200)return reply(req,{error:"Maximum 200 predictions per save"},400);
   const rows=incoming.map((p:any)=>({
    id:category+"::"+String(p.match_id??""),
    category,match_id:String(p.match_id??""),league:String(p.league??""),
    match_date:String(p.match_date??""),kickoff:p.kickoff??null,
    home:String(p.home??""),away:String(p.away??""),selection:String(p.selection??""),
    odds:String(p.odds??""),model_market:String(p.model_market??""),
    model_selection:String(p.model_selection??""),probability:Number(p.probability),
    confidence_percent:Number(p.confidence_percent),fair_odds:Number(p.fair_odds),
    home_sample:Number(p.home_sample),away_sample:Number(p.away_sample),
    home_venue_sample:Number(p.home_venue_sample),away_venue_sample:Number(p.away_venue_sample),
    expected_home_goals:Number(p.expected_home_goals),expected_away_goals:Number(p.expected_away_goals),
    model:String(p.model??""),history_source:"ESPN",status:"MODEL_ESTIMATE",
    coupon_name:p.coupon_name??null,coupon_total_odds:p.coupon_total_odds??null,updated_at:new Date().toISOString()
   }));
   for(const p of rows){
    const market=String(p.model_market||"");
    const categoryMarket=category==="Low Risk Tips"?market==="Double Chance":
      category==="Football"?(market==="1X2"||market==="Goals"):
      category==="Football VIP"?market==="BTTS"&&Number(p.fair_odds)>=1.25&&Number(p.fair_odds)<=1.40:
      category==="Balanced Value"?["1X2","Goals","BTTS"].includes(market)&&Number(p.fair_odds)>=1.40&&Number(p.fair_odds)<=1.6667:
      category==="Higher Odds"?["1X2","Goals","BTTS"].includes(market):
      category==="Daily 10+ Odds"?["1X2","Goals","BTTS"].includes(market)&&Number(p.fair_odds)>=1.30&&Number(p.fair_odds)<=1.54:
      category==="Correct Score VIP"?market==="Correct Score":
      category==="Big Risk Big Money"?["1X2","Goals","BTTS"].includes(market)&&Number(p.fair_odds)>=1.25&&Number(p.fair_odds)<=1.40:
      category==="Basketball Tips"?market==="Moneyline"&&(p.league==="NBA"||p.league==="WNBA"):
      category==="Tennis Tips"?market==="Match Winner"&&(p.league==="ATP Tour"||p.league==="WTA Tour"):false;
    const minimumProbability=category==="Correct Score VIP"?0.08:(category==="Football VIP"||category==="Big Risk Big Money"?0.75:(category==="Daily 10+ Odds"?0.70:0.60));
    if(!/^\d+$/.test(p.match_id)||!LEAGUES.has(p.league)||!validDate(p.match_date)||!p.home||!p.away||!p.selection||
      !categoryMarket||Number(p.home_sample)<(category==="Football VIP"?8:6)||Number(p.away_sample)<(category==="Football VIP"?8:6)||
      !Number.isFinite(p.confidence_percent)||p.confidence_percent<minimumProbability*100||p.confidence_percent>100||
      !Number.isFinite(p.probability)||p.probability<minimumProbability||p.probability>1||
      Math.abs(p.confidence_percent-p.probability*100)>0.1||
      !Number.isFinite(p.fair_odds)||p.fair_odds<=1||Math.abs(p.fair_odds-1/p.probability)>0.08){
      return reply(req,{error:"Prediction failed category, sample, confidence, or fair-odds validation"},400);
    }
   }
   if(category==="Daily 10+ Odds"||category==="Big Risk Big Money"){
    const isDaily=category==="Daily 10+ Odds",minimumLegs=isDaily?7:3,maximumLegs=isDaily?10:4,targetOdds=isDaily?10:2;
    const declaredTotal=Number(rows[0]?.coupon_total_odds),calculatedTotal=rows.reduce((total:any,row:any)=>total*Number(row.fair_odds),1);
    const uniqueMatches=new Set(rows.map((row:any)=>String(row.match_id))).size,uniqueLeagues=new Set(rows.map((row:any)=>String(row.league).toLowerCase())).size;
    const couponName=String(rows[0]?.coupon_name??"");
    if(rows.length<minimumLegs||rows.length>maximumLegs||!couponName||!Number.isFinite(declaredTotal)||declaredTotal<targetOdds||
      rows.some((row:any)=>String(row.coupon_name??"")!==couponName||Math.abs(Number(row.coupon_total_odds)-declaredTotal)>0.001)||
      uniqueMatches!==rows.length||uniqueLeagues!==rows.length||Math.abs(calculatedTotal-declaredTotal)>0.02){
     return reply(req,{error:"Accumulator failed leg-count, unique-match/league, shared-coupon, or combined fair-odds validation"},400);
    }
   }
   const adminHeaders:Record<string,string>={apikey:adminKey,"Content-Type":"application/json","Prefer":"resolution=merge-duplicates,return=representation"};if(adminKey.startsWith("eyJ"))adminHeaders.Authorization="Bearer "+adminKey;
   const response=await fetch(supabaseUrl+"/rest/v1/engine_prediction_archive?on_conflict=category%2Cmatch_id",{
    method:"POST",headers:adminHeaders,
    body:JSON.stringify(rows)
   });
   const result=await response.json().catch(()=>[]);
   if(!response.ok)throw new Error("Archive write failed ("+response.status+"): "+JSON.stringify(result).slice(0,500));
   const predictionTimestamp=new Date().toISOString(),modelVersion=String(body?.model_version??"unknown");
   const optionalNumber=(value:any)=>value===null||value===undefined||value===""?null:(Number.isFinite(Number(value))?Number(value):null);
   const snapshotMatch=(m:any)=>({id:String(m?.id??"").slice(0,48),date:String(m?.date??"").slice(0,10),home:String(m?.home??"").slice(0,80),away:String(m?.away??"").slice(0,80),home_score:optionalNumber(m?.home_score),away_score:optionalNumber(m?.away_score),is_home:typeof m?.is_home==="boolean"?m.is_home:null,goals_for:optionalNumber(m?.goals_for),goals_against:optionalNumber(m?.goals_against),points_for:optionalNumber(m?.points_for),points_against:optionalNumber(m?.points_against)});
   const modelInputsSnapshot=(value:any)=>{
    if(!value||typeof value!=="object")return null;
    const schema=String(value.schema??""),p=value.parameters&&typeof value.parameters==="object"?value.parameters:{};
    if(schema==="xkp-football-poisson-inputs-v1"){
     const d=value.derived&&typeof value.derived==="object"?value.derived:{};
     return {schema,league_home_mean:optionalNumber(value.league_home_mean),league_away_mean:optionalNumber(value.league_away_mean),league_sample_count:optionalNumber(value.league_sample_count),home_recent_matches:Array.isArray(value.home_recent_matches)?value.home_recent_matches.slice(-12).map(snapshotMatch):[],away_recent_matches:Array.isArray(value.away_recent_matches)?value.away_recent_matches.slice(-12).map(snapshotMatch):[],parameters:{weight_decay:optionalNumber(p.weight_decay),prior_strength:optionalNumber(p.prior_strength),venue_sample_minimum:optionalNumber(p.venue_sample_minimum),team_history_limit:optionalNumber(p.team_history_limit),dixon_coles:p.dixon_coles===true},derived:{home_attack_base:optionalNumber(d.home_attack_base),home_defense_base:optionalNumber(d.home_defense_base),away_attack_base:optionalNumber(d.away_attack_base),away_defense_base:optionalNumber(d.away_defense_base),home_attack:optionalNumber(d.home_attack),home_defense:optionalNumber(d.home_defense),away_attack:optionalNumber(d.away_attack),away_defense:optionalNumber(d.away_defense)}};
    }
    if(schema==="xkp-football-opp-adjusted-poisson-v2"){
     const numericMap=(input:any)=>input&&typeof input==="object"?Object.fromEntries(Object.entries(input).map(([key,value])=>[String(key),optionalNumber(value)]).filter(([,value])=>value!==null)):{};
     const target=value.target_fixture&&typeof value.target_fixture==="object"?value.target_fixture:{};
     const policy=value.market_routing_policy&&typeof value.market_routing_policy==="object"?value.market_routing_policy:{};
     return {
      schema,
      as_of_date_exclusive:String(value.as_of_date_exclusive??"").slice(0,10),
      history_source:String(value.history_source??"ESPN"),
      history_match_count:optionalNumber(value.history_match_count),
      history_fingerprint:String(value.history_fingerprint??"").slice(0,64),
      target_fixture:{id:String(target.id??""),league:String(target.league??""),home:String(target.home??""),away:String(target.away??""),date:String(target.date??"").slice(0,10)},
      mu_home:optionalNumber(value.mu_home),mu_away:optionalNumber(value.mu_away),
      attack:numericMap(value.attack),defence:numericMap(value.defence),appearances:numericMap(value.appearances),
      parameters:{half_life_days:optionalNumber(p.halfLifeDays),ridge:optionalNumber(p.ridge),iterations:optionalNumber(p.iterations),step:optionalNumber(p.step),intercept_ridge:optionalNumber(p.interceptRidge),prior_home_goals:optionalNumber(p.priorHomeGoals),prior_away_goals:optionalNumber(p.priorAwayGoals)},
      v1_model_version:String(value.v1_model_version??""),
      v2_model_version:String(value.v2_model_version??""),
      market_router_version:String(value.market_router_version??""),
      market_routing_policy:Object.fromEntries(Object.entries(policy).map(([key,source])=>[String(key),String(source)])),
      market_model_versions:Object.fromEntries(Object.entries(value.market_model_versions??{}).map(([key,version])=>[String(key),String(version)]))
     };
    }
    if(schema==="xkp-basketball-form-v1"){
     const form=(f:any)=>({played:optionalNumber(f?.played),points_for:optionalNumber(f?.points_for),points_against:optionalNumber(f?.points_against),margin:optionalNumber(f?.margin),margin_sd:optionalNumber(f?.margin_sd),recent_matches:Array.isArray(f?.recent_matches)?f.recent_matches.slice(-12).map(snapshotMatch):[]});
     return {schema,home_form:form(value.home_form),away_form:form(value.away_form),parameters:{home_court_adjustment:optionalNumber(p.home_court_adjustment),sigma_floor:optionalNumber(p.sigma_floor),sigma_ceiling:optionalNumber(p.sigma_ceiling),margin_sd_scale:optionalNumber(p.margin_sd_scale),min_team_games:optionalNumber(p.min_team_games),history_limit:optionalNumber(p.history_limit)}};
    }
    if(schema==="xkp-tennis-win-rate-v1"){
     const form=(f:any)=>({played:optionalNumber(f?.played),rate:optionalNumber(f?.rate),recent_results:Array.isArray(f?.recent_results)?f.recent_results.slice(-12).map((r:any)=>({date:String(r?.date??"").slice(0,10),won:r?.won===true})):[]});
     return {schema,home_player_form:form(value.home_player_form),away_player_form:form(value.away_player_form),parameters:{recency_decay:optionalNumber(p.recency_decay),prior_wins:optionalNumber(p.prior_wins),prior_total:optionalNumber(p.prior_total),logistic_scale:optionalNumber(p.logistic_scale),min_player_matches:optionalNumber(p.min_player_matches),max_recent:optionalNumber(p.max_recent)}};
    }
    return null;
   };
   const featureSnapshot=(p:any)=>({
    schema:"xkp-model-inputs-v1",
    sport:p.sport??"football",
    model:String(p.model??""),
    history_source:String(p.history_source??"ESPN"),
    sample_quality:p.sample_quality??null,
    home_sample:optionalNumber(p.home_sample),
    away_sample:optionalNumber(p.away_sample),
    home_venue_sample:optionalNumber(p.home_venue_sample),
    away_venue_sample:optionalNumber(p.away_venue_sample),
    home_used_all_venues:typeof p.home_used_all_venues==="boolean"?p.home_used_all_venues:null,
    away_used_all_venues:typeof p.away_used_all_venues==="boolean"?p.away_used_all_venues:null,
    expected_home_goals:optionalNumber(p.expected_home_goals),
    expected_away_goals:optionalNumber(p.expected_away_goals),
    rho:optionalNumber(p.rho),
    model_inputs:modelInputsSnapshot(p.model_inputs),
    model_market:String(p.model_market??""),
    model_selection:String(p.model_selection??""),
    probability:optionalNumber(p.probability),
    fair_odds:optionalNumber(p.fair_odds)
   });
   const versionRows=rows.map((p:any)=>({archive_prediction_id:p.id,category,match_id:p.match_id,league:p.league,match_date:p.match_date,kickoff:p.kickoff,home:p.home,away:p.away,selection:p.selection,model_market:p.model_market,model_selection:p.model_selection,probability:p.probability,confidence_percent:p.confidence_percent,fair_odds:p.fair_odds,home_sample:p.home_sample,away_sample:p.away_sample,home_venue_sample:p.home_venue_sample,away_venue_sample:p.away_venue_sample,expected_home_goals:p.expected_home_goals,expected_away_goals:p.expected_away_goals,model:p.model,history_source:p.history_source,prediction_timestamp:predictionTimestamp,model_version:modelVersion,timestamp_quality:"server_recorded",version_origin:"production_save",coupon_name:p.coupon_name,coupon_total_odds:p.coupon_total_odds,feature_snapshot:featureSnapshot(p),feature_snapshot_schema:"xkp-model-inputs-v1"}));
   const versionHeaders:Record<string,string>={apikey:adminKey,"Content-Type":"application/json","Prefer":"resolution=ignore-duplicates,return=representation"};if(adminKey.startsWith("eyJ"))versionHeaders.Authorization="Bearer "+adminKey;
   const versionUrl=supabaseUrl+"/rest/v1/engine_prediction_versions?on_conflict=archive_prediction_id%2Cprediction_timestamp";
   let versionResponse=await fetch(versionUrl,{method:"POST",headers:versionHeaders,body:JSON.stringify(versionRows)});
   let versionResult=await versionResponse.json().catch(()=>[]);
   let featureSnapshotsPersisted=true;
   if(!versionResponse.ok&&/feature_snapshot/i.test(JSON.stringify(versionResult))&&/column|schema cache|not found/i.test(JSON.stringify(versionResult))){
    featureSnapshotsPersisted=false;
    const compatibleRows=versionRows.map(({feature_snapshot,feature_snapshot_schema,...row}:any)=>row);
    versionResponse=await fetch(versionUrl,{method:"POST",headers:versionHeaders,body:JSON.stringify(compatibleRows)});
    versionResult=await versionResponse.json().catch(()=>[]);
   }
   if(!versionResponse.ok)throw new Error("Immutable prediction-version write failed ("+versionResponse.status+"): "+JSON.stringify(versionResult).slice(0,500));
   return reply(req,{saved:Array.isArray(result)?result.length:rows.length,category,prediction_versions:Array.isArray(versionResult)?versionResult:versionRows,feature_snapshots_persisted:featureSnapshotsPersisted,feature_snapshot_schema:"xkp-model-inputs-v1",feature_snapshot_notice:featureSnapshotsPersisted?"Model input summary stored with immutable forecast version.":"Database feature_snapshot columns are not yet installed; existing immutable forecast fields were saved. Apply the repository SQL patch to enable full structured feature snapshots."});
  }
  async function settleStored(rows:any[],today:string,apiKey:string){
   const groups=new Map<string,any[]>();
   for(const row of rows){if(row.status!=="MODEL_ESTIMATE")continue;if(!groups.has(row.league))groups.set(row.league,[]);groups.get(row.league).push(row)}
   let settled=0,unmatched=0,lookupErrors=0;
   const patchHeaders:Record<string,string>={apikey:adminKey,"Content-Type":"application/json",Prefer:"return=minimal"};if(adminKey.startsWith("eyJ"))patchHeaders.Authorization="Bearer "+adminKey;
   for(const [league,items] of groups){
    if(["NBA","WNBA","ATP Tour","WTA Tour"].includes(league)){
     const response=await fetch(supabaseUrl+"/functions/v1/engine-sports-data",{method:"POST",headers:{apikey:apiKey,Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({action:"results",rows:items.map(row=>({match_id:row.match_id,match_date:row.match_date,league,home:row.home,away:row.away}))})});
     const payload=await response.json().catch(()=>({}));
     if(!response.ok||!Array.isArray(payload.results)){lookupErrors++;continue}
     for(let i=0;i<items.length;i++){
      const row=items[i],match=payload.results[i];if(!match||match.completed!==true)continue;
      const hs=Number(match.home_score),as=Number(match.away_score);if(!Number.isInteger(hs)||!Number.isInteger(as))continue;
      const pick=String(row.model_selection||"").trim().toLowerCase();let outcome:string|null=null;
      if(league==="ATP Tour"||league==="WTA Tour"){const side=String(match.winner_side||"");outcome=side==="home"?(pick==="home"?"WON":"LOST"):side==="away"?(pick==="away"?"WON":"LOST"):null;}
      else outcome=pick==="home"?(hs>as?"WON":"LOST"):pick==="away"?(as>hs?"WON":"LOST"):null;
      if(!outcome){unmatched++;continue}
      const params=new URLSearchParams({category:"eq."+row.category,match_id:"eq."+row.match_id});
      const patch=await fetch(supabaseUrl+"/rest/v1/engine_prediction_archive?"+params.toString(),{method:"PATCH",headers:patchHeaders,body:JSON.stringify({status:outcome,home_score:hs,away_score:as,result_source:"ESPN",updated_at:new Date().toISOString()})});
      if(patch.ok)settled++;else{lookupErrors++;console.error("Sports archive settlement failed",row.match_id,patch.status)}
     }
     continue;
    }
    const teams=[...new Set(items.flatMap(row=>[row.home,row.away]).filter(Boolean))];
    const historyMatches:any[]=[];
    // engine-team-history accepts at most 30 requested teams. Chunk larger
    // leagues instead of silently abandoning the whole category's results.
    for(let offset=0;offset<teams.length;offset+=30){
     const teamBatch=teams.slice(offset,offset+30);
     const response=await fetch(supabaseUrl+"/functions/v1/engine-team-history",{
      method:"POST",headers:{apikey:apiKey,Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},
      body:JSON.stringify({league,teams:teamBatch})
     });
     const history=await response.json().catch(()=>({}));
     if(!response.ok||!Array.isArray(history.matches)){lookupErrors++;continue}
     historyMatches.push(...history.matches);
    }
    const byId=new Map(historyMatches.map((m:any)=>[String(m.id),m]));
    const normTeamName=(value:any)=>String(value??"").replace(/&amp;/gi,"&").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
    const findMatch=(row:any)=>{
     const exact=byId.get(String(row.match_id));if(exact)return exact;
     const home=normTeamName(row.home),away=normTeamName(row.away),target=Date.parse(String(row.match_date)+"T12:00:00Z");
     if(!home||!away||!Number.isFinite(target))return null;
     const candidates=historyMatches.filter((m:any)=>{
      const date=Date.parse(String(m.date??"")+"T12:00:00Z");
      return m.completed===true&&normTeamName(m.home)===home&&normTeamName(m.away)===away&&Number.isFinite(date)&&Number.isInteger(Number(m.home_score))&&Number.isInteger(Number(m.away_score));
     });
     let nearby=candidates.filter((m:any)=>Math.abs(Date.parse(String(m.date)+"T12:00:00Z")-target)<=86400000);
     if(!nearby.length)nearby=candidates.filter((m:any)=>Math.abs(Date.parse(String(m.date)+"T12:00:00Z")-target)<=259200000);
     if(!nearby.length)return null;
     const nearest=Math.min(...nearby.map((m:any)=>Math.abs(Date.parse(String(m.date)+"T12:00:00Z")-target)));
     const closest=nearby.filter((m:any)=>Math.abs(Date.parse(String(m.date)+"T12:00:00Z")-target)===nearest);
     const scores=new Set(closest.map((m:any)=>String(m.home_score)+"-"+String(m.away_score)));
     return scores.size===1?closest[0]:null;
    };
    for(const row of items){
     const match=findMatch(row);
     if(!match||match.completed!==true||match.home_score===null||match.away_score===null)continue;
     const hs=Number(match.home_score),as=Number(match.away_score);
     if(!Number.isInteger(hs)||!Number.isInteger(as))continue;
     const market=String(row.model_market||"").toLowerCase(),pick=String(row.model_selection||"").trim().toLowerCase();
     let outcome:string|null=null;
     if(market==="1x2")outcome=pick==="home"?(hs>as?"WON":"LOST"):pick==="draw"?(hs===as?"WON":"LOST"):pick==="away"?(as>hs?"WON":"LOST"):null;
     else if(market==="double chance")outcome=pick==="1x"?(hs>=as?"WON":"LOST"):pick==="x2"?(as>=hs?"WON":"LOST"):pick==="12"?(hs!==as?"WON":"LOST"):null;
     else if(market==="btts")outcome=pick==="yes"?(hs>0&&as>0?"WON":"LOST"):pick==="no"?(hs===0||as===0?"WON":"LOST"):null;
     else if(market==="goals"){
      const line=pick.match(/^(over|under)\s*(\d+(?:\.\d+)?)$/),total=hs+as;
      if(line){const n=Number(line[2]);outcome=Number.isInteger(n)&&total===n?"VOID":line[1]==="over"?(total>n?"WON":"LOST"):(total<n?"WON":"LOST")}
     }else if(market==="correct score"){
      const score=pick.match(/^(\d+)\s*[-:]\s*(\d+)$/);if(score)outcome=Number(score[1])===hs&&Number(score[2])===as?"WON":"LOST";
     }
     if(!outcome){unmatched++;continue}
     const params=new URLSearchParams({category:"eq."+row.category,match_id:"eq."+row.match_id});
     const patch=await fetch(supabaseUrl+"/rest/v1/engine_prediction_archive?"+params.toString(),{
      method:"PATCH",headers:patchHeaders,body:JSON.stringify({status:outcome,home_score:hs,away_score:as,result_source:"ESPN",updated_at:new Date().toISOString()})
     });
     if(patch.ok)settled++;else{lookupErrors++;console.error("Archive settlement write failed",row.match_id,patch.status,await patch.text())}
    }
   }
   return {settled,unmatched,lookupErrors};
  }
  if(action==="list"){
   const today=String(body?.today??"");if(!validDate(today))return reply(req,{error:"A local YYYY-MM-DD date is required"},400);
   const params=new URLSearchParams({select:"*",category:"eq."+category,match_date:"lt."+today,order:"match_date.desc,kickoff.desc",limit:"1000"});
   const readHeaders:Record<string,string>={apikey:adminKey,Accept:"application/json"};if(adminKey.startsWith("eyJ"))readHeaders.Authorization="Bearer "+adminKey;
   // Reconcile every overdue category in one history refresh, not only the
   // category currently selected in the UI. This keeps the dashboard's
   // historical result backlog moving without requiring category-by-category visits.
   const pendingParams=new URLSearchParams({select:"*",status:"eq.MODEL_ESTIMATE",match_date:"lt."+today,order:"match_date.desc,kickoff.desc",limit:"1000"});
   const pendingResponse=await fetch(supabaseUrl+"/rest/v1/engine_prediction_archive?"+pendingParams.toString(),{headers:readHeaders});
   const pendingData=await pendingResponse.json().catch(()=>[]);
   if(!pendingResponse.ok)throw new Error("Pending archive lookup failed ("+pendingResponse.status+"): "+JSON.stringify(pendingData).slice(0,500));
   const pendingRows=Array.isArray(pendingData)?pendingData:[];
   const settlement=await settleStored(pendingRows,today,apiKey);
   const refreshed=await fetch(supabaseUrl+"/rest/v1/engine_prediction_archive?"+params.toString(),{headers:readHeaders});
   const finalRows=await refreshed.json().catch(()=>rows);
   if(!refreshed.ok)throw new Error("Archive refresh after settlement failed ("+refreshed.status+")");
   const finalData=Array.isArray(finalRows)?finalRows:rows;const quality_metrics=await auditMetrics(category,finalData,supabaseUrl,adminKey);return reply(req,{predictions:finalData,count:finalData.length,category,settlement,quality_metrics});
  }
  return reply(req,{error:"Unsupported archive action"},400);
 }catch(error){console.error("Engine prediction archive failed",error);return reply(req,{error:error instanceof Error?error.message:"Archive operation failed"},500)}
});