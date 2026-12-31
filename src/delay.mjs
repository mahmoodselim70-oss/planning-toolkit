import {parseScheduleDate} from './analysis.mjs';
const dText=v=>String(v??'').trim();
const dNumber=v=>dText(v)&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(dText(v))&&Number.isFinite(Number(v))?Number(v):null;
const dStatus=a=>{const s=dText(a.status_code).toUpperCase();return ['TK_COMPLETE','COMPLETE','COMPLETED'].includes(s)?'Completed':['TK_ACTIVE','ACTIVE'].includes(s)?'Active':['TK_NOTSTART','NOTSTART','NOT STARTED'].includes(s)?'Not started':'Unknown';};
const dMilestone=a=>['TT_MILE','TT_FINMILE'].includes(dText(a.task_type).toUpperCase());
const dRound=n=>Number(n.toFixed(6));
const dBound=(v,min=-Infinity,max=Infinity)=>{const n=dNumber(v);return n===null||n<min||n>max?null:n;};
const dDelta=(a,b,min=-Infinity,max=Infinity)=>{const x=dBound(a,min,max),y=dBound(b,min,max);return x===null||y===null||!Number.isFinite(y-x)?null:dRound(y-x);};
function dFinish(a){
  if(!a)return {value:'',time:null,basis:'Absent',kind:''};
  const s=dStatus(a),start=dText(a.task_type).toUpperCase()==='TT_MILE';
  // Never substitute a forecast for a completed activity's missing actual finish.
  const candidates=s==='Completed'?['act_end_date',...(start?['act_start_date']:[])]:s==='Active'||s==='Not started'?['early_end_date','target_end_date']:[];
  for(const f of candidates){
    const raw=dText(a[f]);
    if(!raw)continue;
    const time=parseScheduleDate(raw);
    return {value:raw,time,basis:time===null?'Invalid '+f:f==='target_end_date'?'Target finish':f==='early_end_date'?'Early finish':start&&f==='act_start_date'?'Actual start milestone':'Actual finish',kind:f==='target_end_date'?'target':'forecast/actual'};
  }
  return {value:'',time:null,basis:s==='Unknown'?'Unknown status':s==='Completed'?'Missing actual finish':'Missing finish fields',kind:''};
}
function dIndex(data,label){
  const a=data?.activities||[],index=new Map();
  if(!a.length)throw new Error(label+' contains no selected activities.');
  if(new Set(a.map(x=>dText(x.proj_id))).size>1)throw new Error('Select one project in each file.');
  if((data.parseDiagnostics||[]).some(x=>x.table==='TASK'))throw new Error(label+' has malformed TASK data; run XER preflight.');
  for(const row of a){const code=dText(row.task_code);if(!code||index.has(code))throw new Error(label+' has missing or duplicate activity codes; run XER preflight.');index.set(code,row);}
  return index;
}
/** Observed date movement between two exports. No causal or contractual attribution. */
export function analyzeDelayMovement(previous,current){
  const p=dIndex(previous,'Previous update'),c=dIndex(current,'Current update'),rows=[];
  for(const code of new Set([...p.keys(),...c.keys()])){
    const a=p.get(code),b=c.get(code),x=dFinish(a),y=dFinish(b);
    const milestone=dMilestone(b||a),completion=dText((b||a).task_type).toUpperCase()==='TT_FINMILE';
    const kind=x.kind&&x.kind===y.kind?x.kind:'';
    const sameType=a&&b&&!!dText(a.task_type)&&dText(a.task_type).toUpperCase()===dText(b.task_type).toUpperCase();
    const delta=a&&b&&sameType&&kind&&x.time!==null&&y.time!==null?dRound((y.time-x.time)/86400000):null;
    const change=!a?'Added':!b?'Removed':delta===null?'Not comparable':delta>0?'Slipped':delta<0?'Recovered':'No movement';
    const note=change==='Added'||change==='Removed'?'Activity code absent in one export':!sameType?'Activity type changed or unavailable':delta===null?(x.time!==null&&y.time!==null?'Target and forecast/actual dates are not comparable':'Required finish/status is missing or invalid'):kind==='target'?'Target-date movement only; not forecast delay':'Observed forecast/actual finish movement; not causal attribution';
    rows.push({code,name:dText((b||a).task_name),milestone:completion?'Finish milestone':milestone?'Start milestone':'Activity',change,comparison:delta===null?'':kind==='target'?'Target only':'Forecast / actual',
      previousStatus:a?dStatus(a):'',currentStatus:b?dStatus(b):'',previousFinish:x.value,currentFinish:y.value,previousBasis:x.basis,currentBasis:y.basis,finishMovementDays:delta,
      previousFloatHours:dNumber(a?.total_float_hr_cnt),currentFloatHours:dNumber(b?.total_float_hr_cnt),floatMovementHours:dDelta(a?.total_float_hr_cnt,b?.total_float_hr_cnt),
      previousRemainingHours:dBound(a?.remain_drtn_hr_cnt,0),currentRemainingHours:dBound(b?.remain_drtn_hr_cnt,0),remainingMovementHours:dDelta(a?.remain_drtn_hr_cnt,b?.remain_drtn_hr_cnt,0),
      previousPhysicalPct:dBound(a?.phys_complete_pct,0,100),currentPhysicalPct:dBound(b?.phys_complete_pct,0,100),progressMovementPP:dDelta(a?.phys_complete_pct,b?.phys_complete_pct,0,100),note});
  }
  rows.sort((a,b)=>(b.finishMovementDays??-Infinity)-(a.finishMovementDays??-Infinity)||a.code.localeCompare(b.code,undefined,{numeric:true}));
  const summary={matched:rows.filter(r=>!['Added','Removed'].includes(r.change)).length,forecastSlipped:0,forecastRecovered:0,targetSlipped:0,targetRecovered:0,noMovement:0,notComparable:0,added:0,removed:0,finishMilestones:0};
  for(const r of rows){if(r.milestone==='Finish milestone')summary.finishMilestones++;if(r.change==='Slipped')summary[r.comparison==='Target only'?'targetSlipped':'forecastSlipped']++;else if(r.change==='Recovered')summary[r.comparison==='Target only'?'targetRecovered':'forecastRecovered']++;else if(r.change==='No movement')summary.noMovement++;else if(r.change==='Not comparable')summary.notComparable++;else if(r.change==='Added')summary.added++;else if(r.change==='Removed')summary.removed++;}
  return {rows,summary};
}
