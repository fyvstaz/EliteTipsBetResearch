const state={category:"Low Risk Tips",day:true,rows:[]};
let refreshInProgress=false;
const $=id=>document.getElementById(id);
const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2800)}
function dateLabel(date,time){const raw=[date,time].filter(Boolean).join(" ");if(!raw)return "Date not supplied";const parsed=new Date(raw);return Number.isNaN(parsed.getTime())?raw:parsed.toLocaleString(undefined,{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"})}
function render(){
 const query=$("searchInput").value.trim().toLowerCase();
 const rows=state.rows.filter(row=>[row.home,row.away,row.league,row.match_date,row.match_time,row.selection,row.odds,row.coupon_name,row.coupon_information].some(v=>String(v??"").toLowerCase().includes(query)));
 $("pickCount").textContent=state.rows.length.toLocaleString();
 $("fixtureCount").textContent=new Set(state.rows.map(r=>[r.home,r.away,r.match_date].join("|"))).size.toLocaleString();
 $("visibleCount").textContent=rows.length+" PICKS";
 $("resultCaption").textContent=state.day?"Current feed · "+state.category:"Historical feed · "+state.category;
 $("feedHint").textContent=state.rows.length?"Predictions loaded":"No predictions available";
 const list=$("predictionList");
 if(!rows.length){list.innerHTML='<div class="empty-state"><div class="empty-icon">⚽</div><h3>No predictions found</h3><p>Try another category or period, clear your search, or refresh the feed.</p></div>';return}
 const groups=new Map();
 rows.forEach((row,index)=>{
  const key=row.coupon_id==null
   ?"match:"+String(index)
   :[row.coupon_id,row.coupon_name||"",row.coupon_date||""].join("|");
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row);
 });
 list.innerHTML=Array.from(groups.values()).map(group=>{
  const coupon=group[0];
  const hasCouponInfo=Boolean(coupon.coupon_name||coupon.coupon_information||coupon.coupon_date);
  return `<section class="coupon-group">
   ${hasCouponInfo?`<header class="coupon-group-header">
    <div><strong>${escapeHtml(coupon.coupon_name||"Coupon")}</strong>${coupon.coupon_date?`<small>${escapeHtml(coupon.coupon_date)}</small>`:""}</div>
    ${coupon.coupon_information?`<p>${escapeHtml(coupon.coupon_information)}</p>`:""}
   </header>`:""}
   <div class="coupon-matches">${group.map(row=>`<article class="prediction-card">
  <div class="card-top"><span class="league">${escapeHtml(row.league||"Football")}</span><span class="date-chip">${escapeHtml(dateLabel(row.match_date,row.match_time))}</span></div>
  <div class="teams"><div class="team">${escapeHtml(row.home||"Home team")}</div><span class="versus">VS</span><div class="team">${escapeHtml(row.away||"Away team")}</div></div>
  ${row.home_score!=null&&row.away_score!=null?`<div class="scoreline">Score · ${escapeHtml(row.home_score)} – ${escapeHtml(row.away_score)}</div>`:""}
  <div class="card-bottom"><div><span class="selection-label">PREDICTION</span><span class="selection">${escapeHtml(row.selection||"Selection unavailable")}</span></div><div class="odds"><strong>${escapeHtml(row.odds||"—")}</strong><small>ODDS</small></div></div>
 </article>`).join("")}</div>
  </section>`;
 }).join("");
}
async function loadPredictions(autoRefresh=false){
 $("feedStatus").textContent="Loading";$("feedStatus").className="status-ready";
 try{
  const url="/api/predictions?category="+encodeURIComponent(state.category)+"&day="+state.day;
  const response=await fetch(url,{cache:"no-store"});const data=await response.json();if(!response.ok)throw new Error(data.error||"Unable to load predictions");
  state.rows=data.predictions||[];$("updatedAt").textContent=data.updated_at?new Date(data.updated_at).toLocaleString():"Not yet synced";
  $("feedStatus").textContent=state.rows.length?"Connected":"No data";render();
  if(!state.rows.length && autoRefresh){return await refreshFeed(false)}
  return true;
 }catch(error){state.rows=[];$("updatedAt").textContent="Not available";$("feedStatus").textContent="Offline";$("feedHint").textContent=error.message;$("predictionList").innerHTML='<div class="empty-state"><h3>Could not load predictions</h3><p>'+escapeHtml(error.message)+'</p></div>';return false}
}
async function refreshFeed(showToast=true){
 if(refreshInProgress)return false;
 refreshInProgress=true;
 const button=$("refreshBtn");button.disabled=true;button.innerHTML='<span class="refresh-icon">↻</span> Updating…';$("feedStatus").textContent="Syncing";
 try{
  const response=await fetch("/api/refresh",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({category:state.category,day:state.day})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Refresh failed");
  if(!await loadPredictions())throw new Error("Refresh completed, but the updated feed could not be loaded.");
  const result=data.result||{};
  const incomplete=result.pages_reached_end===false?" · page limit reached":"";
  if(showToast)toast("Feed refreshed · "+(result.records||0)+" records retrieved"+incomplete);
  return true;
 }catch(error){$("feedStatus").textContent="Error";$("feedHint").textContent=error.message;if(showToast)toast(error.message);return false}
 finally{refreshInProgress=false;button.disabled=false;button.innerHTML='<span class="refresh-icon">↻</span> Refresh feed'}
}
document.querySelectorAll(".nav-item").forEach(button=>button.addEventListener("click",()=>{
 document.querySelectorAll(".nav-item").forEach(item=>{item.classList.remove("active");item.setAttribute("aria-pressed","false")});button.classList.add("active");button.setAttribute("aria-pressed","true");
 state.category=button.dataset.category;$("pageTitle").textContent=state.category;$("crumbCategory").textContent=state.category.toUpperCase();$("searchInput").value="";loadPredictions(true);
}));
document.querySelectorAll(".mode-btn").forEach(button=>button.addEventListener("click",()=>{
 document.querySelectorAll(".mode-btn").forEach(item=>{item.classList.remove("active");item.setAttribute("aria-pressed","false")});button.classList.add("active");button.setAttribute("aria-pressed","true");state.day=button.dataset.day==="true";loadPredictions(true);
}));
$("refreshBtn").addEventListener("click",()=>refreshFeed());
$("searchInput").addEventListener("input",render);
loadPredictions(true);
