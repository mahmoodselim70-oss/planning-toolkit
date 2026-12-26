import {buildTimeline,dateLabel,prepareLogicNetwork,analyzeLogicCPM,simulateLogicRisk,buildResourceReport,evaluateDurationScenario} from './analysis.mjs';
import {toCSV} from './core.mjs';
const advEl=id=>document.getElementById(id);
const advNode=(tag,value,klass)=>{const e=document.createElement(tag);e.textContent=String(value??'');if(klass)e.className=klass;return e;};
const advFormat=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const advDateTime=v=>v===null||v===undefined?'':new Date(v).toISOString().slice(0,19).replace('T',' ');
const advNumber=v=>v===null||v===undefined?'—':advFormat.format(v);
const advFiniteInput=id=>{const input=advEl(id);if(!input.value.trim()||!input.checkValidity())throw new Error('Enter a valid value for '+id.replace(/^risk/,'').toLowerCase()+'.');return Number(input.value);};
const advState={timeline:null,network:null,logic:null,risk:null,scenario:null,resources:null,timelinePage:0,resourcePage:0};
function advCards(id,cards){
  advEl(id).replaceChildren(...cards.map(([label,value])=>{const card=advNode('div','','metric');card.append(advNode('span',label),advNode('strong',value));return card;}));
}
function advDownload(rows,columns,name){
  const out=rows.map(row=>Object.fromEntries(columns.map(k=>[k,typeof row[k]==='number'?Number(row[k].toFixed(6)):row[k]])));
  const url=URL.createObjectURL(new Blob([toCSV(out,columns)],{type:'text/csv;charset=utf-8'})),a=advNode('a','');
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function resetAdvancedUI(){
  advEl('timelinePanel').hidden=true;advEl('resourcePanel').hidden=true;advEl('riskPanel').hidden=true;advEl('scenarioPanel').hidden=true;
  advState.timeline=null;advState.network=null;advState.logic=null;advState.risk=null;advState.scenario=null;advState.resources=null;
}
function renderTimeline(){
  const data=advState.timeline;if(!data)return;
  const q=advEl('ganttSearch').value.trim().toLowerCase(),filter=advEl('ganttFilter').value;
  const rows=data.rows.filter(r=>(!q||[r.code,r.name].some(x=>x.toLowerCase().includes(q)))&&(!filter||(filter==='late'&&r.finishVariance>0)||(filter==='early'&&r.finishVariance<0)||(filter==='unmatched'&&r.finishVariance===null)));
  const pages=Math.max(1,Math.ceil(rows.length/40));advState.timelinePage=Math.min(pages-1,advState.timelinePage);
  const min=data.min??0,span=Math.max(86400000,(data.max??min)-min),pos=v=>Math.max(0,Math.min(100,100*(v-min)/span));
  advEl('ganttAxis').replaceChildren(...(data.min===null?['No valid dates']:[0,.25,.5,.75,1].map(p=>dateLabel(min+span*p))).map(v=>advNode('span',v)));
  const children=rows.slice(advState.timelinePage*40,(advState.timelinePage+1)*40).map(r=>{
    const item=advNode('div','','gantt-row'),label=advNode('div','','gantt-label'),track=advNode('div','','gantt-track');
    label.append(advNode('strong',r.code),advNode('span',r.name));
    const bar=(s,e,type,source)=>{
      if(s===null||e===null)return;
      const element=advNode('div','','gantt-bar '+type+((r.milestone||s===e)?' milestone':''));
      element.style.left=pos(s)+'%';element.style.width=Math.max(0,pos(e)-pos(s))+'%';
      element.title=source+': '+advDateTime(s)+' to '+advDateTime(e);element.setAttribute('aria-label',element.title);track.append(element);
    };
    if(advEl('ganttBaseline').checked)bar(r.baselineStart,r.baselineFinish,'reference','Reference target');
    bar(r.currentStart,r.currentFinish,'current',r.currentSource);
    const delta=advNode('div',advNumber(r.finishVariance),'gantt-delta '+(r.finishVariance>0?'evm-negative':r.finishVariance<0?'evm-positive':''));
    item.append(label,track,delta);return item;
  });
  advEl('ganttRows').replaceChildren(...(children.length?children:[advNode('p','No matching activities.')]));
  advEl('ganttPage').textContent='Page '+(advState.timelinePage+1)+' of '+pages+' · '+rows.length+' activities';
  advEl('ganttPrev').disabled=advState.timelinePage===0;advEl('ganttNext').disabled=advState.timelinePage+1>=pages;
}
function riskReset(){
  advState.risk=null;advEl('riskDistribution').hidden=true;advEl('riskMetrics').replaceChildren();advEl('riskExport').disabled=true;
}
export function showTimelineReview(current,reference){
  advState.timeline=buildTimeline(current,reference);advState.timelinePage=0;
  const s=advState.timeline.summary;
  advCards('timelineMetrics',[['Current activities',s.activities],['Comparable finishes',s.comparable],['Late finish',s.late],['Early finish',s.early],['Unchanged finish',s.unchanged],['Current unmatched',s.unmatched],['Reference-only',s.referenceOnly],['Missing or invalid dates',s.invalidDates],['Matched latest finish Δ (days)',advNumber(s.matchedLatestFinishVariance)]]);
  advEl('timelineNote').textContent=(reference?'Reference targets from the selected reference XER. ':'No reference selected; current target fields used as comparison baseline. ')+'Current dates use actual, then early, then target fields. Variances are calendar days, not working days. This is an observed date variance, not forensic delay attribution.';
  advEl('ganttSearch').value='';advEl('ganttFilter').value='';advEl('ganttBaseline').checked=true;renderTimeline();
  advEl('logicMetrics').replaceChildren();advEl('logicBody').replaceChildren();advEl('logicTableWrap').hidden=true;advEl('logicExport').disabled=true;advEl('riskPanel').hidden=true;advEl('scenarioPanel').hidden=true;riskReset();scenarioReset();
  try{
    const net=prepareLogicNetwork(current),logic=analyzeLogicCPM(net);
    advState.network=net;advState.logic=logic;
    advEl('logicNote').textContent='Remaining-duration logic model, origin = 0 h; completed activities and milestones have zero duration. No calendars, constraints, actual date anchoring, resource leveling or external tie effects. '+net.skippedExternal+' external/missing links and '+net.duplicates+' exact duplicate links excluded. '+(logic.rows.length>100?'First 100 activities shown; full CSV available.':'');
    advCards('logicMetrics',[['Logic finish (h)',advNumber(logic.finish)],['Open zero-float activities',logic.criticalOpen],['Internal links',net.edgeCount],['Excluded external links',net.skippedExternal]]);
    advEl('logicBody').replaceChildren(...logic.rows.slice(0,100).map(r=>{
      const tr=advNode('tr','');for(const k of ['code','name','duration','earlyStart','earlyFinish','lateStart','lateFinish','float','critical'])tr.append(advNode('td',typeof r[k]==='number'?advNumber(r[k]):typeof r[k]==='boolean'?(r[k]?'Yes':'No'):r[k]));return tr;
    }));
    advEl('logicTableWrap').hidden=false;advEl('logicExport').disabled=false;advEl('riskPanel').hidden=false;const eligible=net.nodes.filter(n=>!n.completed&&!n.milestone);advEl('scenarioActivity').replaceChildren(...eligible.map(n=>new Option(n.code+' · '+n.name,n.code)));advEl('scenarioPanel').hidden=!eligible.length;advEl('scenarioStatus').textContent='Select an activity and an adjustment.';advEl('scenarioStatus').classList.toggle('error',false);advEl('riskStatus').textContent='Run a simulation to calculate duration percentiles.';advEl('riskStatus').classList.toggle('error',false);
  }catch(err){advState.network=null;advState.logic=null;advEl('logicNote').textContent='Logic model unavailable: '+err.message;}
  advEl('timelinePanel').hidden=false;
}
function scenarioReset(){
  advState.scenario=null;advEl('scenarioMetrics').replaceChildren();advEl('scenarioBody').replaceChildren();advEl('scenarioTableWrap').hidden=true;advEl('scenarioExport').disabled=true;
}
function runScenario(){
  scenarioReset();
  try{
    if(!advState.network)throw new Error('Run a timeline review first.');
    const delta=advEl('scenarioDelta').value.trim();
    if(!delta||!advEl('scenarioDelta').checkValidity())throw new Error('Enter a valid duration adjustment.');
    const result=evaluateDurationScenario(advState.network,advEl('scenarioActivity').value,delta);advState.scenario=result;
    advCards('scenarioMetrics',[['Original activity duration (h)',advNumber(result.originalDuration)],['Scenario activity duration (h)',advNumber(result.revisedDuration)],['Base network finish (h)',advNumber(result.baseFinish)],['Scenario finish (h)',advNumber(result.scenarioFinish)],['Net finish impact (h)',advNumber(result.finishImpact)],['Changed activities',result.affected],['Newly critical',result.criticalEntered],['No longer critical',result.criticalExited]]);
    const cols=['code','name','baseDuration','scenarioDuration','baseEarlyFinish','scenarioEarlyFinish','finishChange','floatChange','scenarioCritical'];
    advEl('scenarioBody').replaceChildren(...result.rows.slice(0,100).map(r=>{const row=advNode('tr','');for(const k of cols)row.append(advNode('td',typeof r[k]==='number'?advNumber(r[k]):typeof r[k]==='boolean'?(r[k]?'Yes':'No'):r[k]));return row;}));
    if(!result.rows.length){const tr=advNode('tr',''),td=advNode('td','No changed activities.');td.colSpan=cols.length;tr.append(td);advEl('scenarioBody').append(tr);}
    advEl('scenarioTableWrap').hidden=false;advEl('scenarioExport').disabled=!result.rows.length;
    advEl('scenarioStatus').textContent=result.affected+' activities changed. '+(result.affected>100?'First 100 shown; CSV contains all.':'');
    advEl('scenarioStatus').classList.toggle('error',false);
  }catch(err){scenarioReset();advEl('scenarioStatus').textContent=err.message;advEl('scenarioStatus').classList.toggle('error',true);}
}
function runRisk(){
  riskReset();
  try{
    if(!advState.network)throw new Error('Run a timeline review first.');
    const hours=advFiniteInput('riskHoursDay');if(hours<=0)throw new Error('Hours/day must be positive.');
    const target=advEl('riskTarget').value.trim()?advFiniteInput('riskTarget')*hours:null;
    const r=simulateLogicRisk(advState.network,{iterations:advFiniteInput('riskIterations'),low:advFiniteInput('riskLow'),mode:advFiniteInput('riskMode'),high:advFiniteInput('riskHigh'),seed:advFiniteInput('riskSeed'),targetHours:target});
    advState.risk={result:r,hours};
    const days=n=>advNumber(n/hours)+' d';
    const cards=[['Deterministic duration',days(r.deterministic)],['Mean',days(r.mean)],['P10',days(r.p10)],['P50',days(r.p50)],['P80',days(r.p80)],['P90',days(r.p90)]];
    if(r.probability!==null)cards.push(['Probability ≤ target',advNumber(r.probability*100)+'%']);
    advCards('riskMetrics',cards);
    const max=Math.max(1,...r.bins.map(b=>b.count));
    advEl('riskBins').replaceChildren(...r.bins.map(b=>{
      const bin=advNode('div','','hist-bin'),track=advNode('div','','hist-track'),bar=advNode('div','','hist-bar');
      bar.style.height=(100*b.count/max)+'%';bar.title=b.count+' simulations';if(b.count)bar.append(advNode('span',b.count));track.append(bar);
      bin.append(track,advNode('div',advNumber(b.from/hours)+'–'+advNumber(b.to/hours),'hist-label'));return bin;
    }));
    advEl('riskDistribution').hidden=false;advEl('riskExport').disabled=false;advEl('riskStatus').textContent='Completed '+r.iterations+' simulations with seed '+r.seed+'.';advEl('riskStatus').classList.toggle('error',false);
  }catch(err){riskReset();advEl('riskStatus').textContent=err.message;advEl('riskStatus').classList.toggle('error',true);}
}
const advResourceColumns=[['resource','Resource code / ID'],['name','Resource name'],['type','Resource type'],['assignments','Assignments'],['plannedQty','Planned quantity'],['actualQty','Actual quantity'],['remainingQty','Remaining quantity'],['budgetCost','Budget cost'],['actualCost','Actual cost'],['remainingCost','Remaining cost'],['referenceActualQty','Reference actual qty'],['actualQtyChange','Actual qty Δ'],['referenceActualCost','Reference actual cost'],['actualCostChange','Actual cost Δ']];
function renderResources(){
  const res=advState.resources;if(!res)return;
  const q=advEl('resourceSearch').value.trim().toLowerCase();
  const rows=res.rows.filter(r=>!q||[r.resource,r.name,r.type].some(v=>v.toLowerCase().includes(q)));
  const pages=Math.max(1,Math.ceil(rows.length/100));advState.resourcePage=Math.min(pages-1,advState.resourcePage);
  advEl('resourceBody').replaceChildren(...rows.slice(advState.resourcePage*100,(advState.resourcePage+1)*100).map(r=>{
    const tr=advNode('tr','');for(const [key] of advResourceColumns){const v=r[key];tr.append(advNode('td',typeof v==='number'?advNumber(v):v===null?'—':v,v===null?'resource-unknown':''));}return tr;
  }));
  if(!rows.length){const tr=advNode('tr',''),td=advNode('td','No matching resources.');td.colSpan=advResourceColumns.length;tr.append(td);advEl('resourceBody').append(tr);}
  advEl('resourcePage').textContent='Page '+(advState.resourcePage+1)+' of '+pages+' · '+rows.length+' resources';
  advEl('resourcePrev').disabled=advState.resourcePage===0;advEl('resourceNext').disabled=advState.resourcePage+1>=pages;
}
export function showResourceReview(current,reference){
  const res=buildResourceReport(current,reference);advState.resources=res;advState.resourcePage=0;
  advCards('resourceMetrics',[['Resource groups',res.available?res.rows.length:'N/A'],['Matched reference codes',reference&&res.referenceAvailable?res.matched:'N/A'],['Assignments without resource ID',res.available?res.skipped:'N/A']]);
  advEl('resourceNote').textContent=res.available?'Quantities are grouped by resource ID, never summed across different resources. Verify each resource’s native units and scope. Reference comparison uses unique RSRC short names only; missing amounts and unmatched resources are not treated as zero. '+(reference&&!res.referenceAvailable?'Reference resource assignment fields unavailable.':''):'Resource analysis unavailable: TASKRSRC table or rsrc_id column missing.';
  const tr=advNode('tr','');for(const [,label] of advResourceColumns)tr.append(advNode('th',label));advEl('resourceHead').replaceChildren(tr);
  advEl('resourceSearch').value='';renderResources();advEl('resourceExport').disabled=!res.rows.length;advEl('resourcePanel').hidden=false;
}
export function initAdvancedUI(){
  for(const id of ['ganttSearch','ganttFilter','ganttBaseline'])advEl(id).addEventListener(id==='ganttSearch'?'input':'change',()=>{advState.timelinePage=0;renderTimeline();});
  advEl('ganttPrev').onclick=()=>{advState.timelinePage--;renderTimeline();};advEl('ganttNext').onclick=()=>{advState.timelinePage++;renderTimeline();};
  advEl('timelineExport').onclick=()=>{if(!advState.timeline)return;const rows=advState.timeline.rows.map(r=>({...r,baselineStart:advDateTime(r.baselineStart),baselineFinish:advDateTime(r.baselineFinish),currentStart:advDateTime(r.currentStart),currentFinish:advDateTime(r.currentFinish)}));advDownload(rows,['code','name','status','baselineStart','baselineFinish','currentStart','currentFinish','startVariance','finishVariance','currentSource'],'schedule-date-variance.csv');};
  advEl('logicExport').onclick=()=>{if(advState.logic)advDownload(advState.logic.rows,['code','name','duration','earlyStart','earlyFinish','lateStart','lateFinish','float','critical'],'logic-cpm.csv');};
  advEl('scenarioRun').onclick=runScenario;advEl('scenarioExport').onclick=()=>{if(advState.scenario)advDownload(advState.scenario.rows,['code','name','baseDuration','scenarioDuration','baseEarlyStart','scenarioEarlyStart','startChange','baseEarlyFinish','scenarioEarlyFinish','finishChange','baseFloat','scenarioFloat','floatChange','baseCritical','scenarioCritical'],'logic-duration-scenario.csv');};
  for(const id of ['scenarioActivity','scenarioDelta'])advEl(id).addEventListener(id==='scenarioDelta'?'input':'change',()=>{scenarioReset();advEl('scenarioStatus').textContent='Inputs changed. Recalculate impact.';advEl('scenarioStatus').classList.toggle('error',false);});
  advEl('riskRun').onclick=runRisk;advEl('riskExport').onclick=()=>{if(advState.risk){const {result,hours}=advState.risk;advDownload(result.bins.map(b=>({fromDays:b.from/hours,toDays:b.to/hours,count:b.count,seed:result.seed,iterations:result.iterations})),['fromDays','toDays','count','seed','iterations'],'duration-risk-distribution.csv');}};
  for(const id of ['riskHoursDay','riskTarget','riskLow','riskMode','riskHigh','riskIterations','riskSeed'])advEl(id).addEventListener('input',()=>{riskReset();advEl('riskStatus').textContent='Inputs changed. Rerun the simulation.';advEl('riskStatus').classList.toggle('error',false);});
  advEl('resourceSearch').addEventListener('input',()=>{advState.resourcePage=0;renderResources();});
  advEl('resourcePrev').onclick=()=>{advState.resourcePage--;renderResources();};advEl('resourceNext').onclick=()=>{advState.resourcePage++;renderResources();};
  advEl('resourceExport').onclick=()=>{if(advState.resources)advDownload(advState.resources.rows,advResourceColumns.map(([k])=>k),'resource-assignment-summary.csv');};
}
