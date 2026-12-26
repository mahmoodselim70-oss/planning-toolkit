/** Independent schedule review models: date variance, logic-only CPM, and risk. */
const analysisText=v=>String(v??'').trim();
const analysisNum=v=>analysisText(v)!==''&&Number.isFinite(Number(v))?Number(v):null;
const analysisCode=a=>analysisText(a.task_code)||analysisText(a.task_id);
const analysisStatus=a=>analysisText(a.status_code).toUpperCase();
const analysisMilestone=a=>['TT_MILE','TT_FINMILE'].includes(analysisText(a.task_type).toUpperCase());
const analysisDay=86400000;
export function parseScheduleDate(value){
  const m=/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(analysisText(value));
  if(!m)return null;
  const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]),h=Number(m[4]||0),mi=Number(m[5]||0),s=Number(m[6]||0);
  if(y<1900||mo<1||mo>12||d<1||d>31||h>23||mi>59||s>59)return null;
  const ts=Date.UTC(y,mo-1,d,h,mi,s),date=new Date(ts);
  return date.getUTCFullYear()===y&&date.getUTCMonth()===mo-1&&date.getUTCDate()===d?ts:null;
}
export function dateLabel(ts){return ts===null||ts===undefined?'':new Date(ts).toISOString().slice(0,10);}
function datePair(a,startFields,endFields){
  const pick=fields=>fields.map(f=>[f,parseScheduleDate(a[f])]).find(([,d])=>d!==null)||['',null];
  const [startSource,start]=pick(startFields),[endSource,end]=pick(endFields);
  if(start===null||end===null||end<start)return {start:null,end:null,source:'Incomplete or invalid dates'};
  return {start,end,source:startSource+' / '+endSource};
}
export function buildTimeline(current,reference=null){
  const indexed=new Map();const seen=new Set();
  if(reference)for(const a of reference.activities){
    const code=analysisCode(a);
    if(indexed.has(code))throw new Error('Reference contains duplicate activity code '+code+'. Select one project.');
    indexed.set(code,a);
  }
  const rows=current.activities.map(a=>{
    const code=analysisCode(a);
    if(seen.has(code))throw new Error('Current export contains duplicate activity code '+code+'. Select one project.');
    seen.add(code);
    const ref=reference?indexed.get(code):a;
    const baseline=ref?datePair(ref,['target_start_date'],['target_end_date']):{start:null,end:null,source:'No matching reference activity'};
    const currentPair=datePair(a,['act_start_date','early_start_date','target_start_date'],['act_end_date','early_end_date','target_end_date']);
    return {code,name:analysisText(a.task_name),status:analysisStatus(a).replace(/^TK_/,''),milestone:analysisMilestone(a),
      baselineStart:baseline.start,baselineFinish:baseline.end,currentStart:currentPair.start,currentFinish:currentPair.end,
      currentSource:currentPair.source,hasMatch:!!ref,startVariance:baseline.start!==null&&currentPair.start!==null?(currentPair.start-baseline.start)/analysisDay:null,
      finishVariance:baseline.end!==null&&currentPair.end!==null?(currentPair.end-baseline.end)/analysisDay:null};
  });
  const valid=rows.filter(r=>r.finishVariance!==null),dates=rows.flatMap(r=>[r.baselineStart,r.baselineFinish,r.currentStart,r.currentFinish]).filter(n=>n!==null);
  let min=null,max=null;for(const d of dates){min=min===null?d:Math.min(min,d);max=max===null?d:Math.max(max,d);}
  let baselineMax=null,currentMax=null;for(const r of valid){baselineMax=baselineMax===null?r.baselineFinish:Math.max(baselineMax,r.baselineFinish);currentMax=currentMax===null?r.currentFinish:Math.max(currentMax,r.currentFinish);}
  return {rows,min,max,summary:{activities:rows.length,comparable:valid.length,late:valid.filter(r=>r.finishVariance>0).length,
    early:valid.filter(r=>r.finishVariance<0).length,unchanged:valid.filter(r=>r.finishVariance===0).length,
    unmatched:reference?rows.filter(r=>!r.hasMatch).length:0,referenceOnly:reference?[...indexed.keys()].filter(k=>!seen.has(k)).length:0,
    invalidDates:rows.filter(r=>r.currentStart===null||r.baselineStart===null).length,
    matchedLatestFinishVariance:valid.length?(currentMax-baselineMax)/analysisDay:null}};
}
function networkOffset(edge,durations){
  const p=durations[edge.p],s=durations[edge.s];
  if(edge.type==='FS')return p+edge.lag;
  if(edge.type==='SS')return edge.lag;
  if(edge.type==='FF')return p-s+edge.lag;
  return -s+edge.lag; // SF
}
export function prepareLogicNetwork(data){
  if(!data.hasRelationships)throw new Error('TASKPRED is missing; logic analysis is unavailable.');
  const activities=data.activities,ids=new Map(),durations=[],nodes=[];
  if(!activities.length)throw new Error('No activities selected.');
  for(let i=0;i<activities.length;i++){
    const a=activities[i],id=analysisText(a.task_id);
    if(!id||ids.has(id))throw new Error('Missing or duplicate activity ID in selected network.');
    ids.set(id,i);
    const raw=analysisNum(a.remain_drtn_hr_cnt),completed=['TK_COMPLETE','COMPLETE','COMPLETED'].includes(analysisStatus(a));
    const d=completed||analysisMilestone(a)?0:raw;
    if(d===null||d<0)throw new Error('Invalid remaining duration for '+analysisCode(a)+'.');
    durations.push(d);nodes.push({code:analysisCode(a),name:analysisText(a.task_name),duration:d,completed,milestone:analysisMilestone(a)});
  }
  const outgoing=nodes.map(()=>[]),indegree=new Int32Array(nodes.length);let skippedExternal=0,duplicates=0;
  const seen=new Set();
  for(const r of data.relationships){
    const p=ids.get(analysisText(r.pred_task_id)),s=ids.get(analysisText(r.task_id));
    if(p===undefined||s===undefined){skippedExternal++;continue;}
    const type=analysisText(r.pred_type).toUpperCase().replace(/^PR_/,'');
    if(!['FS','SS','FF','SF'].includes(type))throw new Error('Unsupported relationship type on '+nodes[p].code+' → '+nodes[s].code+'.');
    const lag=analysisNum(r.lag_hr_cnt);
    if(lag===null)throw new Error('Unknown lag on '+nodes[p].code+' → '+nodes[s].code+'.');
    const k=JSON.stringify([p,s,type,lag]);
    if(seen.has(k)){duplicates++;continue;}seen.add(k);
    outgoing[p].push({p,s,type,lag});indegree[s]++;
  }
  const order=[];for(let i=0;i<nodes.length;i++)if(indegree[i]===0)order.push(i);
  for(let k=0;k<order.length;k++)for(const e of outgoing[order[k]])if(--indegree[e.s]===0)order.push(e.s);
  if(order.length!==nodes.length)throw new Error('Directed cycle detected. Resolve network loops before logic analysis.');
  return {nodes,durations,outgoing,order,edgeCount:seen.size,skippedExternal,duplicates};
}
function networkForward(net,durations){
  const starts=new Float64Array(net.nodes.length);let finish=0;
  for(const p of net.order){
    finish=Math.max(finish,starts[p]+durations[p]);
    for(const e of net.outgoing[p])starts[e.s]=Math.max(starts[e.s],starts[p]+networkOffset(e,durations));
  }
  if(!Number.isFinite(finish))throw new Error('Logic duration exceeds supported numeric range.');
  return {starts,finish};
}
export function analyzeLogicCPM(net){
  const {durations}=net,{starts,finish}=networkForward(net,durations),late=Float64Array.from(durations,d=>finish-d);
  for(let k=net.order.length-1;k>=0;k--){
    const p=net.order[k];for(const e of net.outgoing[p])late[p]=Math.min(late[p],late[e.s]-networkOffset(e,durations));
  }
  const rows=net.nodes.map((n,i)=>{
    const raw=late[i]-starts[i],float=Math.abs(raw)<1e-7?0:raw;
    return {...n,earlyStart:starts[i],earlyFinish:starts[i]+durations[i],lateStart:late[i],lateFinish:late[i]+durations[i],float,critical:float===0};
  });
  return {finish,rows,criticalOpen:rows.filter(r=>r.critical&&!r.completed).length,skippedExternal:net.skippedExternal,duplicates:net.duplicates};
}
function seededRandom(seed){
  let a=seed>>>0;
  return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
}
function triangularSample(a,m,b,rng){
  if(a===b)return a;
  const u=rng(),pivot=(m-a)/(b-a);
  return u<pivot?a+Math.sqrt(u*(b-a)*(m-a)):b-Math.sqrt((1-u)*(b-a)*(b-m));
}
export function simulateLogicRisk(net,options={}){
  const iterations=Number(options.iterations??1000),low=Number(options.low??0.8),mode=Number(options.mode??1),high=Number(options.high??1.5),seed=Number(options.seed??42);
  if(!Number.isInteger(iterations)||iterations<100||iterations>10000)throw new Error('Iterations must be an integer from 100 to 10,000.');
  if(![low,mode,high].every(Number.isFinite)||low<0||low>mode||mode>high||high>10)throw new Error('Use 0 ≤ optimistic ≤ most likely ≤ pessimistic ≤ 10.');
  if(!Number.isInteger(seed)||seed<0||seed>4294967295)throw new Error('Seed must be an integer from 0 to 4294967295.');
  if(iterations*(net.nodes.length+net.edgeCount)>2e7)throw new Error('This network is too large for the selected simulation count. Reduce iterations or select a smaller project.');
  const target=options.targetHours===null||options.targetHours===undefined?null:Number(options.targetHours);
  if(target!==null&&(!Number.isFinite(target)||target<0))throw new Error('Target duration must be nonnegative.');
  const rng=seededRandom(seed),samples=[];
  let sum=0,met=0;
  for(let i=0;i<iterations;i++){
    const d=net.durations.map(v=>v===0?0:v*triangularSample(low,mode,high,rng));
    const finish=networkForward(net,d).finish;samples.push(finish);sum+=finish;if(target!==null&&finish<=target)met++;
  }
  samples.sort((a,b)=>a-b);
  const percentile=p=>{const i=(samples.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return samples[lo]+(samples[hi]-samples[lo])*(i-lo);};
  const min=samples[0],max=samples.at(-1),bins=[];
  if(max===min)bins.push({from:min,to:max,count:iterations});
  else{
    const span=(max-min)/12;
    for(let k=0;k<12;k++)bins.push({from:min+k*span,to:k===11?max:min+(k+1)*span,count:0});
    for(const s of samples)bins[Math.min(11,Math.floor((s-min)/span))].count++;
  }
  return {iterations,seed,mean:sum/iterations,p10:percentile(.1),p50:percentile(.5),p80:percentile(.8),p90:percentile(.9),min,max,bins,
    targetHours:target,probability:target===null?null:met/iterations,deterministic:networkForward(net,net.durations).finish};
}
const resourceFields=[
  ['plannedQty',['target_qty']],['actualQty',['act_reg_qty','act_ot_qty']],['remainingQty',['remain_qty']],
  ['budgetCost',['target_cost']],['actualCost',['act_reg_cost','act_ot_cost']],['remainingCost',['remain_cost']]
];
function resourceGroups(data){
  if(!data.hasAssignments||!data.assignmentFields?.includes('rsrc_id'))return {available:false,rows:[],skipped:0};
  const metadata=new Map((data.resources||[]).map(r=>[analysisText(r.rsrc_id),r]));
  const codeCounts=new Map();
  for(const r of metadata.values()){const c=analysisText(r.rsrc_short_name);if(c)codeCounts.set(c,(codeCounts.get(c)||0)+1);}
  const groups=new Map();let skipped=0;
  for(const a of data.assignments||[]){
    const rid=analysisText(a.rsrc_id);if(!rid){skipped++;continue;}
    const meta=metadata.get(rid),code=analysisText(meta?.rsrc_short_name);
    if(!groups.has(rid)){
      const row={resource:code||rid,name:analysisText(meta?.rsrc_name),type:analysisText(meta?.rsrc_type),stable:!!code&&codeCounts.get(code)===1,assignments:0};
      for(const [field,cols] of resourceFields)row[field]=cols.every(c=>data.assignmentFields.includes(c))?0:null;
      groups.set(rid,row);
    }
    const row=groups.get(rid);row.assignments++;
    for(const [field,cols] of resourceFields){
      if(row[field]===null)continue;
      const values=cols.map(c=>analysisNum(a[c]));
      if(values.some(x=>x===null))row[field]=null;else row[field]+=values.reduce((s,v)=>s+v,0);
    }
  }
  return {available:true,rows:[...groups.values()],skipped};
}
export function buildResourceReport(current,reference=null){
  const a=resourceGroups(current),b=reference?resourceGroups(reference):null;
  if(!a.available)return {...a,referenceAvailable:false,matched:0};
  const byCode=new Map((b?.rows||[]).filter(r=>r.stable).map(r=>[r.resource,r]));
  const rows=a.rows.map(r=>{
    const before=r.stable?byCode.get(r.resource):null;
    return {...r,referenceActualQty:before?.actualQty??null,actualQtyChange:r.actualQty!==null&&before?.actualQty!=null?r.actualQty-before.actualQty:null,
      referenceActualCost:before?.actualCost??null,actualCostChange:r.actualCost!==null&&before?.actualCost!=null?r.actualCost-before.actualCost:null,matched:!!before};
  });
  return {...a,rows,referenceAvailable:!!b?.available,matched:rows.filter(r=>r.matched).length};
}

/** Prospective single-activity duration scenario using the same simplified network. */
export function evaluateDurationScenario(net,activityCode,deltaHours){
  const indices=net.nodes.map((n,i)=>n.code===activityCode?i:-1).filter(i=>i>=0);
  if(indices.length!==1)throw new Error('Select a unique activity code.');
  const index=indices[0],activity=net.nodes[index],delta=Number(deltaHours);
  if(!Number.isFinite(delta)||Math.abs(delta)>1e9)throw new Error('Enter a finite duration adjustment within ±1 billion hours.');
  if(activity.completed||activity.milestone)throw new Error('Choose an incomplete, non-milestone activity.');
  const revised=net.durations[index]+delta;
  if(revised<0)throw new Error('Scenario duration cannot be negative.');
  const base=analyzeLogicCPM(net);
  const changed={...net,durations:net.durations.map((d,i)=>i===index?revised:d),nodes:net.nodes.map((n,i)=>i===index?{...n,duration:revised}:n)};
  const scenario=analyzeLogicCPM(changed);
  const rows=base.rows.map((r,i)=>{
    const n=scenario.rows[i];
    return {code:r.code,name:r.name,baseDuration:r.duration,scenarioDuration:n.duration,
      baseEarlyStart:r.earlyStart,scenarioEarlyStart:n.earlyStart,startChange:n.earlyStart-r.earlyStart,
      baseEarlyFinish:r.earlyFinish,scenarioEarlyFinish:n.earlyFinish,finishChange:n.earlyFinish-r.earlyFinish,
      baseFloat:r.float,scenarioFloat:n.float,floatChange:n.float-r.float,baseCritical:r.critical,scenarioCritical:n.critical};
  }).filter(r=>r.baseDuration!==r.scenarioDuration||Math.abs(r.startChange)>1e-7||Math.abs(r.finishChange)>1e-7||Math.abs(r.floatChange)>1e-7||r.baseCritical!==r.scenarioCritical);
  return {activity:activityCode,originalDuration:net.durations[index],revisedDuration:revised,baseFinish:base.finish,scenarioFinish:scenario.finish,
    finishImpact:scenario.finish-base.finish,affected:rows.length,criticalEntered:rows.filter(r=>!r.baseCritical&&r.scenarioCritical).length,
    criticalExited:rows.filter(r=>r.baseCritical&&!r.scenarioCritical).length,rows};
}
