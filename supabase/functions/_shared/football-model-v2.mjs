/**
 * Experimental Our Engine model v2.
 * Pure functions only: no network, database, browser, or Reference Feed dependency.
 * Input dates must already be normalised to Africa/Lagos calendar dates (YYYY-MM-DD).
 */
export const MODEL_VERSION = "opp-adjusted-poisson-v2.0.0-candidate";

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const isIsoDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ""))) return false;
  const parsed = new Date(String(value) + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === String(value);
};
const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

export function normalizeTeamName(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function validMatch(match) {
  return Boolean(match && isIsoDate(match.date) &&
    String(match.home ?? "").trim() && String(match.away ?? "").trim() &&
    normalizeTeamName(match.home) !== normalizeTeamName(match.away) &&
    Number.isInteger(Number(match.home_score)) && Number(match.home_score) >= 0 && Number(match.home_score) <= 20 &&
    Number.isInteger(Number(match.away_score)) && Number(match.away_score) >= 0 && Number(match.away_score) <= 20);
}

/** Fit regularised, recency-weighted opponent-adjusted attack/defence strengths.
 * The function itself enforces match.date < targetDate to prevent look-ahead leakage.
 */
export function fitOpponentAdjustedPoisson(history, targetDate, options = {}) {
  if (!isIsoDate(targetDate)) throw new TypeError("targetDate must be a real Lagos-local YYYY-MM-DD calendar date");
  const halfLifeDays = Math.max(30, Number(options.halfLifeDays ?? 180));
  const ridge = Math.max(0.01, Number(options.ridge ?? 1.5));
  const iterations = Math.max(1, Math.min(100, Math.floor(options.iterations ?? 32)));
  const step = clamp(Number(options.step ?? 0.55), 0.05, 1);
  const interceptRidge = Math.max(0, Number(options.interceptRidge ?? 0));
  const priorHomeGoals = Math.max(0.2, Number(options.priorHomeGoals ?? 1.45));
  const priorAwayGoals = Math.max(0.2, Number(options.priorAwayGoals ?? 1.15));
  const valid = (Array.isArray(history) ? history : []).filter(validMatch).filter(match => match.date < targetDate)
    .map(match => ({ date:String(match.date), home:normalizeTeamName(match.home), away:normalizeTeamName(match.away),
      home_score:Number(match.home_score), away_score:Number(match.away_score) }))
    .filter(match => match.home && match.away).sort((a,b)=>a.date.localeCompare(b.date));
  const names = [...new Set(valid.flatMap(match => [match.home, match.away]))];
  const attack = new Map(names.map(name => [name, 0]));
  const defence = new Map(names.map(name => [name, 0]));
  const appearances = new Map(names.map(name => [name, 0]));
  for (const match of valid) {
    appearances.set(match.home, (appearances.get(match.home) ?? 0) + 1);
    appearances.set(match.away, (appearances.get(match.away) ?? 0) + 1);
  }
  if (!valid.length) return { modelVersion:MODEL_VERSION,targetDate,trainingMatchCount:0,attack,defence,appearances,muHome:Math.log(priorHomeGoals),muAway:Math.log(priorAwayGoals),options:{halfLifeDays,ridge,iterations,step,interceptRidge,priorHomeGoals,priorAwayGoals} };
  let muHome = Math.log(Math.max(0.2, average(valid.map(match=>match.home_score)) || priorHomeGoals));
  let muAway = Math.log(Math.max(0.2, average(valid.map(match=>match.away_score)) || priorAwayGoals));
  const targetMs = Date.parse(targetDate+"T12:00:00Z");
  for (let iteration=0;iteration<iterations;iteration++) {
    const gradAttack=new Map(names.map(n=>[n,0])),hessAttack=new Map(names.map(n=>[n,ridge]));
    const gradDefence=new Map(names.map(n=>[n,0])),hessDefence=new Map(names.map(n=>[n,ridge]));
    let gradHome=-interceptRidge*(muHome-Math.log(priorHomeGoals)),hessHome=interceptRidge+.01;
    let gradAway=-interceptRidge*(muAway-Math.log(priorAwayGoals)),hessAway=interceptRidge+.01;
    for (const match of valid) {
      const ageDays=Math.max(0,(targetMs-Date.parse(match.date+"T12:00:00Z"))/86400000);
      const weight=Math.pow(.5,ageDays/halfLifeDays);
      const lambdaHome=Math.exp(clamp(muHome+attack.get(match.home)-defence.get(match.away),-2,2));
      const lambdaAway=Math.exp(clamp(muAway+attack.get(match.away)-defence.get(match.home),-2,2));
      const residualHome=match.home_score-lambdaHome,residualAway=match.away_score-lambdaAway;
      gradHome+=weight*residualHome;hessHome+=weight*lambdaHome;
      gradAway+=weight*residualAway;hessAway+=weight*lambdaAway;
      gradAttack.set(match.home,gradAttack.get(match.home)+weight*residualHome);
      hessAttack.set(match.home,hessAttack.get(match.home)+weight*lambdaHome);
      gradDefence.set(match.away,gradDefence.get(match.away)-weight*residualHome);
      hessDefence.set(match.away,hessDefence.get(match.away)+weight*lambdaHome);
      gradAttack.set(match.away,gradAttack.get(match.away)+weight*residualAway);
      hessAttack.set(match.away,hessAttack.get(match.away)+weight*lambdaAway);
      gradDefence.set(match.home,gradDefence.get(match.home)-weight*residualAway);
      hessDefence.set(match.home,hessDefence.get(match.home)+weight*lambdaAway);
    }
    muHome=clamp(muHome+step*gradHome/hessHome,-2,1.2);
    muAway=clamp(muAway+step*gradAway/hessAway,-2,1.2);
    for (const name of names) {
      attack.set(name,clamp(attack.get(name)+step*(gradAttack.get(name)-ridge*attack.get(name))/hessAttack.get(name),-.9,.9));
      defence.set(name,clamp(defence.get(name)+step*(gradDefence.get(name)-ridge*defence.get(name))/hessDefence.get(name),-.9,.9));
    }
  }
  return {modelVersion:MODEL_VERSION,targetDate,trainingMatchCount:valid.length,attack,defence,appearances,muHome,muAway,options:{halfLifeDays,ridge,iterations,step,interceptRidge,priorHomeGoals,priorAwayGoals}};
}

function poissonProbabilities(lambda,maxGoals) {
  const mean=clamp(lambda,.01,8),probabilities=[Math.exp(-mean)];
  for(let goals=1;goals<=maxGoals;goals++)probabilities.push(probabilities[goals-1]*mean/goals);
  probabilities[maxGoals]+=Math.max(0,1-probabilities.reduce((sum,value)=>sum+value,0));
  return probabilities;
}

/** Generate bounded 1X2, Double Chance, Goals, BTTS and modal score probabilities. */
export function predictFootballMarkets(fit,homeTeam,awayTeam,options={}) {
  if(!fit?.appearances||!fit?.attack||!fit?.defence)return null;
  const home=normalizeTeamName(homeTeam),away=normalizeTeamName(awayTeam);
  const homeSample=fit.appearances.get(home)??0,awaySample=fit.appearances.get(away)??0;
  const minimumMatches=Math.max(1,Math.floor(options.minimumMatches??6));
  const minimumLeagueMatches=Math.max(1,Math.floor(options.minimumLeagueMatches??50));
  if(fit.trainingMatchCount<minimumLeagueMatches||homeSample<minimumMatches||awaySample<minimumMatches)return null;
  const expectedHomeGoals=clamp(Math.exp(fit.muHome+(fit.attack.get(home)??0)-(fit.defence.get(away)??0)),.05,5);
  const expectedAwayGoals=clamp(Math.exp(fit.muAway+(fit.attack.get(away)??0)-(fit.defence.get(home)??0)),.05,5);
  const maxGoals=Math.max(8,Math.min(20,Math.floor(options.maxGoals??12)));
  const hp=poissonProbabilities(expectedHomeGoals,maxGoals),ap=poissonProbabilities(expectedAwayGoals,maxGoals);
  const grid=hp.map(x=>ap.map(y=>x*y));
  // Optional Dixon-Coles low-score dependence correction. It is deliberately
  // disabled by default and must be selected only by out-of-sample evidence.
  const requestedRho=clamp(Number(options.dixonColesRho??0),-.15,.15);
  const rho=requestedRho>0?Math.min(requestedRho,.99/(expectedHomeGoals*expectedAwayGoals)):requestedRho;
  if(rho!==0){
    grid[0][0]*=1-expectedHomeGoals*expectedAwayGoals*rho;
    grid[0][1]*=1+expectedHomeGoals*rho;
    grid[1][0]*=1+expectedAwayGoals*rho;
    grid[1][1]*=1-rho;
    const total=grid.reduce((sum,row)=>sum+row.reduce((a,b)=>a+b,0),0);
    for(let h=0;h<=maxGoals;h++)for(let a=0;a<=maxGoals;a++)grid[h][a]/=total;
  }
  let homeWin=0,draw=0,bttsYes=0,over25=0,best={probability:-1,homeGoals:0,awayGoals:0};
  for(let h=0;h<=maxGoals;h++)for(let a=0;a<=maxGoals;a++){
    const p=grid[h][a];if(h>a)homeWin+=p;else if(h===a)draw+=p;
    if(h>0&&a>0)bttsYes+=p;if(h+a>=3)over25+=p;
    if(p>best.probability)best={probability:p,homeGoals:h,awayGoals:a};
  }
  const awayWin=Math.max(0,1-homeWin-draw);
  return {
    modelVersion:MODEL_VERSION,targetDate:fit.targetDate,trainingMatchCount:fit.trainingMatchCount,
    homeSample,awaySample,expectedHomeGoals,expectedAwayGoals,dixonColesRho:rho,
    markets:{
      "1X2":{Home:homeWin,Draw:draw,Away:awayWin},
      "Double Chance":{"1X":homeWin+draw,"X2":awayWin+draw,"12":homeWin+awayWin},
      Goals:{"Over 2.5":over25,"Under 2.5":1-over25},
      BTTS:{Yes:bttsYes,No:1-bttsYes},
      "Correct Score":{[best.homeGoals+"-"+best.awayGoals]:best.probability}
    }
  };
}

/** Fit a Platt calibrator. The caller must pass only forecasts settled before the target date. */
export function fitPlattCalibration(samples,options={}) {
  const valid=(Array.isArray(samples)?samples:[]).filter(row=>
    Number.isFinite(Number(row.probability??row.p))&&(Number(row.outcome??row.y)===0||Number(row.outcome??row.y)===1))
    .map(row=>({probability:clamp(Number(row.probability??row.p),.005,.995),outcome:Number(row.outcome??row.y)}));
  const minimumSamples=Math.max(20,Math.floor(options.minimumSamples??100));
  if(valid.length<minimumSamples)return {active:false,intercept:0,slope:1,sampleCount:valid.length};
  const ridge=Math.max(0,Number(options.ridge??.5)),iterations=Math.max(1,Math.min(100,Math.floor(options.iterations??25)));
  let intercept=0,slope=1;
  for(let iteration=0;iteration<iterations;iteration++){
    let g0=-ridge*intercept,g1=-ridge*(slope-1),h00=ridge,h01=0,h11=ridge;
    for(const row of valid){
      const x=Math.log(row.probability/(1-row.probability));
      const q=1/(1+Math.exp(-clamp(intercept+slope*x,-20,20))),v=q*(1-q),e=row.outcome-q;
      g0+=e;g1+=x*e;h00+=v;h01+=v*x;h11+=v*x*x;
    }
    const det=h00*h11-h01*h01;if(det<1e-9)break;
    const da=(g0*h11-g1*h01)/det,db=(g1*h00-g0*h01)/det;
    intercept=clamp(intercept+da,-2,2);slope=clamp(slope+db,.35,1.65);
    if(Math.abs(da)+Math.abs(db)<1e-5)break;
  }
  return {active:true,intercept,slope,sampleCount:valid.length};
}

export function applyPlattCalibration(probability,calibration) {
  const p=clamp(Number(probability),.005,.995);
  if(!calibration?.active)return p;
  const x=Math.log(p/(1-p)),z=clamp(Number(calibration.intercept??0)+Number(calibration.slope??1)*x,-20,20);
  return 1/(1+Math.exp(-z));
}
