const state={category:"Low Risk Tips",day:true,rows:[],view:"card",source:"elite",notice:"",loadVersion:0};
const $=id=>document.getElementById(id);
const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2800)}
function dateLabel(date,time){if(date===null||date===undefined||String(date).trim()==="")return "DATE UNAVAILABLE";const dateText=String(date).trim(),timeText=String(time||"").trim();const dateOnly=dateText.match(/^(\d{4})-(\d{2})-(\d{2})$/),clock=timeText.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);let parsed;if(dateOnly&&(!timeText||clock)){parsed=new Date(Number(dateOnly[1]),Number(dateOnly[2])-1,Number(dateOnly[3]),clock?Number(clock[1]):0,clock?Number(clock[2]):0,clock&&clock[3]?Number(clock[3]):0)}else{parsed=new Date([dateText,timeText].filter(Boolean).join(" "))}if(Number.isNaN(parsed.getTime()))return [dateText,timeText].filter(Boolean).join(" · ");const datePart=parsed.toLocaleDateString(undefined,{day:"2-digit",month:"short",year:"numeric"});return datePart+(timeText?" · "+parsed.toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"}):"")}
function outcomeMarkup(row){return '<span class="outcome-badge outcome-'+escapeHtml(row.result_status||"unresolved")+'">'+escapeHtml(row.result_label||"RESULT UNAVAILABLE")+'</span>'+(row.score?'<span class="final-score">FINAL · '+escapeHtml(row.score)+'</span>':"")}
function renderCard(row){return `<article class="prediction-card">
  <div class="card-top"><span class="league">${escapeHtml(row.league||"Football")}</span><span class="date-chip">${escapeHtml(dateLabel(row.display_date||row.match_date||row.coupon_date,row.match_time))}</span>${row.is_stale?'<span class="stale-chip" title="Not present in the latest fully completed upstream refresh">STALE · NOT IN LATEST FEED</span>':""}</div>
  <div class="teams"><div class="team team-home">${escapeHtml(row.home||"Home team")}</div><span class="versus">VS</span><div class="team team-away">${escapeHtml(row.away||"Away team")}</div></div>
  <div class="outcome-row">${outcomeMarkup(row)}</div>
  <div class="card-bottom"><div><span class="selection-label">PREDICTION</span><span class="selection">${escapeHtml(row.selection||"Selection unavailable")}</span></div><div class="odds"><strong>${escapeHtml(row.odds||"—")}</strong><small>ODDS</small></div></div>
  ${row.coupon_name?'<div class="coupon-line">Coupon: '+escapeHtml(row.coupon_name)+'</div>':""}
  ${row.model?'<div class="coupon-line">Experimental · sample '+escapeHtml(row.sample_quality)+' · xG '+escapeHtml(row.expected_home_goals)+'–'+escapeHtml(row.expected_away_goals)+'</div>':""}
 </article>`}
function renderListRow(row){return `<article class="prediction-list-row">
  <div class="list-match"><span class="list-teams"><span class="team-home">${escapeHtml(row.home||"Home team")}</span> <i>vs</i> <span class="team-away">${escapeHtml(row.away||"Away team")}</span></span><span class="list-meta">${escapeHtml(row.league||"Football")} · ${escapeHtml(dateLabel(row.display_date||row.match_date||row.coupon_date,row.match_time))}</span></div>
  <div class="list-pick"><span class="selection-label">PREDICTION</span><strong class="market-value">${escapeHtml(row.selection||"Selection unavailable")}</strong></div>
  <div class="list-result">${outcomeMarkup(row)}${row.is_stale?'<span class="stale-chip">STALE</span>':""}</div>
  <div class="list-odds"><strong>${escapeHtml(row.odds||"—")}</strong><small>ODDS</small></div>
 </article>`}
function renderDetail(row,index){return `<article class="detail-card">
  <div class="detail-heading"><span class="detail-index">MATCH ${String(index+1).padStart(2,"0")}</span><span class="league">${escapeHtml(row.league||"Football")}</span><span class="date-chip">${escapeHtml(dateLabel(row.display_date||row.match_date||row.coupon_date,row.match_time))}</span></div>
  <div class="detail-teams"><div><span class="detail-team-label">HOME</span><strong class="team-home">${escapeHtml(row.home||"Home team")}</strong></div><span class="detail-versus">VS</span><div><span class="detail-team-label">AWAY</span><strong class="team-away">${escapeHtml(row.away||"Away team")}</strong></div></div>
  <div class="detail-grid"><div><span class="selection-label">PREDICTION / MARKET</span><strong class="market-value">${escapeHtml(row.selection||"Selection unavailable")}</strong></div><div><span class="selection-label">${row.model?"FAIR ODDS":"ODDS"}</span><strong>${escapeHtml(row.odds||"—")}</strong></div><div><span class="selection-label">RESULT</span><div class="outcome-row detail-outcome">${outcomeMarkup(row)}</div></div><div><span class="selection-label">${row.model?"EXPECTED GOALS (xG)":"FINAL SCORE"}</span><strong>${row.model?escapeHtml(row.expected_home_goals+" – "+row.expected_away_goals):escapeHtml(row.score||"Not available")}</strong></div></div>
  <div class="detail-footer"><span>${row.coupon_name?'Coupon: '+escapeHtml(row.coupon_name):"Coupon information unavailable"}</span>${row.is_stale?'<span class="stale-chip">STALE · NOT IN LATEST FEED</span>':row.model?'<span class="current-chip">MODEL OUTPUT · EXPERIMENTAL</span>':'<span class="current-chip">IN LATEST FEED</span>'}</div>
 </article>`}
function render(){
 const query=$("searchInput").value.trim().toLowerCase();
 const rows=state.rows.filter(row=>[row.home,row.away,row.league,row.selection,row.coupon_name,row.display_date,row.match_date,row.coupon_date,row.result_label].some(v=>String(v??"").toLowerCase().includes(query)));
 $("pickCount").textContent=state.rows.length.toLocaleString();
 $("fixtureCount").textContent=new Set(state.rows.map(r=>r.match_id?"id:"+r.match_id:[r.home,r.away,r.display_date||r.match_date||r.coupon_date].join("|"))).size.toLocaleString();
 $("winsCount").textContent=state.rows.filter(row=>row.result_status==="won").length.toLocaleString();
 $("lossesCount").textContent=state.rows.filter(row=>row.result_status==="lost").length.toLocaleString();
 $("visibleCount").textContent=rows.length+" PICKS";
 $("resultCaption").textContent=(state.source==="elite"?(state.day?"Current feed · ":"Historical feed · "):"Experimental model · "+(state.day?"Current fixtures · ":"Model archive · "))+state.category+" · "+({card:"Card view",list:"List view",detail:"Detailed view"}[state.view]);
 $("feedHint").textContent=state.notice||(state.rows.length?`${state.rows.filter(row=>row.is_stale).length} stale · ${state.rows.length-state.rows.filter(row=>row.is_stale).length} current · freshness depends on last completed sync`:"No saved predictions yet");
 const list=$("predictionList");
 list.className="prediction-list view-"+state.view;
 if(!rows.length){const emptyMessage=state.source==="engine"?"No eligible upcoming fixtures or completed-score history for this category yet. Refresh the engine to rescan its inputs.":"Try another category or period, clear your search, or refresh the feed.";list.innerHTML='<div class="empty-state"><div class="empty-icon">⚽</div><h3>No predictions found</h3><p>'+escapeHtml(emptyMessage)+'</p></div>';return}
 list.innerHTML=state.view==="list"?rows.map(renderListRow).join(""):state.view==="detail"?rows.map(renderDetail).join(""):rows.map(renderCard).join("");
}
async function loadPredictions(autoRefresh=false){
 const version=++state.loadVersion;
 const category=state.category,day=state.day,source=state.source;
 $("feedStatus").textContent="Loading";$("feedStatus").className="status-ready";
 try{
  const url=(source==="elite"?"/api/predictions":"/api/our-predictions")+"?category="+encodeURIComponent(category)+"&day="+day;
  const response=await fetch(url);const data=await response.json();if(!response.ok)throw new Error(data.error||"Unable to load predictions");
  if(version!==state.loadVersion||category!==state.category||day!==state.day||source!==state.source)return;
  state.rows=data.predictions||[];state.notice=data.notice||"";$("updatedAt").textContent=data.updated_at?new Date(data.updated_at).toLocaleString():"Not yet synced";
  $("feedStatus").textContent=state.rows.length?"Saved data":"No data";render();
  if(!state.rows.length && autoRefresh && state.day){await refreshFeed(false)}
 }catch(error){
  if(version!==state.loadVersion||category!==state.category||day!==state.day||source!==state.source)return;
  $("feedStatus").textContent="Offline";$("feedHint").textContent=error.message;$("predictionList").innerHTML='<div class="empty-state"><h3>Could not load predictions</h3><p>'+escapeHtml(error.message)+'</p></div>'
 }
}
function refreshButtonText(){return state.source==="engine"?"Refresh engine":"Refresh feed"}
async function refreshFeed(showToast=true){
 const button=$("refreshBtn");const category=state.category,day=state.day,source=state.source;
 button.disabled=true;button.innerHTML='<span class="refresh-icon">↻</span> Updating…';$("feedStatus").textContent="Syncing";
 try{
  // The engine recalculates from the latest upstream fixture candidates; its
  // refresh therefore syncs the selected category/period before recalculation.
  const response=await fetch("/api/refresh",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({category,day})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Refresh failed");
  if(category!==state.category||day!==state.day)return;
  await loadPredictions();
  if(showToast)toast(source==="engine"?"Our Engine recalculated from refreshed fixtures · "+(data.result.records||0)+" feed records synced":"Feed refreshed · "+(data.result.records||0)+" records retrieved");
 }catch(error){
  if(category!==state.category||day!==state.day)return;
  $("feedStatus").textContent="Error";$("feedHint").textContent=error.message;if(showToast)toast(error.message)
 }finally{button.disabled=false;button.innerHTML='<span class="refresh-icon">↻</span> '+refreshButtonText()}
}
document.querySelectorAll(".source-btn").forEach(button=>button.addEventListener("click",()=>{state.source=button.dataset.source;document.querySelectorAll(".source-btn").forEach(item=>{const active=item.dataset.source===state.source;item.classList.toggle("active",active);item.setAttribute("aria-pressed",String(active))});$("refreshBtn").hidden=false;$("refreshBtn").innerHTML='<span class="refresh-icon">↻</span> '+refreshButtonText();$("feedStatus").textContent=state.source==="elite"?"Feed":"Model";loadPredictions(true);}));
document.querySelectorAll(".nav-item").forEach(button=>button.addEventListener("click",()=>{
 document.querySelectorAll(".nav-item").forEach(item=>item.classList.remove("active"));button.classList.add("active");
 state.category=button.dataset.category;$("pageTitle").textContent=state.category;$("crumbCategory").textContent=state.category.toUpperCase();$("searchInput").value="";loadPredictions(true);
}));
document.querySelectorAll(".mode-btn").forEach(button=>button.addEventListener("click",()=>{
 state.day=button.dataset.day==="true";document.querySelectorAll(".mode-btn").forEach(item=>{const active=(item.dataset.day==="true")===state.day;item.classList.toggle("active",active);item.setAttribute("aria-pressed",String(active))});loadPredictions(true);
}));
document.querySelectorAll(".view-btn").forEach(button=>button.addEventListener("click",()=>{
 state.view=button.dataset.view;
 document.querySelectorAll(".view-btn").forEach(item=>{const active=item.dataset.view===state.view;item.classList.toggle("active",active);item.setAttribute("aria-pressed",String(active))});
 render();
}));
$("refreshBtn").addEventListener("click",()=>refreshFeed());
$("searchInput").addEventListener("input",render);
loadPredictions(true);
