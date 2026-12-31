import {decodeXER, parseXER, selectProject, audit, compare, compareRelationships, compareCosts, toCSV} from './core.mjs';
import {demoXER, updatedDemoXER} from './demo.mjs';
import {initPerformanceUI, showPerformanceUI} from './evm-ui.mjs';
import {initAdvancedUI,resetAdvancedUI,showTimelineReview,showResourceReview} from './analysis-ui.mjs';
import {preserveReconciliationOrphans} from './reconcile.mjs';
import {initReconcileUI,resetReconcileUI,showReconciliation} from './reconcile-ui.mjs';
import {preflightXER} from './preflight.mjs';
import {scheduleScorecard} from './scorecard.mjs';
import {analyzeDelayMovement} from './delay.mjs';
const $=id=>document.getElementById(id);
const state={mode:'audit',current:null,reference:null,rows:[],linkRows:[],page:0,columns:[],ready:false};
const pageSize=100;
const loadSerial={current:0,reference:0};
const delayFields=['code','name','milestone','change','finishMovementDays','comparison','previousFinish','currentFinish','previousBasis','currentBasis','floatMovementHours','remainingMovementHours','progressMovementPP','previousStatus','currentStatus','previousFloatHours','currentFloatHours','previousRemainingHours','currentRemainingHours','previousPhysicalPct','currentPhysicalPct','note'];
const scoreFields=['type','verdict','count','eligible','unknown','rate','limit','definition'];
let scoreEvidence=[];
const auditFields=['code','name','project','type','severity','detail'];
const compareFields=['code','name','change','field','before','after','delta'];
const headings={milestone:'Activity kind',comparison:'Date comparison',previousStatus:'Previous status',currentStatus:'Current status',previousFinish:'Previous finish',currentFinish:'Current finish',previousBasis:'Previous date basis',currentBasis:'Current date basis',finishMovementDays:'Finish movement (calendar days)',previousFloatHours:'Previous float (h)',currentFloatHours:'Current float (h)',floatMovementHours:'Float movement (h)',previousRemainingHours:'Previous remaining (h)',currentRemainingHours:'Current remaining (h)',remainingMovementHours:'Remaining movement (h)',previousPhysicalPct:'Previous physical %',currentPhysicalPct:'Current physical %',progressMovementPP:'Physical progress movement (pp)',note:'Interpretation',code:'Activity ID',name:'Activity name',project:'Project ID',type:'Finding',verdict:'Result',count:'Flagged',eligible:'Known eligible',unknown:'Unknown',rate:'Observed %',limit:'Limit %',definition:'Check definition',severity:'Severity',detail:'Details',change:'Change',field:'Field',before:'Reference',after:'Current',delta:'Difference'};
function node(tag,value,klass){const el=document.createElement(tag);el.textContent=String(value??'');if(klass)el.className=klass;return el;}
function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
function clearResults(){
  resetAdvancedUI();resetReconcileUI();scoreEvidence=[];$('scoreEvidenceExport').hidden=true;state.ready=false;state.rows=[];state.linkRows=[];$('results').hidden=true;$('export').disabled=true;$('exportLinks').hidden=true;
}
function setData(which, data, name){
  state[which]=data;$ (which+'Name').textContent=name;
  const select=$(which+'Project'), wrap=$(which+'SelectWrap');
  select.replaceChildren();
  const ids=[...new Set(data.activities.map(a=>String(a.proj_id||'')))];
  const names=new Map(data.projects.map(p=>[String(p.proj_id),p.proj_short_name||p.proj_id]));
  if(ids.length>1) select.append(new Option('All projects',''));
  ids.forEach(id=>select.append(new Option(names.get(id)||id||'Unnamed project',id)));
  wrap.hidden=ids.length<=1||state.mode==='preflight'||(which==='reference'&&['audit','preflight','scorecard'].includes(state.mode));
  clearResults();
  status(name+' loaded. Run the review.');
}
function resetSchedule(which){
  ++loadSerial[which];state[which]=null;$(which+'File').value='';$(which+'Name').textContent='No XER selected';
  $(which+'Project').replaceChildren();$(which+'SelectWrap').hidden=true;
}
$('xerEncoding').addEventListener('change',()=>{
  resetSchedule('current');resetSchedule('reference');clearResults();
  status('Encoding changed. Select the schedules again.');
});
for(const which of ['current','reference']){
  $(which+'File').addEventListener('change',async e=>{
    const file=e.target.files[0];if(!file)return;
    const serial=++loadSerial[which],encoding=$('xerEncoding').value;
    try{
      if(file.size>80*1024*1024) throw new Error('File exceeds the 80 MB browser limit.');
      const bytes=await file.arrayBuffer();
      if(serial!==loadSerial[which])return;
      setData(which,parseXER(decodeXER(bytes,encoding)),file.name);
    }catch(err){if(serial!==loadSerial[which])return;state[which]=null;$(which+'Name').textContent='No valid XER loaded';$(which+'SelectWrap').hidden=true;clearResults();status(err.message,true);}
  });
  $(which+'Project').addEventListener('change',()=>{clearResults();status('Project selection changed. Run the review.');});
}
$('clearReference').onclick=()=>{
  resetSchedule('reference');clearResults();status('Reference cleared. Run a new review.');
};
function mode(next){
  state.mode=next;
  const isAudit=next==='audit', isPerformance=next==='performance', isTimeline=next==='timeline', isResource=next==='resources', isReconcile=next==='reconcile', isPreflight=next==='preflight', isScore=next==='scorecard', isDelay=next==='delay';
  $('scheduleInputs').hidden=isPerformance;$('performancePanel').hidden=!isPerformance;$('demo').hidden=isPerformance;
  $('pageTitle').textContent=isPerformance?'Cost & earned value':isTimeline?'Timeline & logic':isResource?'Resource analysis':isReconcile?'Update reconciliation':isPreflight?'XER preflight':isScore?'Health scorecard':isDelay?'Delay movement':'Schedule review';
  $('pageDescription').textContent=isPerformance?'Analyze monthly cost performance, earned value and cash outflow.':isTimeline?'Review date variance, remaining network logic and duration risk.':isResource?'Summarize Primavera XER resource assignments without mixing units.':isReconcile?'Compare actual, planned and remaining quantities and costs per activity and resource.':isPreflight?'Inspect the entire export for structural, WBS, assignment and date integrity issues.':isScore?'Evaluate configurable schedule-quality thresholds with transparent denominators and coverage.':isDelay?'Compare previous and current update finish movements, float, remaining duration and progress.':'Review Primavera P6 XER exports and compare schedule updates.';
  for(const [id,active] of [['performanceTab',isPerformance],['timelineTab',isTimeline],['resourcesTab',isResource],['reconcileTab',isReconcile],['preflightTab',isPreflight],['scorecardTab',isScore],['delayTab',isDelay]]){$(id).classList.toggle('active',active);$(id).setAttribute('aria-selected',String(active));}
  $('auditTab').classList.toggle('active',isAudit);$('compareTab').classList.toggle('active',next==='compare');
  $('auditTab').setAttribute('aria-selected',String(isAudit));$('compareTab').setAttribute('aria-selected',String(next==='compare'));
  $('currentSelectWrap').hidden=isPreflight||$('currentProject').options.length<=1;$('referenceWrap').hidden=isAudit||isPreflight||isScore;$('referenceSelectWrap').hidden=isAudit||isPreflight||isScore||$('referenceProject').options.length<=1;$('thresholds').hidden=!(isAudit||isScore);$('scoreThresholds').hidden=!isScore;
  clearResults();if(isPerformance){showPerformanceUI();return;}status(isScore?'Select one project and review scorecard thresholds.':isPreflight?'Load a schedule and review the entire export.':isAudit?'Load a schedule and run the health check.':isTimeline||isResource?'Load the current schedule and optionally a reference schedule.':'Load the current and reference schedules.');
}
$('auditTab').onclick=()=>mode('audit');$('compareTab').onclick=()=>mode('compare');$('performanceTab').onclick=()=>mode('performance');
$('timelineTab').onclick=()=>mode('timeline');$('resourcesTab').onclick=()=>mode('resources');
$('reconcileTab').onclick=()=>mode('reconcile');$('preflightTab').onclick=()=>mode('preflight');$('scorecardTab').onclick=()=>mode('scorecard');$('delayTab').onclick=()=>mode('delay');
initPerformanceUI();initAdvancedUI();initReconcileUI();
$('demo').onclick=()=>{
  resetSchedule('current');resetSchedule('reference');
  setData('current',parseXER(updatedDemoXER),'Fictional sample — updated');
  setData('reference',parseXER(demoXER),'Fictional sample — reference');
  run();
};
function metrics(items){
  $('metrics').replaceChildren(...items.map(([label,value])=>{
    const card=node('div','','metric');card.append(node('span',label),node('strong',value));return card;
  }));
}
function run(){
  clearResults();
  try{
    if(!state.current)throw new Error('Select the current XER file first.');
    const current=selectProject(state.current,$('currentProject').value);
    if(state.mode==='timeline'||state.mode==='resources'||state.mode==='reconcile'){
      const reference=state.reference?selectProject(state.reference,$('referenceProject').value):null;
      if(new Set(current.activities.map(a=>a.proj_id)).size>1||(reference&&new Set(reference.activities.map(a=>a.proj_id)).size>1))throw new Error('Select one project in each loaded schedule.');
      if(state.mode==='reconcile'){if(!reference)throw new Error('Select both previous and current XER files for reconciliation.');const result=showReconciliation(preserveReconciliationOrphans(state.reference,reference),preserveReconciliationOrphans(state.current,current));status(result.available?'Reconciliation complete. '+result.rows.length+' activity-resource pairs reviewed.':result.reason,!result.available);return;}
      if(state.mode==='timeline')showTimelineReview(current,reference);else showResourceReview(current,reference);
      status('Review complete. '+current.activities.length+' activities in the selected project.');return;
    }
    const fmt=n=>n===null?'N/A':n;
    const pct=n=>n===null?'N/A':n.toFixed(1)+'%';
    const money=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2,minimumFractionDigits:2}).format(n);
    if(state.mode==='delay'){
      if(!state.reference)throw new Error('Select both previous and current XER updates.');
      const reference=selectProject(state.reference,$('referenceProject').value),r=analyzeDelayMovement(reference,current),s=r.summary;
      state.rows=r.rows;state.columns=delayFields;
      metrics([['Matched activities',s.matched],['Forecast/actual slip',s.forecastSlipped],['Forecast/actual recovery',s.forecastRecovered],['Target-only slip',s.targetSlipped],['Target-only recovery',s.targetRecovered],['No movement',s.noMovement],['Not comparable',s.notComparable],['Added',s.added],['Removed',s.removed],['Finish milestones (union)',s.finishMilestones]]);
      $('tableTitle').textContent='Update-to-update finish movement';$('notes').textContent='Positive calendar days = later finish, negative = earlier. Target-only movement is separated from forecast/actual movement. Completion milestones are shown individually; activity movements must not be summed to estimate project delay. This report does not establish causation, contractual entitlement or P6 calendar-based delay.';$('linksPanel').hidden=true;
    }else if(state.mode==='scorecard'){
      const inputs={hours:'hours',floatDays:'float',durationDays:'duration',open:'scoreOpen',highFloat:'scoreFloat',long:'scoreLong',positiveLag:'scoreLag',nonFS:'scoreNonFS'};
      const r=scheduleScorecard(current,Object.fromEntries(Object.entries(inputs).map(([k,id])=>[k,$(id).value])));
      state.rows=r.rows;state.columns=scoreFields;scoreEvidence=r.evidence;const s=r.summary;
      metrics([['Checks',r.rows.length],['Within limit',s.within],['Exceeds limit',s.exceeds],['Incomplete',s.incomplete],['Unavailable',s.unavailable],['Not applicable',s.notApplicable]]);
      $('tableTitle').textContent='Schedule health scorecard';$('notes').textContent='Rates use known eligible records; unknown records prevent a within-limit verdict. No overall compliance score is inferred. Zero-limit checks are negative float, mandatory constraints, negative lags and duplicate links. Hours/day is a user approximation, not activity calendars. Review external links and XER preflight findings separately.';$('linksPanel').hidden=true;$('scoreEvidenceExport').hidden=false;$('scoreEvidenceExport').disabled=!scoreEvidence.length;
    }else if(state.mode==='preflight'){
      const r=preflightXER(state.current),s=r.summary;state.rows=r.issues;state.columns=auditFields;
      metrics([['Activities',s.activities],['Project records',s.projects],['WBS nodes',fmt(s.wbs)],['Assignments',fmt(s.assignments)],['Errors',s.errors],['Warnings',s.warnings],['Information',s.info]]);
      $('tableTitle').textContent='Whole-export integrity findings';$('notes').textContent='All project records in the export are reviewed, including potential external ties and omitted parents. This is an independent data-quality screen, not P6 recalculation or formal compliance certification.';$('linksPanel').hidden=true;
    }else if(state.mode==='audit'){
      const inputIds=['hours','float','duration'];
      if(inputIds.some(id=>$(id).value.trim()===''||!$(id).checkValidity()))throw new Error('Enter valid threshold values.');
      const res=audit(current,{hoursPerDay:$('hours').value,floatDays:$('float').value,durationDays:$('duration').value});
      const s=res.summary;
      state.rows=res.issues;state.linkRows=res.linkIssues;state.columns=auditFields;
      metrics([['Activities',s.activities],['Open activities',s.open],['Completed',s.complete],['Float ≤ 0 (open)',s.critical],['Negative float',s.negativeFloat],['High float',s.highFloat],['High float rate',s.highFloatRate.toFixed(1)+'%'],['Missing predecessors',fmt(s.missingPred)],['Missing successors',fmt(s.missingSucc)],['Mandatory constraint findings',s.mandatory],['Long remaining duration',s.longDuration],['Cycle-blocked activities',s.cycleBlocked],['Missing predecessor rate',pct(s.missingPredRate)],['Missing successor rate',pct(s.missingSuccRate)],['Positive lag links',s.positiveLag],['Negative lag links',s.negativeLag],['Non-FS rate',pct(s.nonFSRate)],['Missing float',s.missingFloat]]);
      $('tableTitle').textContent='Activity findings';
      $('notes').textContent='Thresholds use the selected hours/day, not individual P6 calendars. Most checks cover incomplete activities. External or missing link endpoints are flagged separately. '+(current.hasRelationships?'':'TASKPRED was absent; open-end checks are unavailable. ')+'Cycle-blocked records can include downstream activities. Open-end rates exclude the applicable start/finish milestones; high-float rate uses all open activities; non-FS uses all recorded links (including external endpoints).';
      $('linksPanel').hidden=false;
      $('linksBody').replaceChildren(...state.linkRows.slice(0,100).map(r=>{
        const tr=node('tr','');for(const f of ['predecessor','successor','type','issue'])tr.append(node('td',r[f]));return tr;
      }));
      if(!state.linkRows.length){const tr=node('tr',''),td=node('td','No relationship findings.');td.colSpan=4;tr.append(td);$('linksBody').append(tr);}
      $('linksCount').textContent=state.linkRows.length>100?'Showing first 100 of '+state.linkRows.length+' findings; CSV contains all.':state.linkRows.length+' relationship findings.';
      $('exportLinks').hidden=false;$('exportLinks').disabled=!state.linkRows.length;
    }else{
      if(!state.reference)throw new Error('Select the reference XER file as well.');
      const before=selectProject(state.reference,$('referenceProject').value);
      if(new Set(current.activities.map(a=>a.proj_id)).size>1||new Set(before.activities.map(a=>a.proj_id)).size>1)throw new Error('Select one project in each file before comparing.');
      const activityRows=compare(before,current), rel=compareRelationships(before,current), costs=compareCosts(before,current);
      state.rows=[...activityRows,...rel.rows,...costs.rows].map(r=>({...r,delta:typeof r.before==='number'&&typeof r.after==='number'?Number((r.after-r.before).toFixed(6)):''}));state.columns=compareFields;
      const distinct=kind=>new Set(activityRows.filter(r=>r.change===kind).map(r=>r.code)).size;
      const cards=[['Reference activities',before.activities.length],['Current activities',current.activities.length],['Added activities',distinct('Added')],['Removed activities',distinct('Removed')],['Modified activities',distinct('Modified')],['Activity field changes',activityRows.filter(r=>r.change==='Modified').length],
        ['Links added',rel.available?rel.rows.filter(r=>r.change==='Link added').length:'N/A'],['Links removed',rel.available?rel.rows.filter(r=>r.change==='Link removed').length:'N/A'],['Lag changes',rel.available?rel.rows.filter(r=>r.change==='Lag modified').length:'N/A'],['Cost field changes',costs.available?costs.rows.length:'N/A']];
      if(costs.available && costs.beforeTotals && costs.afterTotals){
        cards.push(['Reference actual cost',money(costs.beforeTotals.actual)],['Current actual cost',money(costs.afterTotals.actual)],['Actual cost change',money(costs.afterTotals.actual-costs.beforeTotals.actual)]);
      }
      metrics(cards);
      const linkNote=rel.available?' Relationship comparison excludes '+rel.skippedExternal+' external endpoint record(s), '+rel.unknownType+' unknown type(s), '+rel.ambiguous+' ambiguous link key(s) and '+rel.unknownLag+' existing links with unknown lag.':' Relationship comparison unavailable: TASKPRED missing in one or both exports.';
      const costNote=costs.available?' Assignment costs use TASKRSRC budget, actual regular + overtime, and remaining cost, rounded to two decimals. '+costs.unknownActivities+' activity pair(s) excluded due to missing or invalid amounts. Check both exports use the same currency and scope. Assignment costs are not certified invoice values.':' Cost comparison unavailable: required TASKRSRC table/columns missing.';
      $('notes').textContent='Activities are matched by activity code. Relationships are matched by predecessor, successor and type. WBS, calendars and resource quantities are not compared.'+linkNote+costNote;
      $('tableTitle').textContent='Schedule, relationship and cost changes';$('linksPanel').hidden=true;
    }
    state.ready=true;$('results').hidden=false;$('export').disabled=!state.rows.length;
    $('search').value='';$('filter').replaceChildren(new Option('All findings',''));
    const f=state.mode==='scorecard'?'verdict':['audit','preflight'].includes(state.mode)?'type':'change';
    for(const v of [...new Set(state.rows.map(r=>r[f]))].sort())$('filter').append(new Option(v,v));
    state.page=0;render();status('Review complete. '+state.rows.length+' finding(s) in the main table.');
  }catch(err){status(err.message,true);clearResults();}
}
function render(){
  if(!state.ready)return;
  const q=$('search').value.toLowerCase().trim(), f=$('filter').value;
  const rows=state.rows.filter(r=>(!f||r[state.mode==='scorecard'?'verdict':['audit','preflight'].includes(state.mode)?'type':'change']===f)&&(!q||Object.values(r).join(' ').toLowerCase().includes(q)));
  const pages=Math.max(1,Math.ceil(rows.length/pageSize));state.page=Math.min(state.page,pages-1);
  const header=node('tr','');state.columns.forEach(c=>header.append(node('th',headings[c]||c)));$('head').replaceChildren(header);
  const body=$('body');body.replaceChildren();
  for(const r of rows.slice(state.page*pageSize,(state.page+1)*pageSize)){
    const tr=node('tr','');
    for(const c of state.columns){
      const td=node('td','');
      if(c==='verdict')td.append(node('span',r[c],'pill '+(r[c]==='Within limit'?'info':r[c]==='Exceeds'?'error':'warning')));else if(c==='severity'||c==='change')td.append(node('span',r[c],'pill '+r[c]));else td.textContent=String(r[c]??(['scorecard','delay'].includes(state.mode)?'N/A':''));
      tr.append(td);
    }
    body.append(tr);
  }
  if(!rows.length){const tr=node('tr',''), td=node('td','No matching findings.');td.colSpan=state.columns.length;tr.append(td);body.append(tr);}
  $('page').textContent=`Page ${state.page+1} of ${pages} · ${rows.length} results`;
  $('prev').disabled=state.page===0;$('next').disabled=state.page+1>=pages;
}
function download(rows,columns,filename){
  const blob=new Blob([toCSV(rows,columns)],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob), a=node('a','');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('run').onclick=run;
$('search').oninput=$('filter').onchange=()=>{state.page=0;render();};
$('prev').onclick=()=>{state.page--;render();};$('next').onclick=()=>{state.page++;render();};
$('export').onclick=()=>download(state.rows,state.columns,state.mode==='delay'?'delay-movement.csv':state.mode==='scorecard'?'health-scorecard.csv':state.mode==='preflight'?'xer-preflight.csv':state.mode==='audit'?'schedule-health.csv':'schedule-comparison.csv');
$('exportLinks').onclick=()=>download(state.linkRows,['predecessor','successor','type','issue'],'relationship-findings.csv');

$('scoreEvidenceExport').onclick=()=>download(scoreEvidence,['type','code','name','project','finding'],'scorecard-flagged-unknown.csv');
