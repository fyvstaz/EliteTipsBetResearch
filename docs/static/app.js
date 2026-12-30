// Production build 20261226-03 · model-probability-first Engine presentation
// Production build 20261209-73 · stricter VIP and quality-gated accumulators
// Production build 20261207-61 · durable daily-date ingestion, History, and previous-day results
// Production build 20261207-50
// Production build 20261204-33
// Production build 20261204-32
// Production build 20261204-31
// Production build 20261204-30
// Production build 20261204-29
// Production build 20261204-28
// Production build 20261204-27
// Production build 20261204-25
// Production build 20261204-24
// Production build 20261204-23
// Production build 20261204-22
// Production build 20261204-22
// Production build 20261204-21
// Production build 20261204-20
// Production build 20261204-19
// Production build 20261204-18
// Production build 20261204-17
// Production build 20261204-16
// Production build 20261204-15
// Production build 20261204-14
// Production build 20261204-13
// Production build 20261204-12
const state={category:"Low Risk Tips",day:true,resultsOnly:false,rows:[],view:"list",source:"elite",modelProfile:"standard",notice:"",loadVersion:0,loading:false,slip:[],slipOpen:false};
const $=id=>document.getElementById(id);
const CATEGORY_REGISTRY=Array.isArray(window.ELITE_CATEGORY_REGISTRY)?window.ELITE_CATEGORY_REGISTRY:[];
const ENGINE_CATEGORY_LABELS=Object.freeze(["Low Risk Tips","Football","Football VIP","Daily 10+ Odds","Big Risk Big Money"]);
const CATEGORY_LABELS=CATEGORY_REGISTRY.map(item=>item.label);
const syncAllButton=$("syncAllBtn");if(syncAllButton){syncAllButton.textContent="Sync all "+CATEGORY_REGISTRY.length;syncAllButton.title="Refresh all "+CATEGORY_REGISTRY.length+" Reference Feed categories";}
function visibleCategoryRegistry(){return state.source==="engine"?CATEGORY_REGISTRY.filter(item=>ENGINE_CATEGORY_LABELS.includes(item.label)):CATEGORY_REGISTRY;}
function renderCategoryNavigation(){
 if(!CATEGORY_REGISTRY.length||new Set(CATEGORY_REGISTRY.map(item=>item.label)).size!==CATEGORY_REGISTRY.length||new Set(CATEGORY_REGISTRY.map(item=>item.feedCategory)).size!==CATEGORY_REGISTRY.length)throw new Error("Prediction category registry is empty or contains duplicate labels/feed mappings.");
 const visible=visibleCategoryRegistry();
 const nav=$("categoryNav");
 nav.innerHTML=visible.map(item=>'<button type="button" class="nav-item'+(item.label===state.category?' active':'')+'" data-category="'+escapeHtml(item.label)+'" aria-current="'+(item.label===state.category?'page':'false')+'"><span class="nav-dot"></span><span>'+escapeHtml(item.label)+'</span></button>').join("");
}
function categoryConfig(label){return CATEGORY_REGISTRY.find(item=>item.label===label)||null;}


