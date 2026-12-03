const state={category:"Low Risk Tips",day:true,rows:[],loadVersion:0};
const $=id=>document.getElementById(id);
const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2800)}
function dateLabel(date,time){const raw=[date,time].filter(Boolean).join(" ");if(!raw)return "DATE UNAVAILABLE";const parsed=new Date(raw);if(Number.isNaN(parsed.getTime()))return raw;const datePart=parsed.toLocaleDateString(undefined,{day:"2-digit",month:"short",year:"numeric"});return datePart+(time?" · "+parsed.toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"}):"")}
function render(){
 const query=$("searchInput").value.trim().toLowerCase();
 const rows=state.rows.filter(row=>[row.home,row.away,row.league,row.selection,row.coupon_name].some(v=>String(v??"").toLowerCase().includes(query)));
 $("pickCount").textContent=state.rows.length.toLocaleString();
 $("fixtureCount").textContent=new Set(state.rows.map(r=>[r.home,r.away,r.match_date].join("|"))).size.toLocaleString();
 $("visibleCount").textContent=rows.length+" PICKS";
 $("resultCaption").textContent=state.day?"Current feed · "+state.category:"Historical feed · "+state.category;
 $("feedHint").textContent=state.rows.length?`${state.rows.filter(row=>row.is_stale).length} stale · ${state.rows.length-state.rows.filter(row=>row.is_stale).length} current · freshness depends on last completed sync`:"No saved predictions yet";
 const list=$("predictionList");
 if(!rows.length){list.innerHTML='<div class="empty-state"><div class="empty-icon">⚽</div><h3>No predictions found</h3><p>Try another category or period, clear your search, or refresh the feed.</p></div>';return}
 list.innerHTML=rows.map(row=>`<article class="prediction-card">
  <div class="card-top"><span class="league">${escapeHtml(row.league||"Football")}</span><span class="date-chip">${escapeHtml(dateLabel(row.display_date||row.match_date||row.coupon_date,row.match_time))}</span>${row.is_stale?'<span class="stale-chip" title="Not present in the latest fully completed upstream refresh">STALE · NOT IN LATEST FEED</span>':""}</div>
  <div class="teams"><div class="team">${escapeHtml(row.home||"Home team")}</div><span class="versus">VS</span><div class="team">${escapeHtml(row.away||"Away team")}</div></div>
  <div class="outcome-row"><span class="outcome-badge outcome-${escapeHtml(row.result_status||"unresolved")}">${escapeHtml(row.result_label||"RESULT UNAVAILABLE")}</span>${row.score?'<span class="final-score">FINAL · '+escapeHtml(row.score)+'</span>':""}</div>
  <div class="card-bottom"><div><span class="selection-label">PREDICTION</span><span class="selection">${escapeHtml(row.selection||"Selection unavailable")}</span></div><div class="odds"><strong>${escapeHtml(row.odds||"—")}</strong><small>ODDS</small></div></div>
  ${row.coupon_name?'<div class="coupon-line">Coupon: '+escapeHtml(row.coupon_name)+'</div>':""}
 </article>`).join("");
}
async function loadPredictions(autoRefresh=false){
 const version=++state.loadVersion;
 const category=state.category,day=state.day;
 $("feedStatus").textContent="Loading";$("feedStatus").className="status-ready";
 try{
  const url="/api/predictions?category="+encodeURIComponent(category)+"&day="+day;
  const response=await fetch(url);const data=await response.json();if(!response.ok)throw new Error(data.error||"Unable to load predictions");
  if(version!==state.loadVersion||category!==state.category||day!==state.day)return;
  state.rows=data.predictions||[];$("updatedAt").textContent=data.updated_at?new Date(data.updated_at).toLocaleString():"Not yet synced";
  $("feedStatus").textContent=state.rows.length?"Saved data":"No data";render();
  if(!state.rows.length && autoRefresh){await refreshFeed(false)}
 }catch(error){
  if(version!==state.loadVersion||category!==state.category||day!==state.day)return;
  $("feedStatus").textContent="Offline";$("feedHint").textContent=error.message;$("predictionList").innerHTML='<div class="empty-state"><h3>Could not load predictions</h3><p>'+escapeHtml(error.message)+'</p></div>'
 }
}
async function refreshFeed(showToast=true){
 const button=$("refreshBtn");const category=state.category,day=state.day;
 button.disabled=true;button.innerHTML='<span class="refresh-icon">↻</span> Updating…';$("feedStatus").textContent="Syncing";
 try{
  const response=await fetch("/api/refresh",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({category,day})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Refresh failed");
  if(category!==state.category||day!==state.day)return;
  await loadPredictions();if(showToast)toast("Feed refreshed · "+(data.result.records||0)+" records retrieved");
 }catch(error){
  if(category!==state.category||day!==state.day)return;
  $("feedStatus").textContent="Error";$("feedHint").textContent=error.message;if(showToast)toast(error.message)
 }finally{button.disabled=false;button.innerHTML='<span class="refresh-icon">↻</span> Refresh feed'}
}
document.querySelectorAll(".nav-item").forEach(button=>button.addEventListener("click",()=>{
 document.querySelectorAll(".nav-item").forEach(item=>item.classList.remove("active"));button.classList.add("active");
 state.category=button.dataset.category;$("pageTitle").textContent=state.category;$("crumbCategory").textContent=state.category.toUpperCase();$("searchInput").value="";loadPredictions(true);
}));
document.querySelectorAll(".mode-btn").forEach(button=>button.addEventListener("click",()=>{
 document.querySelectorAll(".mode-btn").forEach(item=>item.classList.remove("active"));button.classList.add("active");state.day=button.dataset.day==="true";loadPredictions(true);
}));
$("refreshBtn").addEventListener("click",()=>refreshFeed());
$("searchInput").addEventListener("input",render);
loadPredictions(true);