const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2800)}
function dateLabel(date,time){if(date===null||date===undefined||String(date).trim()==="")return "DATE UNAVAILABLE";const dateText=String(date).trim(),timeText=String(time||"").trim();const dateOnly=dateText.match(/^(\d{4})-(\d{2})-(\d{2})$/),clock=timeText.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);let parsed;if(dateOnly&&(!timeText||clock)){parsed=new Date(Number(dateOnly[1]),Number(dateOnly[2])-1,Number(dateOnly[3]),clock?Number(clock[1]):0,clock?Number(clock[2]):0,clock&&clock[3]?Number(clock[3]):0)}else{parsed=new Date([dateText,timeText].filter(Boolean).join(" "))}if(Number.isNaN(parsed.getTime()))return [dateText,timeText].filter(Boolean).join(" · ");const datePart=parsed.toLocaleDateString(undefined,{day:"2-digit",month:"short",year:"numeric"});return datePart+(timeText?" · "+parsed.toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"}):"")}
function scoreIntegrityMarkup(row){
 if(row.score_integrity==="conflicting_cross_category_scores")return '<span class="score-integrity-chip" title="Settled source records disagree on this fixture score. The score is hidden until verified.">SCORE CONFLICT · HIDDEN</span>';
 if(row.score_integrity==="impossible_zero_zero_basketball")return '<span class="score-integrity-chip" title="A 0–0 basketball score is not accepted as a verified final score.">SCORE UNVERIFIED</span>';
 return "";
}
function outcomeMarkup(row){return '<span class="outcome-badge outcome-'+escapeHtml(row.result_status||"unresolved")+'">'+escapeHtml(row.result_label||"RESULT UNAVAILABLE")+'</span>'+(row.score?'<span class="final-score">FINAL · '+escapeHtml(row.score)+'</span>':"")+scoreIntegrityMarkup(row)}
function renderPriceCapture(row){
 if(state.view==="list"||state.source!=="engine"||!state.day||!row.model||row.result_status!=="pending"||!row.prediction_version_id)return "";
 const chosenMarket=row.priceCaptureMarket||row.model_market||"",marketOptions=row.model_market==="Double Chance"?'<option value="Double Chance" '+(chosenMarket==="Double Chance"?"selected":"")+'>Direct Double Chance price</option><option value="1X2" '+(chosenMarket==="1X2"?"selected":"")+'>Underlying 1X2 outcomes (market baseline)</option>':'<option value="'+escapeHtml(row.model_market||"")+'" selected>'+escapeHtml(row.model_market||"")+'</option>',defaultSelection=row.model_market==="Double Chance"&&chosenMarket==="1X2"?"Home":String(row.model_selection||"");
 return '<form class="odds-capture" data-match-id="'+escapeHtml(row.match_id)+'" data-version-id="'+escapeHtml(row.prediction_version_id)+'">'+
 '<strong>Capture actual bookmaker quote</strong>'+
 '<label>Snapshot type<select name="snapshot_type" required><option value="entry">Entry price (at pick publication)</option><option value="closing">Closing price (within 24h before kickoff)</option></select></label>'+
 '<label>Bookmaker<input name="bookmaker" type="text" placeholder="e.g. SportyBet" required maxlength="80"></label>'+
 '<label>Price market<select name="market" required>'+marketOptions+'</select></label>'+
 '<label>Market outcome<input name="selection" type="text" value="'+escapeHtml(defaultSelection)+'" required maxlength="80"></label>'+
 '<label>Actual decimal price<input name="decimal_odds" type="number" min="1.01" max="999" step="0.001" placeholder="e.g. 1.85" required></label>'+
 '<label>Source reference (optional)<input name="source_reference" type="url" placeholder="URL to odds page"></label>'+
 '<button type="submit">Capture timestamped price</button>'+
 '<small>Manual entry records the quote with current timestamp. It must be pre-kickoff. For a market baseline, capture every outcome for the same bookmaker within one short quote window. This is not an automatic sportsbook feed.</small></form>';
}
function renderCouponSummary(row,legCount){
 if(!row||!row.coupon_name)return "";
 const legs=Number(legCount||0);
 const total=Number(row.coupon_total_odds),probability=Number(row.coupon_probability);
 const probabilityLabel=Number.isFinite(probability)?(probability*100).toFixed(2)+"%":"not calculated";
 if(legs<2){
  const needed=Math.max(0,2-legs);
  return '<section class="accumulator-summary accumulator-incomplete"><div class="accumulator-summary-head"><strong>'+escapeHtml(row.coupon_name)+'</strong><span class="accumulator-leg-count">'+legs+' '+(legs===1?'leg':'legs')+'</span></div><div class="accumulator-total"><span>ACCUMULATOR STATUS</span><strong>NOT FORMED</strong></div><div class="accumulator-meta"><span>'+legs+' qualifying '+(legs===1?'pick':'picks')+' found</span><span>'+needed+' more '+(needed===1?'pick':'picks')+' needed (minimum 2)</span></div><p>Individual match predictions are available below. This card summarizes a multi-pick accumulator; combined model probability is withheld until at least two eligible picks qualify.</p></section>';
 }
 const oddsLabel=Number.isFinite(total)?total.toFixed(3):"NOT CALCULATED";
 return '<section class="accumulator-summary"><div class="accumulator-summary-head"><strong>'+escapeHtml(row.coupon_name)+'</strong><span class="accumulator-leg-count">'+legs+' legs</span></div><div class="accumulator-meta"><span>Combined model probability: '+escapeHtml(probabilityLabel)+'</span><span>Model estimate only · NOT bookmaker odds</span></div><p>Combined probability multiplies each selected model probability assuming independence. It is not independently calibrated; accumulator remains shadow research.</p></section>';
}
// League-market watchlist: research/validation priority only. Never alters probabilities or selection.
function canonicalWatchlistLeague(value){
 const key=String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
 const aliases={
  "turkey league":"Turkey League","turkish league":"Turkey League","turkey super lig":"Turkey League","turkish super lig":"Turkey League","super lig":"Turkey League",
  "champions league":"Champions League","uefa champions league":"Champions League",
  "uefa nations":"UEFA Nations League","uefa nationel":"UEFA Nations League","uefa nations league":"UEFA Nations League","nations league":"UEFA Nations League",
  "spain league":"Spain League","la liga":"Spain League","spanish la liga":"Spain League",
  "italy league":"Italy League","serie a":"Italy League","italian serie a":"Italy League",
  "england premier league":"England Premier League","english premier league":"England Premier League","premier league":"England Premier League",
  "uefa league":"UEFA League","uefa europa league":"UEFA League","europa league":"UEFA League"
 };
 return aliases[key]||"";
}
function watchlistMarketGroup(row){
 const market=String(row.model_market||row.market||row.market_group||row.selection||"").toLowerCase();
 if(/correct\s*score/.test(market))return "Correct Score";
 if(/\b1x2\b|match\s*winner|full\s*time\s*result|moneyline|handicap/.test(market))return "Match Winner / Handicap";
 return "";
}
function leagueMarketPriority(row){
 const league=canonicalWatchlistLeague(row.league),market=watchlistMarketGroup(row);
 if(!league||!market)return "";
 const priorities={
  "Turkey League":["Match Winner / Handicap","Correct Score"],
  "Champions League":["Match Winner / Handicap"],
  "UEFA Nations League":["Match Winner / Handicap"],
  "Spain League":["Match Winner / Handicap"],
  "Italy League":["Match Winner / Handicap","Correct Score"],
  "England Premier League":["Match Winner / Handicap"],
  "UEFA League":["Match Winner / Handicap","Correct Score"]
 };
 return (priorities[league]||[]).includes(market)?league+" · "+market:"";
}
function renderLeagueMarketPriority(row){
 if(state.source!=="engine")return "";
 const priority=leagueMarketPriority(row);
 return priority?'<span class="research-priority" title="Reference-feed relationship selected for additional validation only; no probability boost or selection override is applied.">VALIDATION PRIORITY · '+escapeHtml(priority)+'</span>':"";
}
function renderProbabilityScore(row){
 if(state.source!=="elite")return "";
 const p=Number(row.probability);
 if(!Number.isFinite(p)||p<=0||p>1)return '<span class="probability-chip probability-pending">MODEL PROBABILITY NOT RECORDED</span>';
 return '<span class="probability-chip">MODEL PROBABILITY · '+(p*100).toFixed(1)+'%'+'</span>';
}
function probabilityMatchKey(row){
 return [normalizeDate(row.match_date||row.display_date||row.coupon_date),normalizeTeam(row.home),normalizeTeam(row.away),normalizeTeam(row.selection)].join("|");
}
async function fetchEliteProbabilityScores(category){
 const response=await fetch(SUPABASE_URL+"/functions/v1/elite-tips-probability-public",{
  method:"POST",headers:{apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+SUPABASE_ANON_JWT,"Content-Type":"application/json"},
  body:JSON.stringify({category})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||"Elite probability lookup failed ("+response.status+")");
 return Array.isArray(data.predictions)?data.predictions:[];
}

function hasModelPrice(row){
 const fair=Number(row.fair_odds),modelFair=Number(row.model_fair_odds);
 return Boolean(row.model)||row.odds_type==="model_fair"||(Number.isFinite(fair)&&fair>1)||(Number.isFinite(modelFair)&&modelFair>1);
}
function modelProbabilityValue(row){
 const probability=Number(row.probability);
 return Number.isFinite(probability)&&probability>=0&&probability<=1?(probability*100).toFixed(1)+"%":"—";
}
function predictionOdds(row){
 if(hasModelPrice(row))return null;
 const raw=row.bookmaker_odds??row.odds,number=Number(raw);
 return Number.isFinite(number)&&number>1?number:null;
}
function predictionOddsLabel(row){return "DECIMAL ODDS";}
function canonicalPredictionLine(row){
 const home=String(row.home||"Home team"),away=String(row.away||"Away team"),market=String(row.selection||"Selection unavailable"),base=home+" vs "+away+" - "+market;
 if(hasModelPrice(row))return base;
 const odds=predictionOdds(row);
 return base+" @ "+(odds===null?"Odds unavailable":odds.toFixed(3));
}
function slipKey(row){
 const clean=value=>String(value??"").normalize("NFKC").trim().toLowerCase().replace(/\\s+/g," ");
 return [clean(row.home),clean(row.away),String(row.match_date||row.display_date||row.coupon_date||"").slice(0,10),clean(row.selection)].join("|");
}
function slipEligible(row){
 return !hasModelPrice(row)&&state.day&&!state.resultsOnly&&row.result_status==="pending"&&!row.is_stale&&predictionOdds(row)!==null;
}
function isCushionMarket(row){
 const market=String(row.selection||"").toLowerCase();
 return /double\s*chance.*\b(1x|x2)\b|\b(1x|x2)\b.*double\s*chance|over\s*1\.5/.test(market);
}
function isAwayWinRisk(row){
 const market=String(row.selection||"").toLowerCase();
 return /away\s+win|match\s+winner\s*[:\-]?\s*2\b|1x2\s*[:\-]?\s*2\b/.test(market);
}
function slipButton(row){
 const key=slipKey(row),inSlip=(Array.isArray(state.slip)?state.slip:[]).some(leg=>leg.key===key),eligible=slipEligible(row),hasOdds=predictionOdds(row)!==null,label=inSlip?"✓ In Slip":hasModelPrice(row)?"Bookmaker quote required":eligible?"+ Add to Slip":!hasOdds?"Odds unavailable":"Upcoming fixtures only";
 return '<button type="button" class="slip-add-btn'+(inSlip?' in-slip':'')+'" data-slip-add="'+escapeHtml(key)+'" '+(!eligible&&!inSlip?'disabled':'')+' aria-pressed="'+String(inSlip)+'">'+label+'</button>'+
  (isCushionMarket(row)?'<span class="market-discipline safe-market">ACCUMULATOR CUSHION MARKET</span>':isAwayWinRisk(row)?'<span class="market-discipline risk-market">HIGH-VARIANCE AWAY WIN</span>':'');
}
function renderSlipTray(){
 const tray=$("accumulatorTray");if(!tray)return;
 const legs=state.slip,total=legs.reduce((product,leg)=>product*leg.odds,1);
 $("slipToggle").textContent="View Bet Slip ("+legs.length+" "+(legs.length===1?"selection":"selections")+")";
 $("slipPanel").hidden=!state.slipOpen;$("slipToggle").setAttribute("aria-expanded",String(state.slipOpen));
 $("slipTotal").textContent=legs.length?("~"+total.toFixed(2)+"x"):"—";
 $("slipLegs").innerHTML=legs.length?legs.map((leg,index)=>'<li class="slip-leg"><div class="slip-leg-copy"><strong>'+escapeHtml(leg.home)+' vs '+escapeHtml(leg.away)+'</strong><span>'+escapeHtml(leg.market)+'</span><small>@ '+leg.odds.toFixed(3)+' · '+escapeHtml(leg.oddsLabel)+'</small></div><button type="button" class="slip-remove-btn" data-slip-remove="'+escapeHtml(leg.key)+'" aria-label="Remove '+escapeHtml(leg.home)+' vs '+escapeHtml(leg.away)+' from slip">Remove</button></li>').join(""):'<li class="slip-empty">No selections added yet. Add eligible upcoming picks from the fixture cards.</li>';
 $("copySlipBtn").disabled=!legs.length;$("clearSlipBtn").disabled=!legs.length;
 $("clearSlipBtn").textContent="Clear slip";
}
function addSlipLeg(row){
 const key=slipKey(row);if(state.slip.some(leg=>leg.key===key)){renderSlipTray();toast("This selection is already in the slip.");return}
 const odds=predictionOdds(row);if(!slipEligible(row)||odds===null){toast("Only upcoming selections with an actual displayed decimal price can be added; internal model estimates are never treated as bookmaker quotes.");return}
 state.slip.push({key,home:String(row.home||"Home team"),away:String(row.away||"Away team"),market:String(row.selection||"Selection unavailable"),odds,oddsLabel:predictionOddsLabel(row)});
 state.slipOpen=false;render();toast("Selection added. Continue adding picks; open View Bet Slip when ready.");
}
async function copySlipSelections(){
 if(!state.slip.length)return;
 const text=state.slip.map(leg=>leg.home+" vs "+leg.away+" - "+leg.market).join("\n");
 try{await navigator.clipboard.writeText(text);toast("Selections copied in clean plain text.");}
 catch(error){
  const area=document.createElement("textarea");area.value=text;area.setAttribute("readonly","");area.style.position="fixed";area.style.opacity="0";document.body.appendChild(area);area.select();
  try{if(!document.execCommand("copy"))throw new Error("Clipboard unavailable");toast("Selections copied in clean plain text.");}
  catch(copyError){toast("Clipboard access unavailable in this browser.");}
  finally{area.remove();}
 }
}

function renderCard(row){const modelPrice=hasModelPrice(row),odds=predictionOdds(row),oddsText=modelPrice?modelProbabilityValue(row):(odds===null?"—":odds.toFixed(3)),oddsLabel=modelPrice?"MODEL PROBABILITY":predictionOddsLabel(row);return `<article class="prediction-card">
  <div class="card-top"><span class="league">${escapeHtml(row.league||"Football")}</span><span class="date-chip">${escapeHtml(dateLabel(row.display_date||row.match_date||row.coupon_date,row.match_time))}</span>${row.is_stale?'<span class="stale-chip" title="Not present in the latest fully completed upstream refresh">STALE · NOT IN LATEST FEED</span>':""}</div>
  <div class="canonical-pick-line">${escapeHtml(canonicalPredictionLine(row))}</div>
  <div class="teams"><div class="team team-home">${escapeHtml(row.home||"Home team")}</div><span class="versus">VS</span><div class="team team-away">${escapeHtml(row.away||"Away team")}</div></div>
  <div class="outcome-row">${outcomeMarkup(row)}</div>${renderProbabilityScore(row)}${renderLeagueMarketPriority(row)}
  <div class="card-bottom"><div><span class="selection-label">PREDICTION</span><span class="selection">${escapeHtml(row.selection||"Selection unavailable")}</span></div><div class="odds"><strong>${escapeHtml(oddsText)}</strong><small>${oddsLabel}</small></div></div>
  ${row.result_source?'<div class="coupon-line">Result source: '+escapeHtml(row.result_source)+'</div>':""}
  ${row.model?'<div class="coupon-line">Experimental · H '+escapeHtml(row.home_sample)+' / A '+escapeHtml(row.away_sample)+' samples · '+(row.league==="ATP Tour"||row.league==="WTA Tour"?"player-form history":(row.league==="NBA"||row.league==="WNBA"?"expected points ":"xG ")+escapeHtml(row.expected_home_goals)+"–"+escapeHtml(row.expected_away_goals))+' · '+escapeHtml(row.history_source||"ESPN")+' history</div>':""}
 ${row.vip_qualification?'<div class="coupon-line vip-qualification">VIP STANDARD · '+escapeHtml(row.vip_qualification)+'</div>':""}${row.price_requirement?'<div class="coupon-line">PRICE GATE · '+escapeHtml(row.price_requirement)+'</div>':""}${renderPriceCapture(row)} ${slipButton(row)} </article>`}
function renderListRow(row){const modelPrice=hasModelPrice(row),odds=predictionOdds(row),oddsText=modelPrice?modelProbabilityValue(row):(odds===null?"—":odds.toFixed(3)),oddsLabel=modelPrice?"MODEL PROBABILITY":predictionOddsLabel(row);return `<article class="prediction-list-row">
  <div class="list-match"><span class="list-teams"><span class="team-home">${escapeHtml(row.home||"Home team")}</span> <i>vs</i> <span class="team-away">${escapeHtml(row.away||"Away team")}</span></span><span class="list-meta">${escapeHtml(row.league||"Football")} · ${escapeHtml(dateLabel(row.display_date||row.match_date||row.coupon_date,row.match_time))}</span></div>
  <div class="list-pick"><strong class="market-value">${escapeHtml(row.selection||"Selection unavailable")}</strong>${renderProbabilityScore(row)}${renderLeagueMarketPriority(row)}${row.vip_qualification?'<small class="coupon-line vip-qualification">VIP · '+escapeHtml(row.vip_qualification)+'</small>':""}</div>
  <div class="list-result">${outcomeMarkup(row)}${row.is_stale?'<span class="stale-chip">STALE</span>':""}${row.result_source?'<span class="list-meta">Score: '+escapeHtml(row.result_source)+'</span>':""}</div>
  <div class="list-odds"><strong>${escapeHtml(oddsText)}</strong><small>${oddsLabel}</small></div>
  <div class="list-actions">${row.price_requirement?'<small class="list-price-gate">PRICE GATE · '+escapeHtml(row.price_requirement)+'</small>':""}${slipButton(row)}</div>
</article>`}
function renderDetail(row,index){const modelPrice=hasModelPrice(row),odds=predictionOdds(row),oddsText=modelPrice?modelProbabilityValue(row):(odds===null?"—":odds.toFixed(3)),oddsLabel=modelPrice?"MODEL PROBABILITY":predictionOddsLabel(row);return `<article class="detail-card">
  <div class="detail-heading"><span class="detail-index">MATCH ${String(index+1).padStart(2,"0")}</span><span class="league">${escapeHtml(row.league||"Football")}</span><span class="date-chip">${escapeHtml(dateLabel(row.display_date||row.match_date||row.coupon_date,row.match_time))}</span></div>
  <div class="detail-teams"><div><span class="detail-team-label">HOME</span><strong class="team-home">${escapeHtml(row.home||"Home team")}</strong></div><span class="detail-versus">VS</span><div><span class="detail-team-label">AWAY</span><strong class="team-away">${escapeHtml(row.away||"Away team")}</strong></div></div>
  <div class="canonical-pick-line">${escapeHtml(canonicalPredictionLine(row))}</div><div class="detail-grid"><div><span class="selection-label">PREDICTION / MARKET</span><strong class="market-value">${escapeHtml(row.selection||"Selection unavailable")}</strong>${renderProbabilityScore(row)}</div><div><span class="selection-label">${oddsLabel}</span><strong>${escapeHtml(oddsText)}</strong></div><div><span class="selection-label">RESULT</span><div class="outcome-row detail-outcome">${outcomeMarkup(row)}</div></div><div><span class="selection-label">${row.model?(row.league==="NBA"||row.league==="WNBA"?"EXPECTED POINTS":row.league==="ATP Tour"||row.league==="WTA Tour"?"PLAYER FORM":"EXPECTED GOALS (xG)"):"FINAL SCORE"}</span><strong>${row.model?(row.league==="ATP Tour"||row.league==="WTA Tour"?"H "+row.home_sample+" / A "+row.away_sample+" recent matches":escapeHtml(row.expected_home_goals+" – "+row.expected_away_goals)+(row.league==="NBA"||row.league==="WNBA"?" points":" goals")):escapeHtml(row.score||"Not available")}</strong></div></div>
  ${renderLeagueMarketPriority(row)}<div class="detail-footer"><span>${row.model?'ESPN history · samples H '+escapeHtml(row.home_sample)+' / A '+escapeHtml(row.away_sample):row.coupon_name?'Accumulator leg':"Coupon information unavailable"}${row.result_source?' · Result source: '+escapeHtml(row.result_source):""}</span>${row.is_stale?'<span class="stale-chip">STALE · NOT IN LATEST FEED</span>':row.model?'<span class="current-chip">MODEL OUTPUT · EXPERIMENTAL</span>':'<span class="current-chip">IN LATEST FEED</span>'}</div>
 ${row.vip_qualification?'<div class="coupon-line vip-qualification">VIP STANDARD · '+escapeHtml(row.vip_qualification)+'</div>':""}${row.price_requirement?'<div class="coupon-line">PRICE GATE · '+escapeHtml(row.price_requirement)+'</div>':""}${renderPriceCapture(row)} ${slipButton(row)} </article>`}
function activeProfileLabel(){return ({standard:"Standard Engine","elite-low-risk":"Elite Low Risk Model — Double Chance","balanced-value":"Balanced Value","higher-odds":"Higher Odds · Quote Required"})[state.modelProfile]||"Standard Engine"}
function updateModelProfileUI(){const wrap=$("modelProfileWrap");if(wrap)wrap.hidden=state.source!=="engine";document.body.classList.toggle("engine-source",state.source==="engine");const select=$("modelProfileSelect");if(select)select.value=state.modelProfile}
function render(){
 document.body.classList.toggle("list-density",state.view==="list");
 renderSlipTray();
 const query=$("searchInput").value.trim().toLowerCase();
 const rows=state.rows.filter(row=>[row.home,row.away,row.league,row.selection,row.coupon_name,row.display_date,row.match_date,row.coupon_date,row.result_label].some(v=>String(v??"").toLowerCase().includes(query)));
 $("pickCount").textContent=state.rows.length.toLocaleString();$("pickCount").parentElement.querySelector("small").textContent=state.source==="engine"?"Passing model gates":"In selected category";
 $("fixtureCount").textContent=new Set(state.rows.map(r=>r.match_id?"id:"+r.match_id:[r.home,r.away,r.display_date||r.match_date||r.coupon_date].join("|"))).size.toLocaleString();
 $("winsCount").textContent=state.rows.filter(row=>row.result_status==="won").length.toLocaleString();
 $("lossesCount").textContent=state.rows.filter(row=>row.result_status==="lost").length.toLocaleString();

 $("visibleCount").textContent=rows.length+" PICKS";
 $("resultCaption").textContent=(state.source==="elite"?(state.day?"Current feed · ":state.resultsOnly?"Previous day results · ":"History · ")+state.category:"Independent engine · "+(state.modelProfile==="standard"?state.category:activeProfileLabel())+(state.day?" · Today":state.resultsOnly?" · Previous day results":" · History"))+" · "+({card:"Card view",list:"List view",detail:"Detailed view"}[state.view]);
 const winCount=state.rows.filter(row=>row.result_status==="won").length,lossCount=state.rows.filter(row=>row.result_status==="lost").length,voidCount=state.rows.filter(row=>row.result_status==="void").length,unresolvedCount=Math.max(0,state.rows.length-winCount-lossCount-voidCount);
 const settledCount=winCount+lossCount;
 $("hitRateCount").textContent=settledCount?(winCount/settledCount*100).toFixed(1)+"%":"—";
 $("hitRateCount").parentElement.querySelector("small").textContent=settledCount?winCount+" wins / "+settledCount+" settled · void excluded · not ROI":"No settled outcomes yet";
 $("feedHint").textContent=state.notice||(state.rows.length?(state.day?`${state.rows.filter(row=>row.is_stale).length} stale · ${state.rows.length-state.rows.filter(row=>row.is_stale).length} current · freshness depends on last completed sync`:`VERIFIED RESULTS: ${winCount} WON · ${lossCount} LOST · ${voidCount} VOID · ${unresolvedCount} awaiting a verified final score`):"No saved predictions yet");
 const list=$("predictionList");
 list.className="prediction-list view-"+state.view;
 if(!rows.length&&state.loading){list.innerHTML='<div class="empty-state"><div class="empty-icon">⚽</div><h3>Loading predictions</h3><p>'+escapeHtml(state.notice||"Fetching the selected feed…")+'</p></div>';return}
 if(!rows.length){const emptyMessage=state.notice||(state.source==="engine"?"No picks passed this category’s model rules.":"Try another category or period, clear your search, or refresh the feed.");list.innerHTML='<div class="empty-state"><div class="empty-icon">⚽</div><h3>No predictions found</h3><p>'+escapeHtml(emptyMessage)+'</p></div>';return}
 const couponRow=state.rows.find(row=>row.coupon_name),couponLegCount=state.rows.filter(row=>row.coupon_name).length;
 const couponSummary=couponRow?renderCouponSummary(couponRow,couponLegCount):"";
 list.innerHTML=couponSummary+(state.view==="list"?rows.map(renderListRow).join(""):state.view==="detail"?rows.map(renderDetail).join(""):rows.map(renderCard).join(""));
}
const SUPABASE_URL="https://rtufztdnqehmttzrsded.supabase.co";
const SUPABASE_PUBLIC_KEY="sb_publishable_pJHkwxJZTkhm7CglOTPDwA_MSX_MRg0";
const SUPABASE_ANON_JWT="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ0dWZ6dGRucWVobXR0enJzZGVkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzNzY5NzUsImV4cCI6MjExMTk1Mjk3NX0.qubmWKiq8ee0oimNty80F3kSqzPW1uYIOKpIdzkRY98";
const PUBLIC_COLUMNS="id,category,api_category,coupon_id,coupon_name,coupon_date,match_id,home,away,league,match_date,match_time,selection,odds,status,home_score,away_score,api_page,api_day,retrieved_at,last_seen_at,is_stale";
function apiHeaders(){return {apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+SUPABASE_ANON_JWT,Accept:"application/json"}}
function normalizeDate(value){
 const s=String(value||"").trim();if(!s)return "";
 const iso=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
 if(iso&&s.length===10){const dateOnly=iso[1]+"-"+iso[2]+"-"+iso[3],valid=new Date(dateOnly+"T00:00:00Z");if(Number.isNaN(valid.getTime())||valid.toISOString().slice(0,10)!==dateOnly)return "";return dateOnly}
 let m=s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
 if(m){let first=Number(m[1]),second=Number(m[2]),y=Number(m[3]);const dayFirst=s.includes(".")||first>12;const d=dayFirst?first:second,mo=dayFirst?second:first;if(mo<1||mo>12||d<1||d>31)return "";return y+"-"+String(mo).padStart(2,"0")+"-"+String(d).padStart(2,"0")}
 const parsed=new Date(s);if(Number.isNaN(parsed.getTime()))return "";
 const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(parsed);
 const fields=Object.fromEntries(parts.filter(p=>p.type!=="literal").map(p=>[p.type,p.value]));
 return fields.year+"-"+fields.month+"-"+fields.day
}
function lagosToday(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const fields=Object.fromEntries(parts.filter(p=>p.type!=="literal").map(p=>[p.type,p.value]));
 return fields.year+"-"+fields.month+"-"+fields.day
}
function previousCalendarDate(date){const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10)}
function fixtureFeedDate(row,today=lagosToday()){
 const matchDate=normalizeDate(row.match_date||row.coupon_date),couponDate=normalizeDate(row.coupon_date);
 // The source sometimes publishes today's pending fixtures in today's daily
 // coupon while its match_date field is one or more days behind. For records
 // explicitly tagged api_day=true, trust the exact current coupon date only
 // while the source status is still pending. Historical, live and settled
 // records continue to use their actual match_date and are never shifted.
 if(row.api_day===true&&couponDate===today&&pendingStatus(row.status))return today;
 return matchDate;
}
function isFutureFixture(row,today=lagosToday(),dateOverride=fixtureFeedDate(row,today)){
 if(!dateOverride||dateOverride<today)return false;if(dateOverride>today)return true;
 const kickoff=String(row.match_time||"").match(/^(\d{1,2}):(\d{2})/);if(!kickoff)return false;
 const now=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date());
 return String(kickoff[1]).padStart(2,"0")+":"+kickoff[2]>now;
}
let backupSnapshotPromise=null,backupSnapshotMeta=null,backupSnapshotActive=false,activeLoadController=null,backupSnapshotGeneration=0;
function shouldUseFreshBackup(dbRows,backupRows,generatedAt,now=Date.now(),scopeFailed=false){
 if(scopeFailed||!Array.isArray(backupRows)||!backupRows.length)return false;
 const latestSeen=(dbRows||[]).reduce((latest,row)=>{const value=Date.parse(String(row.last_seen_at||row.retrieved_at||""));return Number.isFinite(value)?Math.max(latest,value):latest;},-Infinity);
 const backupAt=Date.parse(String(generatedAt||""));
 const staleCount=(dbRows||[]).filter(row=>row.is_stale===true).length;
 const freshDbCount=(dbRows||[]).filter(row=>row.is_stale!==true).length;
 const freshBackupCount=backupRows.filter(row=>row.is_stale!==true).length;
 const staleRatio=dbRows?.length?staleCount/dbRows.length:1;
 const needsBackup=!dbRows?.length||freshDbCount===0||staleRatio>=0.5||!Number.isFinite(latestSeen)||now-latestSeen>45*60*1000;
 return needsBackup&&Number.isFinite(backupAt)&&backupAt>latestSeen&&freshBackupCount>=freshDbCount;
}
async function fetchBackupRows(filters,originalError,signal){
 const generation=backupSnapshotGeneration;
 try{
  if(signal?.aborted)throw signal.reason||new DOMException("Aborted","AbortError");
  if(!backupSnapshotPromise)backupSnapshotPromise=fetch("data/elite-feed.json?backup=1",{cache:"no-store",signal}).then(async response=>{
   if(!response.ok)throw new Error("GitHub Pages backup snapshot unavailable ("+response.status+")");
   const payload=await response.json();
   if(payload.schema!=="xkp-elite-feed-backup-v1"||!Array.isArray(payload.predictions))throw new Error("Backup snapshot schema is invalid");
   return payload;
  }).catch(error=>{if(generation===backupSnapshotGeneration)backupSnapshotPromise=null;throw error});
  const payload=await backupSnapshotPromise;
  if(signal?.aborted||generation!==backupSnapshotGeneration)throw signal?.reason||new DOMException("Superseded feed load","AbortError");
  backupSnapshotMeta={generated_at:payload.generated_at||null,row_count:payload.predictions.length,lagos_date:payload.lagos_date||null,scopes_failed:Array.isArray(payload.scopes_failed)?payload.scopes_failed:[]};
  return payload.predictions.filter(row=>Object.entries(filters).every(([key,expression])=>{
   const match=String(expression).match(/^eq\.(.*)$/);
   if(!match)return true;
   return String(row[key])===match[1];
  }));
 }catch(fallbackError){
  if(signal?.aborted||generation!==backupSnapshotGeneration)throw signal?.reason||fallbackError;
  throw new Error(String(originalError?.message||originalError)+"; independent GitHub backup also unavailable: "+String(fallbackError.message||fallbackError));
 }
}
async function fetchWithTimeout(url,options={},timeoutMs=10000){
 const controller=new AbortController(),parentSignal=options.signal;
 const abort=()=>controller.abort(parentSignal?.reason);
 if(parentSignal){if(parentSignal.aborted)abort();else parentSignal.addEventListener("abort",abort,{once:true});}
 const timeout=setTimeout(()=>controller.abort(),timeoutMs);
 try{return await fetch(url,{...options,signal:controller.signal});}
 finally{clearTimeout(timeout);parentSignal?.removeEventListener("abort",abort);}
}
async function fetchRows(filters,signal){
 let rows=[],offset=0;
 try{
  for(let page=0;page<20;page++){
   if(signal?.aborted)throw signal.reason||new DOMException("Aborted","AbortError");
   const params=new URLSearchParams({select:PUBLIC_COLUMNS,limit:"1000",offset:String(offset),order:"match_date.asc,id.asc"});
   Object.entries(filters).forEach(([k,v])=>params.set(k,v));
   const url=SUPABASE_URL+"/rest/v1/elite_tips_public_predictions?"+params.toString();
   const response=await fetchWithTimeout(url,{headers:apiHeaders(),signal},10000);
   if(response.status===416&&rows.length)break;
   if(!response.ok)throw new Error("Supabase data read failed ("+response.status+")");
   const batch=await response.json();rows.push(...batch);
   if(batch.length<1000)break;
   offset+=batch.length;
  }
  const latestSeen=rows.reduce((latest,row)=>{const value=Date.parse(String(row.last_seen_at||row.retrieved_at||""));return Number.isFinite(value)?Math.max(latest,value):latest;},-Infinity);
  const staleCount=rows.filter(row=>row.is_stale===true).length;
  const shouldCheckBackup=!rows.length||!Number.isFinite(latestSeen)||Date.now()-latestSeen>45*60*1000||(rows.length>0&&staleCount/rows.length>=0.5);
  if(shouldCheckBackup){
   try{
    const backupRows=await fetchBackupRows(filters,new Error("Supabase reference feed is stale"),signal);
    const categoryFilter=String(filters.api_category||"").replace(/^eq\./,""),dayFilter=filters.api_day===undefined?null:String(filters.api_day).replace(/^eq\./,"");
    const failedScopes=backupSnapshotMeta?.scopes_failed||[];
    const scopeFailed=!categoryFilter?failedScopes.length>0:failedScopes.some(item=>{const scope=String(item.scope||"");return scope.startsWith(categoryFilter+"|")&&(dayFilter===null||scope===categoryFilter+"|"+dayFilter)});
    if(shouldUseFreshBackup(rows,backupRows,backupSnapshotMeta?.generated_at,Date.now(),scopeFailed)){backupSnapshotActive=true;return backupRows;}
   }catch(backupError){if(signal?.aborted)throw signal.reason||backupError;}
  }
  return rows;
 }catch(error){
  if(signal?.aborted)throw signal.reason||error;
  const backupRows=await fetchBackupRows(filters,error,signal);
  backupSnapshotActive=true;
  return backupRows;
 }
}
const MAX_HISTORY_TEAMS_PER_REQUEST=30;
function buildHistoryLookupBatches(groups){
 return [...groups.entries()].flatMap(([league,teamSet])=>{
  const names=[...new Set([...teamSet].map(name=>String(name??"").trim()).filter(Boolean))];
  if(names.length<2)return [];
  const batchCount=Math.ceil(names.length/MAX_HISTORY_TEAMS_PER_REQUEST);
  const batchSize=Math.ceil(names.length/batchCount);
  const batches=[];
  for(let i=0;i<names.length;i+=batchSize)batches.push({league,teams:names.slice(i,i+batchSize)});
  return batches;
 });
}
async function fetchEngineHistory(league,teams){
 const response=await fetch(SUPABASE_URL+"/functions/v1/engine-team-history",{
  method:"POST",
  headers:{apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+SUPABASE_PUBLIC_KEY,"Content-Type":"application/json"},
  body:JSON.stringify({league,teams})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||"Independent ESPN history lookup failed ("+response.status+")");
 return data;
}
function sportsResultLeague(row){
 const league=String(row.league||"").trim(),category=String(row.category||"");
 if(league==="NBA"||league==="WNBA")return league;
 if(category==="Tennis Tips"){
  if(/\bWTA\b/i.test(league))return "WTA Tour";
  if(/\bATP\b|\bChallenger\b/i.test(league))return "ATP Tour";
 }
 return "";
}
async function fetchEngineSportsResults(rows){
 const groups=new Map();
 for(const row of rows){
  if(settledImageOutcome(row))continue;
  const league=sportsResultLeague(row),matchDate=normalizeDate(row.match_date||row.coupon_date);if(!league||!matchDate)continue;
  if(!groups.has(league))groups.set(league,[]);
  groups.get(league).push({...row,_result_lookup_date:matchDate});
 }
 const resolved=new Map();
 for(const [league,items] of groups){
  for(let offset=0;offset<items.length;offset+=100){
   const batch=items.slice(offset,offset+100);
   try{
    const response=await fetch(SUPABASE_URL+"/functions/v1/engine-sports-data",{
     method:"POST",headers:{apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+SUPABASE_PUBLIC_KEY,"Content-Type":"application/json"},
     body:JSON.stringify({action:"results",rows:batch.map(row=>({match_id:row.match_id,match_date:row._result_lookup_date,league,home:row.home,away:row.away}))})
    });
    const payload=await response.json().catch(()=>({}));
    if(!response.ok||!Array.isArray(payload.results))continue;
    for(let i=0;i<batch.length;i++){
     const result=payload.results[i],hs=Number(result?.home_score),as=Number(result?.away_score);
     if(!result||result.completed!==true||!Number.isFinite(hs)||!Number.isFinite(as))continue;
     resolved.set(String(batch[i].id),{home_score:hs,away_score:as,source:result.source||"ESPN"});
    }
   }catch(_error){}
  }
 }
 return resolved;
}
async function fetchEngineArchive(action,category,predictions=[],today=lagosToday(),modelVersion="20261209-79"){
 const response=await fetch(SUPABASE_URL+"/functions/v1/engine-prediction-archive",{
  method:"POST",headers:{apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+SUPABASE_PUBLIC_KEY,"Content-Type":"application/json"},
  body:JSON.stringify({action,category,predictions,today,model_version:modelVersion})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||"Engine prediction archive failed ("+response.status+")");
 return data;
}
function findEspnScore(row,scoreIndex){
 const date=normalizeDate(row.match_date||row.coupon_date);if(!date)return null;
 const key=[String(row.league||"").toLowerCase(),normalizeTeam(row.home),normalizeTeam(row.away)].join("|");
 const base=Date.parse(date+"T00:00:00Z"),indexed=scoreIndex.get(key)||[];let candidates=indexed.filter(x=>Math.abs(Date.parse(x.date+"T00:00:00Z")-base)<=86400000);
 // Legacy feed dates can drift by two calendar days. Only widen to 72 hours when no exact/adjacent-day completed result exists; uniqueness checks below still prevent ambiguous settlement.
 if(!candidates.length)candidates=indexed.filter(x=>Math.abs(Date.parse(x.date+"T00:00:00Z")-base)<=259200000);
 if(!candidates.length)return null;
 const nearest=Math.min(...candidates.map(x=>Math.abs(Date.parse(x.date+"T00:00:00Z")-base)));
 const closest=candidates.filter(x=>Math.abs(Date.parse(x.date+"T00:00:00Z")-base)===nearest);
 const scores=new Set(closest.map(x=>x.home_score+"|"+x.away_score));
 if(scores.size!==1)return null;
 const pair=[...scores][0].split("|").map(Number);return {home_score:pair[0],away_score:pair[1],source:"ESPN"}
}
function annotateReferenceScoreIntegrity(rows,contextRows=rows){
 const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
 const dateOf=row=>String(row.match_date||row.coupon_date||"").trim().slice(0,10);
 const isSettled=row=>{
  const status=String(row.status||"").toLowerCase();
  return status.includes("e3190eb4-3e86-4e9f-aac4-1c5825076a24")||status==="won"||
   status.includes("4db424f1-8999-4ef7-b67c-1ab77e1477da")||status==="lost";
 };
 const fixtureKey=row=>[String(row.league||"").trim().toLowerCase(),dateOf(row),normalize(row.home),normalize(row.away)].join("|");
 const scoresByFixture=new Map();
 for(const row of contextRows){
  if(!isSettled(row))continue;
  const hs=Number(row.home_score),as=Number(row.away_score);
  if(!dateOf(row)||!Number.isInteger(hs)||!Number.isInteger(as)||hs<0||as<0)continue;
  const key=fixtureKey(row);if(!scoresByFixture.has(key))scoresByFixture.set(key,new Set());
  scoresByFixture.get(key).add(hs+"|"+as);
 }
 const conflicts=new Set([...scoresByFixture.entries()].filter(([,scores])=>scores.size>1).map(([key])=>key));
 return rows.map(row=>{
  if(!isSettled(row))return row;
  const key=fixtureKey(row),hs=Number(row.home_score),as=Number(row.away_score);
  if(conflicts.has(key))return {...row,score_integrity:"conflicting_cross_category_scores"};
  if(/basketball|nba|wnba|euroleague|eurocup|fiba/i.test(String(row.league||""))&&hs===0&&as===0)
   return {...row,score_integrity:"impossible_zero_zero_basketball"};
  return row;
 });
}

function settledImageOutcome(row){
 const status=String(row.status||"").toLowerCase();
 if(status.includes("e3190eb4-3e86-4e9f-aac4-1c5825076a24")||status==="won")return "won";
 if(status.includes("4db424f1-8999-4ef7-b67c-1ab77e1477da")||status==="lost")return "lost";
 return null;
}
function fixtureTeamsKey(row){return [normalizeTeam(row.home),normalizeTeam(row.away)].join("|")}
function findCrossCategoryScore(row,scoreRows){
 const date=normalizeDate(row.match_date||row.coupon_date);if(!date)return null;
 const base=Date.parse(date+"T00:00:00Z"),key=fixtureTeamsKey(row),indexed=scoreRows.get(key)||[];let candidates=indexed.filter(x=>Math.abs(Date.parse(x.date+"T00:00:00Z")-base)<=86400000);
 // As above, allow a narrow fallback for known legacy date drift only if the normal one-day match misses.
 if(!candidates.length)candidates=indexed.filter(x=>Math.abs(Date.parse(x.date+"T00:00:00Z")-base)<=259200000);
 if(!candidates.length)return null;
 const nearest=Math.min(...candidates.map(x=>Math.abs(Date.parse(x.date+"T00:00:00Z")-base)));
 const closest=candidates.filter(x=>Math.abs(Date.parse(x.date+"T00:00:00Z")-base)===nearest);
 const scores=new Set(closest.map(x=>x.home_score+"|"+x.away_score));
 if(scores.size!==1)return null;
 const pair=[...scores][0].split("|").map(Number);return {home_score:pair[0],away_score:pair[1]};
}
async function enrichHistoricalResults(rows,allRows=rows){
 rows=annotateReferenceScoreIntegrity(rows,allRows);
 const scoreRows=new Map();
 for(const row of allRows){
  if(!settledImageOutcome(row))continue;
  if(row.home_score===null||row.home_score===""||row.away_score===null||row.away_score==="")continue;
  const hs=Number(row.home_score),as=Number(row.away_score),date=normalizeDate(row.match_date||row.coupon_date);if(!date||!Number.isFinite(hs)||!Number.isFinite(as))continue;
  const key=fixtureTeamsKey(row);if(!scoreRows.has(key))scoreRows.set(key,[]);
  scoreRows.get(key).push({date,home_score:hs,away_score:as});
 }
 const supported=new Set(["turkey league","england premier league","italy league","spain league","germany league","france league","portugal league","netherlands league","scotland league","denmark league","switzerland league","belgium league","greece league","champions league","uefa league","uefa nationel","champions league women","germany cup","england efl cup","england league cup","england fa cup","england 1 league","england championship","england champions league","germany 2 league","france 2 league","italy b league","italy cup","spain 2 league","spain segunda","spain cup","netherland 2 league","netherland cup","netherland league","brazil league","mexico league","norway league","sweden league","austria league","argentina league","argentina b league","portugal cup","usa league"]);
 const groups=new Map();
 for(const row of rows){
  const league=String(row.league||"").trim(),key=league.toLowerCase();if(!supported.has(key))continue;
  if(!groups.has(key))groups.set(key,{league,teams:new Set()});
  const group=groups.get(key);group.teams.add(String(row.home||"").trim());group.teams.add(String(row.away||"").trim());
 }
 const batches=[];
 for(const group of groups.values()){const teams=[...group.teams].filter(Boolean);for(let i=0;i<teams.length;i+=24)batches.push({league:group.league,teams:teams.slice(i,i+24)})}
 const results=await Promise.all(batches.map(async batch=>{try{return await fetchEngineHistory(batch.league,batch.teams)}catch(error){return {error:error.message,matches:[],matched_teams:[]}}}));
 const scoreIndex=new Map();
 for(const result of results){
  const aliases=new Map();for(const team of result.matched_teams||[])if(team.matched){aliases.set(normalizeTeam(team.requested),normalizeTeam(team.matched));aliases.set(normalizeTeam(team.matched),normalizeTeam(team.matched))}
  for(const match of result.matches||[]){
   const hs=Number(match.home_score),as=Number(match.away_score),date=normalizeDate(match.date);if(!date||!Number.isFinite(hs)||!Number.isFinite(as))continue;
   const home=aliases.get(normalizeTeam(match.home))||normalizeTeam(match.home),away=aliases.get(normalizeTeam(match.away))||normalizeTeam(match.away),league=String(match.league||"").toLowerCase();
   const key=[league,home,away].join("|");if(!scoreIndex.has(key))scoreIndex.set(key,[]);scoreIndex.get(key).push({date,home_score:hs,away_score:as});
  }
 }
 const sportsScores=await fetchEngineSportsResults(rows);
 return rows.map(row=>{
  if(settledImageOutcome(row))return row;
  const cross=findCrossCategoryScore(row,scoreRows);
  if(cross)return {...row,home_score:String(cross.home_score),away_score:String(cross.away_score),verified_score_source:"Elite settled cross-category record",status:"COMPLETED_VERIFIED"};
  const sports=sportsScores.get(String(row.id));
  if(sports)return {...row,home_score:String(sports.home_score),away_score:String(sports.away_score),verified_score_source:sports.source,status:"COMPLETED_ESPN"};
  const score=findEspnScore(row,scoreIndex);if(!score)return row;
  return {...row,home_score:String(score.home_score),away_score:String(score.away_score),verified_score_source:score.source,status:"COMPLETED_ESPN"};
 });
}
async function fetchEngineFixtures(date){
 const response=await fetch(SUPABASE_URL+"/functions/v1/engine-fixtures",{
  method:"POST",
  headers:{apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+SUPABASE_PUBLIC_KEY,"Content-Type":"application/json"},
  body:JSON.stringify({date})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||"Independent ESPN fixture lookup failed ("+response.status+")");
 return data;
}
function liveStatus(value){const s=String(value||"").toLowerCase();return /\b(live|in[-\s]?play|in progress|half[-\s]?time|halftime|extra time|penalt(?:y|ies)|first half|second half|1st half|2nd half)\b/.test(s)||/\/(?:live|inplay|in-play|playing)(?:[./?]|$)/.test(s)}
function pendingStatus(value){const s=String(value||"").toLowerCase();return s.includes("dca7ade1-99e5-4ac4-8e74-f4cffe2b387b")||["pending","upcoming","not started","scheduled","not settled"].some(x=>s.includes(x))}
function settlement(selection,hs0,as0,homeName="",awayName=""){
 if(hs0===null||hs0===undefined||String(hs0).trim()===""||as0===null||as0===undefined||String(as0).trim()==="")return "unresolved";
 const hs=Number(hs0),as=Number(as0),m=String(selection||"").trim().toLowerCase();
 if(!m||!Number.isFinite(hs)||!Number.isFinite(as))return "unresolved";
 if(/cancel|postpone|void|refund/.test(m))return "void";
 if(/ht\s*[-/]\s*ft|half\s*time\s*[-/]\s*full\s*time/.test(m))return "unresolved";
 const pairs=[...m.matchAll(/(\d+)\s*[-:]\s*(\d+)/g)].map(x=>[Number(x[1]),Number(x[2])]);
 if(pairs.length&&(/score|correct|\bor\b/.test(m)))return pairs.some(([h,a])=>h===hs&&a===as)?"won":"lost";
 const range=m.match(/total score\s*(\d+)\s*[-–]\s*(\d+)/);
 if(range){const total=hs+as,low=Number(range[1]),high=Number(range[2]);return total>=low&&total<=high?"won":"lost"}
 const teamLine=m.match(/^(.+?)\s+(over|under)\s*(\d+(?:[.,]\d+)?)/);
 if(teamLine){const prefix=normalizeTeam(teamLine[1]),hn=normalizeTeam(homeName),an=normalizeTeam(awayName),teamScore=hn&&prefix.includes(hn)?hs:an&&prefix.includes(an)?as:null;if(teamScore!==null){const line=Number(teamLine[3].replace(",","."));if(!Number.isFinite(line)||Math.abs(line*4-Math.round(line*4))>1e-8)return "unresolved";if(Number.isInteger(line)&&teamScore===line)return "void";return teamLine[2]==="over"?(teamScore>line?"won":"lost"):(teamScore<line?"won":"lost")}}
 let x=m.match(/\b(over|under)\s*(\d+(?:[.,]\d+)?)/);
 if(x){const line=Number(x[2].replace(",",".")),total=hs+as;if(!Number.isFinite(line)||Math.abs(line*4-Math.round(line*4))>1e-8)return "unresolved";if(Number.isInteger(line)&&total===line)return "void";return x[1]==="over"?(total>line?"won":"lost"):(total<line?"won":"lost")}
 if(m.includes("both team")||m.includes("btts")||m==="gg"||m==="ng"){const yes=hs>0&&as>0,no=m==="ng"||/\b(no|not)\b/.test(m);return yes!==no?"won":"lost"}
 if(/\b(1x|x2|12)\b/.test(m)||m.includes("double chance")){if(/\b1x\b|home or draw/.test(m))return hs>=as?"won":"lost";if(/\bx2\b|draw or away/.test(m))return as>=hs?"won":"lost";if(/\b12\b|home or away/.test(m))return hs!==as?"won":"lost"}
 const hn=normalizeTeam(homeName),an=normalizeTeam(awayName),sn=normalizeTeam(m),homePick=!!hn&&sn.includes(hn),awayPick=!!an&&sn.includes(an);
 if((homePick||awayPick)&&(/\bwin(s)?\b|win or draw|double chance/.test(m))){
  const picked=homePick?hs:as,opponent=homePick?as:hs;
  if(/win or draw|double chance/.test(m))return picked>=opponent?"won":"lost";
  const handicap=m.match(/([+-]\s*\d+(?:[.,]\d+)?)\s*wins?/);
  if(handicap){const line=Number(handicap[1].replace(/\s/g,"").replace(",","."));return picked+line>opponent?"won":picked+line===opponent?"void":"lost"}
  return picked>opponent?"won":"lost";
 }
 if(m.startsWith("1x2: home"))return hs>as?"won":"lost";
 if(m.startsWith("1x2: draw"))return hs===as?"won":"lost";
 if(m.startsWith("1x2: away"))return as>hs?"won":"lost";
 if(m==="1"||m==="home"||m==="home win"||m.startsWith("1 ")||m.includes("home wins"))return hs>as?"won":"lost";
 if(m==="2"||m==="away"||m==="away win"||m.startsWith("2 ")||m.includes("away wins")||m.includes("visitor wins"))return as>hs?"won":"lost";
 if(m==="x"||m==="draw")return hs===as?"won":"lost";
 return "unresolved"
}
function normalizeFeedRow(row){
 const sourceStatus=String(row.status||"").toLowerCase(),pending=pendingStatus(row.status)&&!row.verified_score_source,matchDate=normalizeDate(row.display_date||row.match_date||row.coupon_date),pastPending=!!(pending&&matchDate&&matchDate<lagosToday()),hasScore=row.home_score!==null&&row.home_score!==""&&row.away_score!==null&&row.away_score!=="";
 let result=pending?(pastPending?"unresolved":"pending"):settlement(row.selection,row.home_score,row.away_score,row.home,row.away);
 if(sourceStatus.includes("e3190eb4-3e86-4e9f-aac4-1c5825076a24"))result="won";
 else if(sourceStatus.includes("4db424f1-8999-4ef7-b67c-1ab77e1477da"))result="lost";
 else if(["won","lost","void"].includes(sourceStatus))result=sourceStatus;
 const labels={won:"WON",lost:"LOST",void:"VOID",pending:"PENDING",unresolved:"AWAITING VERIFIED RESULT"};
 const scoreSuppressed=["conflicting_cross_category_scores","impossible_zero_zero_basketball"].includes(row.score_integrity);
 if(scoreSuppressed)result="unresolved";
 return {...row,display_date:row.display_date||row.match_date||row.coupon_date,result_status:result,result_label:labels[result]||"RESULT UNAVAILABLE",score:hasScore&&!pending&&!scoreSuppressed?String(row.home_score)+" - "+String(row.away_score):null,is_stale:!!row.is_stale}
}
function normalizeTeam(value){return String(value||"").replace(/&amp;/gi,"&").normalize("NFD").replace(/[\u0300-\u036f]/g,"").normalize("NFKC").trim().replace(/\s+/g," ").toLocaleLowerCase()}
function sortFeedRows(rows,currentDay=false){
 const ordered=[...rows];
 ordered.sort((a,b)=>{
  const dateA=normalizeDate(a.display_date||a.match_date||a.coupon_date)||"";
  const dateB=normalizeDate(b.display_date||b.match_date||b.coupon_date)||"";
  // Upcoming fixtures remain chronological; historical/results views put the
  // newest calendar date and kickoff first so the latest results are visible.
  const dateOrder=currentDay?dateA.localeCompare(dateB):dateB.localeCompare(dateA);
  if(dateOrder)return dateOrder;
  const timeOrder=String(a.match_time||"").localeCompare(String(b.match_time||""));
  return currentDay?timeOrder:-timeOrder;
 });
 return ordered;
}
function dedupeFeedRows(rows){
 const unique=new Map();
 for(const row of rows){
  const fixture=String(row.match_id||[normalizeTeam(row.home),normalizeTeam(row.away),normalizeDate(row.match_date||row.coupon_date)].join("|"));
  const key=[fixture,normalizeTeam(row.selection),String(row.odds||"").trim()].join("::");
  const previous=unique.get(key);
  const freshness=row.is_stale?0:1,previousFreshness=previous?(previous.is_stale?0:1):-1;
  const retrieved=Date.parse(row.retrieved_at||"")||0,previousRetrieved=previous?(Date.parse(previous.retrieved_at||"")||0):0;
  if(!previous||freshness>previousFreshness||(freshness===previousFreshness&&retrieved>previousRetrieved))unique.set(key,row);
 }
 return [...unique.values()];
}
function avg(values,def){return values.length?values.reduce((a,b)=>a+b,0)/values.length:def}
function estimateDixonColesRho(rows,leagueHome,leagueAway){
 if(rows.length<80)return 0;
 const low=rows.filter(m=>m.home_score<=1&&m.away_score<=1);if(low.length<15)return 0;
 const lh=Math.max(.2,leagueHome),la=Math.max(.2,leagueAway);let best=0,bestScore=-Infinity;
 for(let step=-30;step<=30;step++){
  const rho=step*.005;let score=-40*rho*rho;
  for(const m of low){const h=m.home_score,a=m.away_score,tau=h===0&&a===0?1-lh*la*rho:h===0&&a===1?1+lh*rho:h===1&&a===0?1+la*rho:h===1&&a===1?1-rho:1;if(tau<=0){score=-Infinity;break}score+=Math.log(tau)}
  if(score>bestScore){bestScore=score;best=rho}
 }
 return best;
}
function weighted(values,def,decay=.90){if(!values.length)return def;const last=values.length-1,weights=values.map((_,i)=>Math.pow(decay,last-i));return values.reduce((s,v,i)=>s+v*weights[i],0)/weights.reduce((a,b)=>a+b,0)}
function modelMatch(history,home,away,options={}){
 const valid=history.filter(r=>Number.isFinite(Number(r.home_score))&&Number.isFinite(Number(r.away_score))&&r.home&&r.away).map(r=>({...r,home_score:Number(r.home_score),away_score:Number(r.away_score)})).sort((a,b)=>String(a.date||"").localeCompare(String(b.date||"")));
 const leagueHome=Math.max(.2,avg(valid.map(m=>m.home_score),1.45)),leagueAway=Math.max(.2,avg(valid.map(m=>m.away_score),1.15));
 function teamRows(team,venue){
  const name=normalizeTeam(team);
  const all=valid.filter(m=>normalizeTeam(m.home)===name||normalizeTeam(m.away)===name).map(m=>{
   const isHome=normalizeTeam(m.home)===name;
   return {...m,is_home:isHome,goals_for:isHome?m.home_score:m.away_score,goals_against:isHome?m.away_score:m.home_score};
  });
  const atVenue=all.filter(m=>venue==="home"?m.is_home:!m.is_home);
  // Prefer the requested venue when it has enough observations. Otherwise use
  // all verified appearances for that team; never relax the six-match gate.
  const rows=(atVenue.length>=6?atVenue:all).slice(-12);
  return {rows,venue_count:atVenue.length,venue_specific:atVenue.length>=6};
 }
 function shrunk(rows,key,base){const sample=weighted(rows.map(m=>m[key]),base,.90),n=rows.length;return (sample*n+base*5)/(n+5)}
 const homeInfo=teamRows(home,"home"),awayInfo=teamRows(away,"away");
 const hr=homeInfo.rows,ar=awayInfo.rows,leagueMean=(leagueHome+leagueAway)/2;
 const homeAttackBase=homeInfo.venue_specific?leagueHome:leagueMean,homeDefenseBase=homeInfo.venue_specific?leagueAway:leagueMean;
 const awayAttackBase=awayInfo.venue_specific?leagueAway:leagueMean,awayDefenseBase=awayInfo.venue_specific?leagueHome:leagueMean;
 const homeAttack=shrunk(hr,"goals_for",homeAttackBase)/homeAttackBase,homeDefense=shrunk(hr,"goals_against",homeDefenseBase)/homeDefenseBase;
 const awayAttack=shrunk(ar,"goals_for",awayAttackBase)/awayAttackBase,awayDefense=shrunk(ar,"goals_against",awayDefenseBase)/awayDefenseBase;
 const eh=Math.max(.05,Math.min(5,leagueHome*homeAttack*awayDefense)),ea=Math.max(.05,Math.min(5,leagueAway*awayAttack*homeDefense));
 function poisson(lam){lam=Math.max(.01,Math.min(8,lam));let p=[Math.exp(-lam)];for(let k=1;k<=10;k++)p.push(p[k-1]*lam/k);p[10]+=Math.max(0,1-p.reduce((a,b)=>a+b,0));return p}
 const ph=poisson(eh),pa=poisson(ea),rho=options.dixonColes?estimateDixonColesRho(valid,leagueHome,leagueAway):0,grid=ph.map((h,i)=>pa.map((a,j)=>h*a));
 if(rho!==0){for(let h=0;h<=1;h++)for(let a=0;a<=1;a++){const tau=h===0&&a===0?1-eh*ea*rho:h===0&&a===1?1+eh*rho:h===1&&a===0?1+ea*rho:1-rho;grid[h][a]*=Math.max(.000001,tau)}const total=grid.flat().reduce((s,p)=>s+p,0);for(let h=0;h<=10;h++)for(let a=0;a<=10;a++)grid[h][a]/=total}
 let hw=0,draw=0,btts=0,over=0,best=[0,0,0];
 for(let h=0;h<=10;h++)for(let a=0;a<=10;a++){const p=grid[h][a];if(h>a)hw+=p;else if(h===a)draw+=p;if(h>0&&a>0)btts+=p;if(h+a>=3)over+=p;if(p>best[0])best=[p,h,a]}
 const aw=Math.max(0,1-hw-draw);
 const markets=[["1X2","Home",hw],["1X2","Draw",draw],["1X2","Away",aw],["Double Chance","1X",hw+draw],["Double Chance","X2",aw+draw],["Double Chance","12",hw+aw],["Goals","Over 2.5",over],["Goals","Under 2.5",1-over],["BTTS","Yes",btts],["BTTS","No",1-btts],["Correct Score",best[1]+"-"+best[2],best[0]]].map(m=>({market:m[0],selection:m[1],probability:Math.max(0,Math.min(1,m[2])),fair_odds:m[2]>0?Math.round(1/m[2]*1000)/1000:null,confidence_percent:Math.round(m[2]*10000)/100})).sort((a,b)=>b.probability-a.probability);
 const samples=Math.min(hr.length,ar.length),quality=samples<3?"insufficient":samples<6?"limited":"usable";
 return {expected_home_goals:Math.round(eh*10000)/10000,expected_away_goals:Math.round(ea*10000)/10000,home_sample:hr.length,away_sample:ar.length,home_venue_sample:homeInfo.venue_count,away_venue_sample:awayInfo.venue_count,home_used_all_venues:!homeInfo.venue_specific,away_used_all_venues:!awayInfo.venue_specific,sample_quality:quality,markets,top_probability_market:markets[0],rho,model_inputs:{schema:"xkp-football-poisson-inputs-v1",league_home_mean:leagueHome,league_away_mean:leagueAway,league_sample_count:valid.length,home_recent_matches:hr.map(m=>({id:m.id??null,date:m.date,home:m.home,away:m.away,home_score:m.home_score,away_score:m.away_score,is_home:m.is_home,goals_for:m.goals_for,goals_against:m.goals_against})),away_recent_matches:ar.map(m=>({id:m.id??null,date:m.date,home:m.home,away:m.away,home_score:m.home_score,away_score:m.away_score,is_home:m.is_home,goals_for:m.goals_for,goals_against:m.goals_against})),parameters:{weight_decay:0.90,prior_strength:5,venue_sample_minimum:6,team_history_limit:12,dixon_coles:options.dixonColes===true},derived:{home_attack_base:homeAttackBase,home_defense_base:homeDefenseBase,away_attack_base:awayAttackBase,away_defense_base:awayDefenseBase,home_attack:homeAttack,home_defense:homeDefense,away_attack:awayAttack,away_defense:awayDefense}},model:options.dixonColes?(rho!==0?"Dixon–Coles-adjusted venue-aware weighted Poisson":"Dixon–Coles candidate; estimated low-score correction rho is zero for this competition sample"):"venue-aware weighted Poisson with league shrinkage and all-venue fallback",warning:"Model estimates are not guarantees; validate through time-ordered backtesting before staking."}
}
async function fetchSportsData(payload){
 const response=await fetch(SUPABASE_URL+"/functions/v1/engine-sports-data",{method:"POST",headers:{apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+SUPABASE_PUBLIC_KEY,"Content-Type":"application/json"},body:JSON.stringify(payload)});
 const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Independent sports data failed ("+response.status+")");return data;
}
function normalCdf(x){
 const z=Math.abs(x),t=1/(1+0.2316419*z),d=0.3989422804014327*Math.exp(-z*z/2),p=1-d*t*(0.319381530+t*(-0.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
 return x>=0?p:1-p;
}
function basketballTeamForm(matches,teamId,before){
 const rows=matches.filter(m=>m.date<before&&(String(m.home_id)===String(teamId)||String(m.away_id)===String(teamId))).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,12);
 const scored=[],allowed=[],margins=[];
 for(const m of rows){const home=String(m.home_id)===String(teamId),forPts=Number(home?m.home_score:m.away_score),against=Number(home?m.away_score:m.home_score);if(!Number.isFinite(forPts)||!Number.isFinite(against))continue;scored.push(forPts);allowed.push(against);margins.push(forPts-against)}
 if(rows.length<6||scored.length<6)return null;
 const mean=a=>a.reduce((s,x)=>s+x,0)/a.length,sd=a=>{const m=mean(a);return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/Math.max(1,a.length-1))};
 return {played:scored.length,pointsFor:mean(scored),pointsAgainst:mean(allowed),margin:mean(margins),marginSd:sd(margins),recent_matches:rows.map(m=>({id:m.id??null,date:m.date,home:m.home,away:m.away,home_score:m.home_score,away_score:m.away_score,is_home:String(m.home_id)===String(teamId)}))};
}
async function buildBasketballPredictions(dateOverride=lagosToday()){
 const today=dateOverride,fixtureData=await fetchSportsData({action:"fixtures",sport:"basketball",date:today}),fixtures=fixtureData.fixtures||[];
 const groups=new Map();for(const f of fixtures){if(!groups.has(f.league))groups.set(f.league,new Map());const g=groups.get(f.league);g.set(f.home_id,{id:f.home_id,name:f.home});g.set(f.away_id,{id:f.away_id,name:f.away})}
 const histories=await Promise.all([...groups.entries()].map(async([league,teams])=>{try{return await fetchSportsData({action:"history",sport:"basketball",league,teams:[...teams.values()]})}catch(e){return {league,matches:[],error:e.message}}}));
 const byLeague=new Map(histories.map(x=>[x.league,x])),predictions=[],reasons=[];
 for(const f of fixtures){
  const h=byLeague.get(f.league),matches=(h?.matches||[]).filter(m=>m.completed&&m.date<f.date);
  const home=basketballTeamForm(matches,f.home_id,f.date),away=basketballTeamForm(matches,f.away_id,f.date);if(!home||!away)continue;
  const expectedHome=(home.pointsFor+away.pointsAgainst)/2+1.8,expectedAway=(away.pointsFor+home.pointsAgainst)/2;
  const sigma=Math.max(10,Math.min(18,Math.sqrt((home.marginSd**2+away.marginSd**2)/2)*0.72)),pHome=normalCdf((expectedHome-expectedAway)/sigma),pAway=1-pHome;
  const side=pHome>=pAway?"home":"away",probability=Math.max(pHome,pAway);if(probability<0.60)continue;
  const selection=side==="home"?"Home":"Away",pickName=side==="home"?f.home:f.away;
  predictions.push({...f,category:"Our Engine",api_category:"ESPN",match_id:f.id,display_date:f.date,match_date:f.date,selection:"Moneyline: "+pickName,odds:String((1/probability).toFixed(3)),status:"MODEL_ESTIMATE",result_status:"pending",result_label:"MODEL · "+(probability*100).toFixed(1)+"%",score:null,is_stale:false,coupon_name:null,model_market:"Moneyline",model_selection:selection,probability,confidence_percent:Math.round(probability*10000)/100,fair_odds:Math.round(1/probability*1000)/1000,home_sample:home.played,away_sample:away.played,home_venue_sample:home.played,away_venue_sample:away.played,expected_home_goals:Math.round(expectedHome*100)/100,expected_away_goals:Math.round(expectedAway*100)/100,model:"ESPN recent-form points-for/against model with home-court adjustment and margin-variance scaling",history_source:"ESPN",sport:"basketball",model_inputs:{schema:"xkp-basketball-form-v1",home_form:{played:home.played,points_for:home.pointsFor,points_against:home.pointsAgainst,margin:home.margin,margin_sd:home.marginSd,recent_matches:home.recent_matches},away_form:{played:away.played,points_for:away.pointsFor,points_against:away.pointsAgainst,margin:away.margin,margin_sd:away.marginSd,recent_matches:away.recent_matches},parameters:{home_court_adjustment:1.8,sigma_floor:10,sigma_ceiling:18,margin_sd_scale:0.72,min_team_games:6,history_limit:12}},warning:"Experimental, surface-free team form model; no bookmaker line or injury adjustment. Shadow mode only."});
 }
 return {predictions,notice:"Independent ESPN basketball engine · "+fixtures.length+" upcoming NBA/WNBA fixtures over the next 7 days scanned · "+histories.reduce((n,h)=>n+(h.matches||[]).length,0)+" completed team-schedule results loaded · "+predictions.length+" match-winner selections passed six-game team samples and 60% model probability. "+(histories.filter(h=>h.error).length?histories.filter(h=>h.error).length+" league-history requests failed. ":"")+"Moneyline only; no spread or total markets inferred without verified lines. Shadow mode only.",updated_at:new Date().toISOString()};
}
function tennisPlayerForm(player,fixtureDate){
 if(!player)return null;const recent=(player.results||[]).filter(r=>r.date<fixtureDate).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,12);
 if(recent.length<6)return null;
 const weights=recent.map((r,i)=>Math.exp(-i/5)),total=weights.reduce((a,b)=>a+b,0),wins=recent.reduce((s,r,i)=>s+(r.won?weights[i]:0),0);
 const rate=(wins+4)/(total+8);return {played:recent.length,rate,recent_results:recent.map(r=>({date:r.date,won:r.won===true}))};
}
function logit(p){const x=Math.max(.02,Math.min(.98,p));return Math.log(x/(1-x))}
async function buildTennisPredictions(dateOverride=lagosToday()){
 const today=dateOverride,fixtureData=await fetchSportsData({action:"fixtures",sport:"tennis",date:today}),fixtures=fixtureData.fixtures||[];
 const tours=[...new Set(fixtures.map(f=>f.league))],histories=await Promise.all(tours.map(async league=>{try{return await fetchSportsData({action:"history",sport:"tennis",league,before:plusCalendarDays(today,15),player_ids:fixtures.filter(f=>f.league===league).flatMap(f=>[f.home_id,f.away_id])})}catch(e){return {league,players:[],error:e.message}}}));
 const byTour=new Map(histories.map(h=>[h.league,new Map((h.players||[]).map(p=>[String(p.id),p]))])),predictions=[];
 for(const f of fixtures){
  const players=byTour.get(f.league),a=tennisPlayerForm(players?.get(String(f.home_id)),f.date),b=tennisPlayerForm(players?.get(String(f.away_id)),f.date);if(!a||!b)continue;
  const probability=1/(1+Math.exp(-0.72*(logit(a.rate)-logit(b.rate)))),side=probability>=0.5?"home":"away",p=Math.max(probability,1-probability);if(p<0.60)continue;
  const selected=side==="home"?f.home:f.away;
  predictions.push({...f,category:"Our Engine",api_category:"ESPN",match_id:f.id,display_date:f.date,match_date:f.date,selection:"Match Winner: "+selected,odds:String((1/p).toFixed(3)),status:"MODEL_ESTIMATE",result_status:"pending",result_label:"MODEL · "+(p*100).toFixed(1)+"%",score:null,is_stale:false,coupon_name:null,model_market:"Match Winner",model_selection:side==="home"?"Home":"Away",probability:p,confidence_percent:Math.round(p*10000)/100,fair_odds:Math.round(1/p*1000)/1000,home_sample:a.played,away_sample:b.played,home_venue_sample:a.played,away_venue_sample:b.played,expected_home_goals:null,expected_away_goals:null,model:"ESPN 180-day recency-weighted player win rate with Bayesian prior and logistic matchup transform",history_source:"ESPN",sport:"tennis",model_inputs:{schema:"xkp-tennis-win-rate-v1",home_player_form:{played:a.played,rate:a.rate,recent_results:a.recent_results},away_player_form:{played:b.played,rate:b.rate,recent_results:b.recent_results},parameters:{recency_decay:5,prior_wins:4,prior_total:8,logistic_scale:0.72,min_player_matches:6,max_recent:12}},warning:"Surface-neutral experimental form model; no ranking, injury, fatigue or surface adjustment. Shadow mode only."});
 }
 return {predictions,notice:"Independent ESPN tennis engine · "+fixtures.length+" scheduled ATP/WTA matches scanned over 14 days · "+histories.reduce((n,h)=>n+(h.completed_matches||0),0)+" completed singles results scanned in a 180-day window · "+histories.reduce((n,h)=>n+(h.player_count||0),0)+" player histories loaded · "+predictions.length+" match-winner picks passed six-match player samples and 60% model probability. "+(histories.filter(h=>h.error).length?histories.filter(h=>h.error).length+" tour-history requests failed. ":"")+"Only confirmed player-v-player fixtures are eligible; TBD draws are excluded. Shadow mode only.",updated_at:new Date().toISOString()};
}
function plusCalendarDays(date,n){const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function buildAccumulator(entries,options={}){
 const targetOdds=Number(options.targetOdds??10),minLegs=Number(options.minLegs??2),maxLegs=Number(options.maxLegs??10),minProbability=Number(options.minProbability??0),uniqueLeague=options.uniqueLeague!==false;
 const sorted=[...entries].filter(entry=>entry&&entry.item&&entry.pick&&Number(entry.pick.probability)>=minProbability&&Number(entry.pick.fair_odds)>1).sort((a,b)=>Number(b.pick.probability)-Number(a.pick.probability));
 const chosen=[],seenLeagues=new Set(),seenMatches=new Set();let totalOdds=1,combinedProbability=1;
 for(const entry of sorted){
  if(chosen.length>=maxLegs)break;
  const league=String(entry.item.fixture?.league||entry.item.league||"").trim().toLowerCase();
  const matchId=String(entry.item.fixture?.id||entry.item.match_id||entry.item.fixture?.match_id||"");
  if(uniqueLeague&&league&&seenLeagues.has(league))continue;
  if(matchId&&seenMatches.has(matchId))continue;
  chosen.push(entry);if(league)seenLeagues.add(league);if(matchId)seenMatches.add(matchId);
  totalOdds*=Number(entry.pick.fair_odds);combinedProbability*=Number(entry.pick.probability);
  if(chosen.length>=minLegs&&totalOdds>=targetOdds)break;
 }
 if(chosen.length<minLegs||totalOdds<targetOdds)return {chosen:[],totalOdds,combinedProbability,reason:"Only "+chosen.length+" diversified quality-qualified legs available; the internal combined-price threshold was not met."};
 return {chosen,totalOdds:Math.round(totalOdds*1000)/1000,combinedProbability,reason:""};
}
async function loadPredictions(autoRefresh=false){
  if(activeLoadController)activeLoadController.abort();
  const loadController=new AbortController();activeLoadController=loadController;const loadSignal=loadController.signal;
  const version=++state.loadVersion,displayCategory=state.category,day=state.day,source=state.source,today=lagosToday();
 backupSnapshotActive=false;backupSnapshotGeneration++;backupSnapshotPromise=null;backupSnapshotMeta=null;
 const category=source==="engine"&&state.modelProfile!=="standard"?({ "elite-low-risk":"Low Risk Tips","balanced-value":"Balanced Value","higher-odds":"Higher Odds"}[state.modelProfile]||displayCategory):displayCategory;
 const selectedCategory=categoryConfig(displayCategory);if(!selectedCategory)throw new Error("Unknown prediction category: "+displayCategory);const feedCategory=selectedCategory.feedCategory;
 state.loading=true;state.rows=[];state.notice="Loading "+(source==="engine"?"independent engine":"Elite "+category)+" predictions…";
 $("feedStatus").textContent="Loading";$("feedStatus").className="status-ready";render();
 try{
  let data;
  if(source==="elite"){
   let dailyRows=[],allFeedRows=[],categoryRows=[];
   if(day){
    [dailyRows,allFeedRows]=await Promise.all([
     fetchRows({api_category:"eq."+feedCategory,api_day:"eq.true"},loadSignal),
     fetchRows({api_category:"eq."+feedCategory,api_day:"eq.false"},loadSignal)
    ]);
   }else{
    // Keep the full feed for cross-category verified-score matching, but load
    // the selected category independently so history pagination cannot be
    // crowded out by other categories or unstable same-date ordering.
    [allFeedRows,categoryRows]=await Promise.all([
     fetchRows({},loadSignal),
     fetchRows({api_category:"eq."+feedCategory},loadSignal)
    ]);
   }
   const today=lagosToday();
   // The daily endpoint can lag behind the all-feed endpoint. Check both
   // scopes, but only admit exact Lagos-today, future, pending fixtures from
   // the same category. Never substitute another category or Our Engine picks.
   const dailyScoped=dailyRows.filter(row=>String(row.api_category||"").trim()===feedCategory&&row.api_day===true);
   const fallbackScoped=day?allFeedRows.filter(row=>String(row.api_category||"").trim()===feedCategory&&row.api_day===false):[];
   const scoped=day?[...dailyScoped,...fallbackScoped]:categoryRows.filter(row=>String(row.api_category||"").trim()===feedCategory);
   const selected=scoped.filter(row=>{
    if(day&&row.is_stale)return false;
    const matchDate=fixtureFeedDate(row,today);
    return day?(matchDate===today&&isFutureFixture(row,today,matchDate)&&pendingStatus(row.status)&&!liveStatus(row.status)):(state.resultsOnly?matchDate===previousCalendarDate(today):(matchDate!==""&&matchDate<today));
   }).map(row=>({...row,display_date:fixtureFeedDate(row,today)}));
   const sortedSelected=sortFeedRows(selected,day);
   const uniqueRows=dedupeFeedRows(sortedSelected);const resultRows=day?uniqueRows:await enrichHistoricalResults(uniqueRows,allFeedRows);let predictions=resultRows.map(row=>normalizeFeedRow({...row,display_date:row.display_date||fixtureFeedDate(row,today)}));try{const probabilityRows=await fetchEliteProbabilityScores(feedCategory),scoreMap=new Map(probabilityRows.map(row=>[probabilityMatchKey(row),row]));predictions=predictions.map(row=>{const score=scoreMap.get(probabilityMatchKey(row));return score?{...row,probability:Number(score.probability),confidence_percent:Number(score.confidence_percent),model_fair_odds:Number(score.fair_odds),probability_model:score.model,probability_timestamp:score.prediction_timestamp,timestamp_quality:score.timestamp_quality}:row;});}catch(probabilityError){state.notice=feedCategory+" probability lookup: "+probabilityError.message;}if(state.resultsOnly)predictions=predictions.filter(row=>["won","lost","void"].includes(row.result_status)&&normalizeDate(row.display_date||row.match_date||row.coupon_date)===previousCalendarDate(today));
   const latestSync=scoped.reduce((m,r)=>String(r.last_seen_at||r.retrieved_at||"")>m?String(r.last_seen_at||r.retrieved_at||""):m,"")||"timestamp unavailable";
   const latestAvailableDate=scoped.map(r=>normalizeDate(r.match_date||r.coupon_date)).filter(Boolean).sort().pop()||"not available";
   const fallbackCount=predictions.filter(row=>row.api_day===false).length;
   const notice=!predictions.length&&day
    ?category+" has no verified upcoming selections for "+today+" in the Elite source. Daily-feed rows: "+dailyScoped.length+"; all-feed fallback rows: "+fallbackScoped.length+". Latest date found in the category cache: "+latestAvailableDate+". Latest sync: "+latestSync+". Past/live rows are excluded; no Our Engine or other-category tips are substituted."
    :(day&&fallbackCount?fallbackCount+" current-day selections recovered from the same-category all-feed fallback because the Elite daily endpoint was behind.":"");
   data={predictions,count:predictions.length,updated_at:latestSync,notice}
  }else if(!day){
   const archived=await fetchEngineArchive("list",category,[],lagosToday());
   const stored=archived.predictions||[];
   const resolved=await enrichHistoricalResults(stored,stored);
   let predictions=resolved.map(normalizeFeedRow);if(state.resultsOnly)predictions=predictions.filter(row=>["won","lost","void"].includes(row.result_status)&&normalizeDate(row.display_date||row.match_date||row.coupon_date)===previousCalendarDate(lagosToday()));
   const qm=archived.quality_metrics||{},marketSummary=(qm.markets||[]).map(m=>m.market+": n="+m.sample_size+" · hit "+(m.hit_rate===null||m.hit_rate===undefined?"—":(m.hit_rate*100).toFixed(1)+"%")+" · mean p "+(m.mean_predicted_probability===null||m.mean_predicted_probability===undefined?"—":(m.mean_predicted_probability*100).toFixed(1)+"%")+" · Brier "+(m.brier_score===null||m.brier_score===undefined?"—":m.brier_score.toFixed(3))+" · bias "+(m.calibration_bias===null||m.calibration_bias===undefined?"—":(m.calibration_bias*100).toFixed(1)+"pp")+" · prices entry/close "+(m.entry_price_coverage_pct===null||m.entry_price_coverage_pct===undefined?"—":(m.entry_price_coverage_pct*100).toFixed(0)+"%")+"/"+(m.closing_price_coverage_pct===null||m.closing_price_coverage_pct===undefined?"—":(m.closing_price_coverage_pct*100).toFixed(0)+"%")+" · "+m.evidence_status).join(" || ");const wf=qm.walkforward_validation||{},wfSummary=(wf.markets||[]).map(m=>m.market+": walk-forward n="+m.sample_size+" · hit "+(m.hit_rate===null||m.hit_rate===undefined?"—":(m.hit_rate*100).toFixed(1)+"%")+" · mean p "+(m.mean_predicted_probability===null||m.mean_predicted_probability===undefined?"—":(m.mean_predicted_probability*100).toFixed(1)+"%")+" · ECE "+(m.expected_calibration_error===null||m.expected_calibration_error===undefined?"—":(m.expected_calibration_error*100).toFixed(1)+"%")+" · Brier "+(m.brier_score===null||m.brier_score===undefined?"—":m.brier_score.toFixed(3))+" · skill "+(m.brier_skill_vs_base_rate===null||m.brier_skill_vs_base_rate===undefined?"—":(m.brier_skill_vs_base_rate*100).toFixed(1)+"%")+" · "+m.calendar_span_days+"d / "+m.distinct_leagues+" leagues · "+m.evidence_status).join(" || ");const wfMethod=String(wf.run?.methodology?.forecast_horizon_tested||"Chronological target-date walk-forward; horizon details unavailable");data={predictions,count:predictions.length,updated_at:predictions.reduce((latest,row)=>String(row.created_at||"")>latest?String(row.created_at||""):latest,"")||null,notice:"Archived Our Engine predictions · "+predictions.length+" historical selections · "+predictions.filter(row=>row.result_status==="won").length+" wins · "+predictions.filter(row=>row.result_status==="lost").length+" losses · "+(archived.settlement?.settled||0)+" selections settled during this refresh · "+(archived.settlement?.lookupErrors||0)+" result-lookup errors · "+(archived.settlement?.unmatched||0)+" completed fixtures not matched to an archive selection. CATEGORY QUALITY: "+(marketSummary||"No settled samples yet.")+" WALK-FORWARD: "+(wf.run?.run_label||"No stored chronological run")+" · Design: "+wfMethod+" · "+(wfSummary||"No market-specific walk-forward metrics stored.")+" This is shadow research, not proof of profitability. ROI and CLV only calculate from actual timestamped bookmaker snapshots. Unresolved rows remain marked AWAITING VERIFIED RESULT until ESPN confirms a final score."}
  }else if(category==="Basketball Tips"){
   data=await buildBasketballPredictions();
  }else if(category==="Tennis Tips"){
   data=await buildTennisPredictions();
  }else{
   const fixturesData=await fetchEngineFixtures(lagosToday());
   const candidates=(fixturesData.fixtures||[]).filter(r=>r.state==="pre"&&!r.completed&&r.home&&r.away);
   const groups=new Map();
   for(const r of candidates){const league=String(r.league||"").trim();if(!groups.has(league))groups.set(league,new Set());groups.get(league).add(String(r.home));groups.get(league).add(String(r.away));}
   const lookups=await Promise.all(buildHistoryLookupBatches(groups).map(async({league,teams})=>{
    try{return await fetchEngineHistory(league,teams)}
    catch(error){return {league,matches:[],error:error.message,matched_teams:[]}}
   }));
   const history=[],seenHistory=new Set();let lookupErrors=0,matchedTeamCount=0;
   for(const result of lookups){
    if(result.error){lookupErrors++;continue}
    matchedTeamCount+=(result.matched_teams||[]).filter(t=>t.matched).length;
    for(const match of result.matches||[]){if(seenHistory.has(String(match.id)))continue;seenHistory.add(String(match.id));history.push({...match,date:normalizeDate(match.date)});}
   }
   const evaluated=[];let sampleQualified=0,confidenceQualified=0;
   for(const r of candidates){
    const date=normalizeDate(r.local_date||r.date);if(!date)continue;
    const league=String(r.league||"").trim().toLowerCase(),forecastCutoff=normalizeDate(today)||date,eligible=history.filter(h=>normalizeDate(h.date)<forecastCutoff&&String(h.league||"").trim().toLowerCase()===league);
    let model;try{model=modelMatch(eligible,String(r.home),String(r.away),{dixonColes:state.modelProfile==="balanced-value"||state.modelProfile==="higher-odds"})}catch(e){continue}
    if(model.sample_quality!=="usable")continue;sampleQualified++;
    const qualified=model.markets.filter(m=>m.confidence_percent>=60&&m.fair_odds!==null);
    if(qualified.length)confidenceQualified++;
    evaluated.push({fixture:r,date,model,qualified});
   }
   const predictions=[];
   function asPrediction(item,pick){
    const r=item.fixture,m=item.model,date=item.date;
    const fairOdds=Number.isFinite(Number(pick.fair_odds))&&Number(pick.fair_odds)>1?Number(pick.fair_odds):(Number(pick.probability)>0?1/Number(pick.probability):null);
    return {...r,category:"Our Engine",archive_category:category,api_category:"ESPN",match_id:r.id,display_date:date,match_date:date,
      selection:pick.market+": "+pick.selection,odds:fairOdds===null?"—":fairOdds.toFixed(3),odds_type:"model_fair",status:"MODEL_ESTIMATE",
      result_status:"pending",result_label:"MODEL · "+pick.confidence_percent.toFixed(1)+"%",score:null,
      is_stale:false,coupon_name:null,model_market:pick.market,model_selection:pick.selection,
      probability:pick.probability,confidence_percent:pick.confidence_percent,fair_odds:fairOdds,
      sample_quality:m.sample_quality,home_sample:m.home_sample,away_sample:m.away_sample,
      home_venue_sample:m.home_venue_sample,away_venue_sample:m.away_venue_sample,
      home_used_all_venues:m.home_used_all_venues,away_used_all_venues:m.away_used_all_venues,rho:m.rho,model_inputs:m.model_inputs,
      expected_home_goals:m.expected_home_goals,expected_away_goals:m.expected_away_goals,
      model:m.model,history_source:"ESPN",warning:m.warning};
   }
   let categoryReason="";
   if(category==="Balanced Value"){
    for(const item of evaluated){const picks=item.qualified.filter(p=>["1X2","Goals","BTTS"].includes(p.market)&&p.probability>=0.60&&p.fair_odds>=1.40&&p.fair_odds<=1.6667).sort((a,b)=>b.fair_odds-a.fair_odds);if(picks[0]){const row=asPrediction(item,picks[0]);row.price_requirement="Actual entry quote ≥1.40 and above the internal model threshold";row.result_label="SHADOW · "+picks[0].confidence_percent.toFixed(1)+"%";row.warning="Balanced Value candidate. Requires a timestamped actual bookmaker entry quote above the internal model threshold; not a published value bet.";predictions.push(row)}}
    if(!predictions.length)categoryReason="No non-Double-Chance 1X2, Goals or BTTS market currently meets the six-match, 60% probability and internal price-selection gates. Actual bookmaker value remains unproven until a quote is captured.";
   }else if(category==="Higher Odds"){
    for(const item of evaluated){const picks=item.qualified.filter(p=>["1X2","Goals","BTTS"].includes(p.market)&&p.probability>=0.60).sort((a,b)=>b.probability-a.probability);if(picks[0]){const row=asPrediction(item,picks[0]);row.price_requirement="Actual entry quote ≥1.70 and above the internal model threshold";row.result_label="SHADOW · "+picks[0].confidence_percent.toFixed(1)+"% · PRICE REQUIRED";row.warning="Higher Odds candidate only. It qualifies only if a real pre-match bookmaker quote is at least 1.70 and above the internal model threshold. No quote is inferred or fabricated.";predictions.push(row)}}
    if(!predictions.length)categoryReason="No non-Double-Chance market currently meets the six-match and 60% probability gate. The profile remains shadow-only and requires an actual bookmaker entry quote of at least 1.70, above the internal model threshold.";
   }else if(category==="Daily 10+ Odds"){
    const entries=evaluated.map(item=>{const picks=item.qualified.filter(p=>["1X2","Goals","BTTS"].includes(p.market)&&p.probability>=0.70&&p.fair_odds>=1.30&&p.fair_odds<=1.54).sort((a,b)=>b.probability-a.probability);return picks.length?{item,pick:picks[0]}:null}).filter(Boolean);
    const accumulator=buildAccumulator(entries,{targetOdds:10,minLegs:7,maxLegs:10,minProbability:0.70,uniqueLeague:true});
    if(accumulator.chosen.length){
     for(const entry of accumulator.chosen){const row=asPrediction(entry.item,entry.pick);row.coupon_name="DAILY 10+ · QUALITY-GATED 7–10 LEG ACCUMULATOR";row.coupon_total_odds=accumulator.totalOdds;row.coupon_probability=accumulator.combinedProbability;row.coupon_legs=accumulator.chosen.length;row.warning="Each leg passed a 70% model-probability floor and league diversification. Combined probability is a naive product assuming independent legs; it is not calibrated. The displayed combined probability is a model estimate, not a bookmaker quote. Shadow mode only.";predictions.push(row)}
     categoryReason="Quality-gated accumulator: "+accumulator.chosen.length+" distinct-league legs, each at least 70% model probability and the internal price-selection filter. The internal combined-price threshold was met. Naive independent-leg probability "+(accumulator.combinedProbability*100).toFixed(2)+"%; not independently calibrated. Actual bookmaker odds are not available.";
    }else categoryReason="Daily 10+ withheld rather than padded with weak legs. "+accumulator.reason+" Required: 7–10 distinct-league legs, each at least 70% model probability, the internal price-selection filter and a combined internal price threshold. Historical validation has not met the required evidence gates, so this stricter rule remains shadow-only pending a new chronological test.";
}else if(category==="Low Risk Tips"){
    for(const item of evaluated){const pick=item.qualified.filter(p=>p.market==="Double Chance").sort((a,b)=>b.confidence_percent-a.confidence_percent)[0];if(pick)predictions.push(asPrediction(item,pick))}
    if(!predictions.length)categoryReason="No Double Chance selections currently meet the six-match and 60% gates.";
   }else if(category==="Football"){
    for(const item of evaluated){const pick=item.qualified.filter(p=>["1X2","Goals"].includes(p.market)).sort((a,b)=>b.confidence_percent-a.confidence_percent)[0];if(pick)predictions.push(asPrediction(item,pick))}
    if(!predictions.length)categoryReason="No 1X2 or goals-market selections currently meet the six-match and 60% gates.";
   }else if(category==="Football VIP"){
    for(const item of evaluated){const picks=item.qualified.filter(p=>p.market==="BTTS"&&p.probability>=0.75&&p.fair_odds>=1.25&&p.fair_odds<=1.40&&item.model.home_sample>=8&&item.model.away_sample>=8).sort((a,b)=>b.probability-a.probability);if(picks[0]){const row=asPrediction(item,picks[0]);row.vip_qualification="BTTS only · ≥75% model probability · 8+ recent matches per team";row.warning="VIP is a stricter research shortlist, not a certified edge. Historical BTTS validation remains overconfident and has negative Brier skill; this rule is shadow-only.";predictions.push(row)}}
    categoryReason=predictions.length?"VIP standard: BTTS only; at least 75% model probability; 8+ recent matches per team; the internal price-selection filter. This is a stricter research shortlist, not a proven edge.":"No BTTS selection currently meets the VIP standard: at least 75% model probability, 8+ recent matches per team, and the internal price-selection filter. No weaker selection is promoted to VIP. Historical BTTS validation is still WITHHOLD.";
}else if(category==="Big Risk Big Money"){
    const entries=evaluated.map(item=>{const picks=item.qualified.filter(p=>["1X2","Goals","BTTS"].includes(p.market)&&p.probability>=0.75&&p.fair_odds>=1.25&&p.fair_odds<=1.40).sort((a,b)=>b.probability-a.probability);return picks.length?{item,pick:picks[0]}:null}).filter(Boolean);
    const accumulator=buildAccumulator(entries,{targetOdds:2,minLegs:3,maxLegs:4,minProbability:0.75,uniqueLeague:true});
    if(accumulator.chosen.length){
     for(const entry of accumulator.chosen){const row=asPrediction(entry.item,entry.pick);row.coupon_name="BIG RISK · QUALITY-GATED 2.00+ COMBO";row.coupon_total_odds=accumulator.totalOdds;row.coupon_probability=accumulator.combinedProbability;row.coupon_legs=accumulator.chosen.length;row.warning="Three to four distinct-league legs; each passed a 75% model-probability floor. Combined probability is a naive independent-leg product and is not calibrated. Internal price filters are not displayed as bookmaker odds. Shadow mode only.";predictions.push(row)}
     categoryReason="Rebuilt Big Risk combo: "+accumulator.chosen.length+" distinct-league legs selected by highest probability (not highest odds), each at least 75% model probability and the internal price-selection filter. The internal combined-price threshold was met; naive combined probability "+(accumulator.combinedProbability*100).toFixed(2)+"%. This is an uncalibrated independence estimate; shadow-only.";
    }else categoryReason="No Big Risk combo published. "+accumulator.reason+" Required: 3–4 distinct-league legs, each at least 75% model probability and the internal price-selection filter and a qualifying combined-price threshold. No lower-quality legs are added to force a coupon.";
}else if(category==="Basketball Tips"||category==="Tennis Tips"){
    categoryReason="No picks by design: the independent engine has a verified soccer data pipeline only. Basketball and tennis require separate sport-specific history and settlement pipelines; football predictions are never copied into this section.";
   }else{
    for(const item of evaluated){const pick=item.qualified.sort((a,b)=>b.confidence_percent-a.confidence_percent)[0];if(pick)predictions.push(asPrediction(item,pick))}
    if(!predictions.length)categoryReason="No fixture passed the six-match and 60% confidence gates.";
   }
   const coverageErrors=(fixturesData.coverage||[]).filter(x=>(x.errors||[]).length).length;
   const notice="Independent ESPN engine · "+category+" · "+candidates.length+" scheduled fixtures scanned · "+history.length+" unique completed results loaded · "+sampleQualified+" passed the six-per-team sample gate · "+confidenceQualified+" fixtures had at least one market above 60% · "+predictions.length+" category-specific selections. "+(lookupErrors?lookupErrors+" team-history lookups failed. ":"")+(coverageErrors?coverageErrors+" competition feeds unavailable. ":"")+(categoryReason?categoryReason:"Category-specific rules applied; no picks are copied from another category.")+" Shadow mode only.";
   data={predictions,count:predictions.length,updated_at:fixturesData.generated_at||null,notice}

  }
  if(source==="engine"&&day&&(data.predictions||[]).length){
   try{const saved=await fetchEngineArchive("save",category,data.predictions,today,"20261209-72");const versions=saved.prediction_versions||[];for(const prediction of data.predictions){const archiveId=category+"::"+String(prediction.match_id||""),v=versions.find(item=>item.archive_prediction_id===archiveId);if(v){prediction.prediction_version_id=v.id;prediction.prediction_timestamp=v.prediction_timestamp}}const snapshotStatus=saved.feature_snapshots_persisted?"Structured model-input snapshot saved.":(saved.feature_snapshot_notice||"Structured feature snapshot pending database migration.");data.notice+=" "+saved.saved+" selections saved as immutable forecast versions for result and price tracking. "+snapshotStatus}
   catch(error){data.notice+=" Archive save warning: "+error.message}
  }
  if(source==="elite"&&backupSnapshotActive){data.updated_at=backupSnapshotMeta?.generated_at||data.updated_at;data.notice=(data.notice?data.notice+" ":"")+"BACKUP MODE · Loaded from GitHub Pages snapshot independent of Supabase. Snapshot generated "+(backupSnapshotMeta?.generated_at||"at an unknown time")+"; it may be delayed. No new results are invented.";}
  if(source==="engine"&&day)data.notice+=" Our Engine displays model probability only; internal price estimates are not displayed as bookmaker quotes. ROI and CLV remain unavailable until timestamped actual bookmaker entry and closing prices are captured.";
  if(version!==state.loadVersion||displayCategory!==state.category||day!==state.day||source!==state.source||loadSignal.aborted)return;
   if(activeLoadController===loadController)activeLoadController=null;
   state.rows=data.predictions||[];state.notice=data.notice||"";state.loading=false;$("updatedAt").textContent=data.updated_at?new Date(data.updated_at).toLocaleString():"Not yet synced";
  $("feedStatus").textContent=backupSnapshotActive?"Backup mode":state.rows.length?(state.source==="engine"?"Model ready":"Data loaded"):(state.source==="engine"?"No qualifying picks":(day&&(String(data.notice||"").includes("cached entries")||String(data.notice||"").includes("no verified upcoming selections"))?"No upcoming picks":"No data"));$("feedHint").hidden=true;render();
  if(!state.rows.length&&autoRefresh&&state.day&&state.source==="elite"&&!backupSnapshotActive){await refreshFeed(false)}
 }catch(error){
  if(version!==state.loadVersion||displayCategory!==state.category||day!==state.day||source!==state.source||loadSignal.aborted)return;
   if(activeLoadController===loadController)activeLoadController=null;
   state.loading=false;state.rows=[];state.notice=error.message;$("feedStatus").textContent="Offline";$("feedHint").textContent=error.message;$("predictionList").innerHTML='<div class="empty-state"><h3>Could not load predictions</h3><p>'+escapeHtml(error.message)+'</p></div>'
 }
}
function refreshButtonText(){return state.source==="engine"?"Refresh engine":"Refresh feed"}
async function refreshAllEliteFeeds(){
 const button=$("syncAllBtn"),category=state.category,day=state.day,source=state.source;
 if(source!=="elite"){toast("Switch to Reference Feed to sync Elite categories.");return}
 if(backupSnapshotActive){toast("Supabase is unavailable. The independent GitHub backup refreshes automatically every 30 minutes.");return}
 const categories=CATEGORY_REGISTRY,total=categories.length;
 button.disabled=true;$("feedStatus").textContent="Syncing all categories";
 $("feedHint").hidden=false;$("feedHint").textContent="Refreshing "+total+" categories in safe batches. Each selection is checked for a pre-kickoff model record; existing records are preserved.";
 let completed=0,captured=0,ineligible=0;const failures=[];
 try{
  for(let i=0;i<categories.length;i++){
   const categoryEntry=categories[i],name=categoryEntry.feedCategory;button.textContent="Syncing "+(i+1)+"/"+total+"…";
   $("feedStatus").textContent="Syncing "+(i+1)+"/"+total+" · "+categoryEntry.label;
   let response,data={},attempt=0;
   do{
    response=await fetch(SUPABASE_URL+"/functions/v1/elite-tips-feed-refresh",{
     method:"POST",headers:{apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+SUPABASE_PUBLIC_KEY,"Content-Type":"application/json"},
     body:JSON.stringify({action:"refresh_category",category:name,day:true})
    });
    data=await response.json().catch(()=>({}));
    if(response.status===429&&attempt<2){attempt++;await new Promise(resolve=>setTimeout(resolve,13000));continue}
    break;
   }while(attempt<3);
   const result=data.result||{},recorder=result.probability_recorder||{};
   if(result.completed===true&&result.all_feed_fallback?.completed===true&&recorder.ok===true){
    completed++;captured+=Number(recorder.probabilities_captured||0);ineligible+=Number(recorder.ineligible_records_written||0);
   }else{
    failures.push(name+": "+String(data.error||recorder.error||"incomplete refresh/recording"));
   }
   $("feedHint").textContent="Completed "+completed+"/"+total+" · "+captured+" new probabilities recorded · "+failures.length+" category errors.";
   if(i<categories.length-1)await new Promise(resolve=>setTimeout(resolve,13000));
  }
  if(category===state.category&&day===state.day&&source===state.source)await loadPredictions(false);
  const summary="Elite sync · "+completed+"/"+total+" categories · "+captured+" new probabilities recorded · "+failures.length+" failed";
  $("feedHint").hidden=false;$("feedHint").textContent=summary+(failures.length?" · "+failures.join(" · "):"");
  $("feedStatus").textContent=failures.length?"Partially synced":"All categories synced";
  toast(summary);
 }catch(error){
  $("feedStatus").textContent="Sync failed";$("feedHint").hidden=false;$("feedHint").textContent=String(error.message||error);
  toast(String(error.message||"All-category sync failed"));
 }finally{
  button.disabled=false;button.textContent="Sync all "+total;
 }
}
async function refreshFeed(showToast=true){
 const button=$("refreshBtn");const category=state.category,day=state.day,source=state.source;
 button.disabled=true;button.innerHTML='<span class="refresh-icon">↻</span> Updating…';$("feedStatus").textContent="Syncing";
 try{
  if(source==="engine"){await loadPredictions(false);if(showToast)toast("Our Engine recalculated using ESPN fixtures and completed results.");return}
  if(backupSnapshotActive){await loadPredictions(false);if(showToast)toast("Reloaded the independent GitHub backup snapshot.");return}
  const response=await fetch(SUPABASE_URL+"/functions/v1/elite-tips-feed-refresh",{method:"POST",headers:{apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+SUPABASE_PUBLIC_KEY,"Content-Type":"application/json"},body:JSON.stringify({category:categoryConfig(category)?.feedCategory||category,day})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Supabase refresh failed");
  if(category!==state.category||day!==state.day)return;
  await loadPredictions(false);
  let settlementSummary="";
  try{
   const settlementResponse=await fetch(SUPABASE_URL+"/functions/v1/elite-tips-results-resolver",{method:"POST",headers:{apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+SUPABASE_PUBLIC_KEY,"Content-Type":"application/json"},body:JSON.stringify({action:"resolve",category:"ALL FOOTBALL"})});
   const settlementData=await settlementResponse.json().catch(()=>({}));
   if(settlementResponse.ok&&settlementData.result){
    let settledCount=Number(settlementData.result.settled||0),wonCount=Number(settlementData.result.won||0),lostCount=Number(settlementData.result.lost||0);
    if(category==="HT-FT VIP"){
     const htftResponse=await fetch(SUPABASE_URL+"/functions/v1/elite-tips-results-resolver",{method:"POST",headers:{apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+SUPABASE_PUBLIC_KEY,"Content-Type":"application/json"},body:JSON.stringify({action:"resolve",category:"HT-FT VIP"})});
     const htftData=await htftResponse.json().catch(()=>({}));
     if(htftResponse.ok&&htftData.result){settledCount+=Number(htftData.result.settled||0);wonCount+=Number(htftData.result.won||0);lostCount+=Number(htftData.result.lost||0);}
    }
    settlementSummary=" · football results resolved "+settledCount+" (W "+wonCount+" / L "+lostCount+")";
    if(settledCount>0)await loadPredictions(false);
   }else settlementSummary=" · results resolver unavailable"+(settlementData.error?": "+String(settlementData.error):"");
  }catch(settlementError){settlementSummary=" · results resolver unavailable";}
  if(showToast)toast("Elite feed refreshed · "+(data.result.records||0)+" daily records · "+(data.result.all_feed_fallback?.records||0)+" all-feed records checked"+settlementSummary);
 }catch(error){
  if(category!==state.category||day!==state.day)return;
  if(/cooldown|429/i.test(String(error.message||""))){
   $("feedStatus").textContent=state.rows.length?"Cached data · refresh delayed":(day?"No upcoming picks":"No data");
   $("feedHint").hidden=false;$("feedHint").textContent=state.notice||"A scheduled feed sync is already running. Please wait about 12 seconds.";
   if(showToast)toast("A feed sync is already running. Please wait about 12 seconds.");
  }else{
   $("feedStatus").textContent=state.rows.length?"Cached data · refresh failed":"Unavailable";$("feedHint").hidden=false;$("feedHint").textContent=error.message;if(showToast)toast(error.message)
  }
 }finally{button.disabled=false;button.innerHTML='<span class="refresh-icon">↻</span> '+refreshButtonText();if($("feedStatus").textContent==="Syncing"&&source==="elite"&&day&&!state.rows.length&&String(state.notice||"").includes("no verified upcoming selections"))$("feedStatus").textContent="No upcoming picks"}
}
$("modelProfileSelect").addEventListener("change",()=>{state.modelProfile=$("modelProfileSelect").value;state.day=true;state.resultsOnly=false;document.querySelectorAll(".mode-btn").forEach(item=>{const active=!state.resultsOnly&&item.dataset.day==="true";item.classList.toggle("active",active);item.setAttribute("aria-pressed",String(active))});$("pageTitle").textContent=activeProfileLabel();$("crumbCategory").textContent=activeProfileLabel().toUpperCase();loadPredictions(false)});
document.querySelectorAll(".source-btn").forEach(button=>button.addEventListener("click",()=>{const previousSource=state.source;state.source=button.dataset.source;state.day=true;state.resultsOnly=false;if(state.source==="elite")state.modelProfile="standard";else {if(!ENGINE_CATEGORY_LABELS.includes(state.category))state.category="Low Risk Tips";if(previousSource==="elite"&&state.modelProfile==="standard")state.modelProfile="elite-low-risk";}$("modelProfileSelect").value=state.modelProfile;updateModelProfileUI();renderCategoryNavigation();document.querySelectorAll(".mode-btn").forEach(item=>{const active=!state.resultsOnly&&item.dataset.day==="true";item.classList.toggle("active",active);item.setAttribute("aria-pressed",String(active))});document.querySelectorAll(".source-btn").forEach(item=>{const active=item.dataset.source===state.source;item.classList.toggle("active",active);item.setAttribute("aria-pressed",String(active))});$("refreshBtn").hidden=false;$("refreshBtn").innerHTML='<span class="refresh-icon">↻</span> '+refreshButtonText();$("pageTitle").textContent=state.source==="engine"?(state.modelProfile==="standard"?"Our Engine":activeProfileLabel()):state.category;$("crumbCategory").textContent=state.source==="engine"?(state.modelProfile==="standard"?"OUR ENGINE":activeProfileLabel().toUpperCase()):state.category.toUpperCase();$("feedStatus").textContent=state.source==="elite"?"Feed":"Model";loadPredictions(false);}));
renderCategoryNavigation();
$("categoryNav").addEventListener("click",event=>{
 const button=event.target.closest(".nav-item");if(!button||!visibleCategoryRegistry().some(item=>item.label===button.dataset.category))return;
 $("categoryNav").querySelectorAll(".nav-item").forEach(item=>{const active=item===button;item.classList.toggle("active",active);item.setAttribute("aria-current",active?"page":"false")});
 state.modelProfile="standard";$("modelProfileSelect").value="standard";updateModelProfileUI();state.category=button.dataset.category;$("pageTitle").textContent=state.source==="engine"?(state.modelProfile==="standard"?"Our Engine":activeProfileLabel()):state.category;$("crumbCategory").textContent=state.source==="engine"?(state.modelProfile==="standard"?"OUR ENGINE":activeProfileLabel().toUpperCase()):state.category.toUpperCase();$("searchInput").value="";loadPredictions(false);
});
document.querySelectorAll(".mode-btn").forEach(button=>button.addEventListener("click",()=>{
 state.day=button.dataset.day==="true";state.resultsOnly=button.dataset.resultsOnly==="true";
 document.querySelectorAll(".mode-btn").forEach(item=>{const active=item.dataset.resultsOnly==="true"?state.resultsOnly:(!state.resultsOnly&&(item.dataset.day==="true")===state.day);item.classList.toggle("active",active);item.setAttribute("aria-pressed",String(active))});loadPredictions(false);
}));
document.querySelectorAll(".view-btn").forEach(button=>button.addEventListener("click",()=>{
 state.view=button.dataset.view;
 document.querySelectorAll(".view-btn").forEach(item=>{const active=item.dataset.view===state.view;item.classList.toggle("active",active);item.setAttribute("aria-pressed",String(active))});
 render();
}));
$("syncAllBtn").addEventListener("click",refreshAllEliteFeeds);
$("refreshBtn").addEventListener("click",()=>{if(state.source==="engine"){loadPredictions(false);toast("Refreshing independent ESPN fixtures and results…")}else refreshFeed()});

$("predictionList").addEventListener("click",event=>{
 const button=event.target.closest("[data-slip-add]");if(!button)return;
 const row=state.rows.find(item=>slipKey(item)===button.dataset.slipAdd);if(row)addSlipLeg(row);
});
$("slipToggle").addEventListener("click",()=>{state.slipOpen=!state.slipOpen;renderSlipTray()});
$("slipLegs").addEventListener("click",event=>{
 const button=event.target.closest("[data-slip-remove]");if(!button)return;
 state.slip=state.slip.filter(leg=>leg.key!==button.dataset.slipRemove);state.slipOpen=true;render();toast("Selection removed from slip.");
});
$("copySlipBtn").addEventListener("click",copySlipSelections);
$("clearSlipBtn").addEventListener("click",()=>{state.slip=[];render();toast("Accumulator slip cleared.")});

$("predictionList").addEventListener("change",event=>{
 const select=event.target.closest(".odds-capture select[name='market']");if(!select)return;
 const form=select.closest(".odds-capture"),matchId=String(form.dataset.matchId||""),row=state.rows.find(r=>String(r.match_id)===matchId);if(!row)return;
 row.priceCaptureMarket=select.value;
 if(row.model_market==="Double Chance"&&select.value==="1X2")form.elements.selection.value="Home";
 else form.elements.selection.value=String(row.model_selection||"");
});
$("predictionList").addEventListener("submit",async event=>{
 const form=event.target.closest(".odds-capture");if(!form)return;event.preventDefault();
 const button=form.querySelector('button[type="submit"]');if(button.disabled)return;
 const matchId=String(form.dataset.matchId||""),row=state.rows.find(r=>String(r.match_id)===matchId);
 if(!row){toast("Prediction row not found; refresh the engine feed.");return}
 const snapshotType=form.elements.snapshot_type.value,bookmaker=form.elements.bookmaker.value.trim(),sourceMarket=form.elements.market.value,quoteKey=[snapshotType,bookmaker,sourceMarket].join("::");if(!row.quoteGroupIds)row.quoteGroupIds={};if(!row.quoteGroupIds[quoteKey])row.quoteGroupIds[quoteKey]="qg-"+row.prediction_version_id+"-"+crypto.randomUUID();const snapshot={archive_prediction_id:(row.archive_category||state.category)+"::"+matchId,prediction_version_id:String(form.dataset.versionId||""),quote_group_id:row.quoteGroupIds[quoteKey],snapshot_type:snapshotType,bookmaker,market:sourceMarket,selection:form.elements.selection.value.trim(),decimal_odds:Number(form.elements.decimal_odds.value),odds_source:"Manual sportsbook quote entry",source_reference:form.elements.source_reference.value.trim()||null,price_timestamp:new Date().toISOString(),verification_status:"captured",notes:"Manually entered live pre-match quote; market-outcome group enables no-vig baseline when complete."};
 button.disabled=true;button.textContent="Saving quote…";
 try{
  const response=await fetch(SUPABASE_URL+"/functions/v1/engine-prediction-archive",{method:"POST",headers:{apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+SUPABASE_PUBLIC_KEY,"Content-Type":"application/json"},body:JSON.stringify({action:"odds_snapshot",category:(row.archive_category||state.category),snapshots:[snapshot]})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||"Odds snapshot capture failed");
  toast("Timestamped actual price captured · "+snapshot.bookmaker+" "+snapshot.decimal_odds);
  state.notice=(state.notice||"")+" Captured "+snapshot.snapshot_type+" quote for "+row.home+" vs "+row.away+" ("+snapshot.bookmaker+" "+snapshot.decimal_odds+").";
  form.reset();form.elements.market.value=String(row.priceCaptureMarket||row.model_market||"");form.elements.selection.value=row.model_market==="Double Chance"&&form.elements.market.value==="1X2"?"Home":String(row.model_selection||"");render();
 }catch(error){toast(error.message);button.disabled=false;button.textContent="Capture timestamped price"}
});
$("searchInput").addEventListener("input",render);
updateModelProfileUI();
loadPredictions(true);
