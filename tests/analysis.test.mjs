import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseXER} from '../src/core.mjs';
import {demoXER,updatedDemoXER} from '../src/demo.mjs';
import {parseScheduleDate,buildTimeline,prepareLogicNetwork,analyzeLogicCPM,simulateLogicRisk,buildResourceReport,evaluateDurationScenario} from '../src/analysis.mjs';
const synthetic=(durations,links)=>({hasRelationships:true,
  activities:durations.map((d,i)=>({task_id:String(i),task_code:'A'+i,task_name:'Activity '+i,remain_drtn_hr_cnt:String(d),status_code:'TK_NotStart',task_type:'TT_Task'})),
  relationships:links.map(([p,s,t,l])=>({pred_task_id:String(p),task_id:String(s),pred_type:t,lag_hr_cnt:String(l)}))});
test('date parser handles XER timestamps and rejects impossible dates',()=>{
  assert.equal(parseScheduleDate('2027-02-04 08:30'),Date.UTC(2027,1,4,8,30));
  assert.equal(parseScheduleDate('2024-02-29'),Date.UTC(2024,1,29));
  for(const d of ['2027-02-29','2027-02-31','2027-13-01','2027-01-01 24:00','invalid',''])assert.equal(parseScheduleDate(d),null);
});
test('timeline computes calendar-day variance and matches activity codes',()=>{
  const a=parseXER(demoXER),b=parseXER(updatedDemoXER);b.activities.forEach(x=>x.task_id='new-'+x.task_id);
  const r=buildTimeline(b,a),pipe=r.rows.find(x=>x.code==='A130');
  assert.equal(pipe.startVariance,-6);assert.equal(pipe.finishVariance,5);assert.equal(r.summary.late,1);assert.equal(r.summary.comparable,7);
});
test('actual then early dates take precedence over target fields',()=>{
  const a=parseXER(demoXER);const x=a.activities[2];x.act_start_date='2026-12-07';x.early_end_date='2027-01-27';
  const r=buildTimeline(a).rows.find(x=>x.code==='A120');assert.equal(r.startVariance,1);assert.equal(r.finishVariance,2);
  assert.match(r.currentSource,/act_start_date \/ early_end_date/);
});
test('unmatched activities and invalid dates are not zero variance',()=>{
  const a=parseXER(demoXER),b=parseXER(demoXER);b.activities[2].task_code='NEW';b.activities[3].target_end_date='bad';
  const r=buildTimeline(b,a);
  assert.equal(r.summary.unmatched,1);assert.equal(r.summary.referenceOnly,1);assert.equal(r.rows.find(x=>x.code==='NEW').finishVariance,null);
  assert.equal(r.rows.find(x=>x.code==='A130').finishVariance,null);
});
test('CPM serial and parallel paths produce correct remaining duration and float',()=>{
  const r=analyzeLogicCPM(prepareLogicNetwork(synthetic([10,30,15,5],[[0,1,'PR_FS',0],[0,2,'PR_FS',0],[1,3,'PR_FS',0],[2,3,'PR_FS',0]])));
  assert.equal(r.finish,45);assert.equal(r.rows[2].float,15);assert.equal(r.rows[1].float,0);assert.equal(r.criticalOpen,3);
});
test('CPM supports FS positive and negative lags',()=>{
  const r=analyzeLogicCPM(prepareLogicNetwork(synthetic([10,5,7],[[0,1,'FS',3],[1,2,'FS',-2]])));
  assert.deepEqual(r.rows.map(x=>x.earlyStart),[0,13,16]);assert.equal(r.finish,23);
});
test('CPM supports SS, FF and SF offsets',()=>{
  const ss=analyzeLogicCPM(prepareLogicNetwork(synthetic([10,7],[[0,1,'SS',4]])));
  assert.equal(ss.rows[1].earlyStart,4);assert.equal(ss.finish,11);
  const ff=analyzeLogicCPM(prepareLogicNetwork(synthetic([10,5],[[0,1,'FF',3]])));
  assert.equal(ff.rows[1].earlyStart,8);assert.equal(ff.finish,13);
  const sf=analyzeLogicCPM(prepareLogicNetwork(synthetic([10,4],[[0,1,'SF',8]])));
  assert.equal(sf.rows[1].earlyStart,4);assert.equal(sf.finish,10);
});
test('CPM rejects cycles, unsupported links, unknown durations and missing table',()=>{
  assert.throws(()=>prepareLogicNetwork(synthetic([1,1],[[0,1,'FS',0],[1,0,'FS',0]])),/cycle/);
  assert.throws(()=>prepareLogicNetwork(synthetic([1,1],[[0,1,'X',0]])),/Unsupported/);
  const a=synthetic([1,1],[]);a.activities[0].remain_drtn_hr_cnt='';assert.throws(()=>prepareLogicNetwork(a),/duration/);
  assert.throws(()=>prepareLogicNetwork({...a,hasRelationships:false}),/TASKPRED/);
});
test('CPM completed activities and milestones use zero duration; external links are excluded and counted',()=>{
  const a=synthetic([10,20,30],[[0,1,'FS',0],[1,2,'FS',0],[5,2,'FS',100]]);
  a.activities[0].status_code='TK_Complete';a.activities[2].task_type='TT_FinMile';
  const net=prepareLogicNetwork(a);assert.equal(net.skippedExternal,1);assert.deepEqual(net.durations,[0,20,0]);assert.equal(analyzeLogicCPM(net).finish,20);
});
test('Monte Carlo fixed factors produce point mass, seed-independent results and exact probability',()=>{
  const net=prepareLogicNetwork(synthetic([10,20],[[0,1,'FS',0]]));
  const r=simulateLogicRisk(net,{iterations:100,low:1,mode:1,high:1,targetHours:30});
  assert.equal(r.p10,30);assert.equal(r.p90,30);assert.equal(r.probability,1);assert.equal(r.bins.length,1);assert.equal(r.bins[0].count,100);
});
test('Monte Carlo reproducible seeds, sorted percentiles and conserved histogram count',()=>{
  const net=prepareLogicNetwork(synthetic([10,20],[[0,1,'FS',0]]));
  const a=simulateLogicRisk(net,{iterations:1000,seed:123,targetHours:30}),b=simulateLogicRisk(net,{iterations:1000,seed:123,targetHours:30});
  assert.deepEqual(a,b);assert.ok(a.p10<=a.p50&&a.p50<=a.p80&&a.p80<=a.p90);
  assert.equal(a.bins.reduce((n,x)=>n+x.count,0),1000);assert.ok(a.min>=24&&a.max<=45);assert.ok(a.probability>=0&&a.probability<=1);
});
test('Monte Carlo rejects invalid factors, seed, iterations and target',()=>{
  const n=prepareLogicNetwork(synthetic([10],[]));
  for(const o of [{low:2,mode:1},{iterations:99},{seed:-1},{targetHours:-1}])assert.throws(()=>simulateLogicRisk(n,o));
});
test('resource report separates quantities and matches unique short names across internal IDs',()=>{
  const a=parseXER(demoXER),b=parseXER(updatedDemoXER);
  for(const r of b.resources)r.rsrc_id='new'+r.rsrc_id;for(const r of b.assignments)r.rsrc_id='new'+r.rsrc_id;
  const res=buildResourceReport(b,a);assert.equal(res.rows.length,2);assert.equal(res.matched,2);
  const exc=res.rows.find(r=>r.resource==='EXC');assert.equal(exc.actualQty,550);assert.equal(exc.actualQtyChange,200);assert.equal(exc.actualCostChange,20000);
  const pipe=res.rows.find(r=>r.resource==='PIPE');assert.equal(pipe.plannedQty,800);
});
test('resource report unknown values and role-only assignments are not invented',()=>{
  const a=parseXER(demoXER),b=parseXER(demoXER);b.assignments[0].act_reg_qty='';
  b.assignments.push({...b.assignments[0],rsrc_id:''});const r=buildResourceReport(b,a);
  assert.equal(r.skipped,1);assert.equal(r.rows[0].actualQty,null);assert.equal(r.rows[0].actualQtyChange,null);
  assert.equal(buildResourceReport({...b,hasAssignments:false}).available,false);
});
test('resource report does not match duplicate or absent resource codes',()=>{
  const a=parseXER(demoXER),b=parseXER(demoXER);b.resources[1].rsrc_short_name='EXC';
  const result=buildResourceReport(b,a);assert.equal(result.matched,0);assert.equal(result.rows[0].referenceActualQty,null);
});
test('critical activity delay moves network finish and changed successors',()=>{
  const net=prepareLogicNetwork(synthetic([10,20,5],[[0,1,'FS',0],[1,2,'FS',0]]));
  const r=evaluateDurationScenario(net,'A1',6);
  assert.equal(r.originalDuration,20);assert.equal(r.revisedDuration,26);assert.equal(r.baseFinish,35);assert.equal(r.scenarioFinish,41);
  assert.equal(r.finishImpact,6);assert.equal(r.rows.find(x=>x.code==='A2').finishChange,6);
  assert.deepEqual(net.durations,[10,20,5]);assert.equal(analyzeLogicCPM(net).finish,35);
});
test('noncritical duration increase can be absorbed by float',()=>{
  const net=prepareLogicNetwork(synthetic([20,10,5],[[0,2,'FS',0],[1,2,'FS',0]]));
  const absorbed=evaluateDurationScenario(net,'A1',5);
  assert.equal(absorbed.finishImpact,0);
  const delayed=evaluateDurationScenario(net,'A1',15);
  assert.equal(delayed.finishImpact,5);assert.equal(delayed.criticalEntered,1);assert.equal(delayed.criticalExited,1);
});
test('negative duration recovery can reduce finish but cannot make duration negative',()=>{
  const net=prepareLogicNetwork(synthetic([10,20],[[0,1,'FS',0]]));
  assert.equal(evaluateDurationScenario(net,'A1',-5).finishImpact,-5);
  assert.throws(()=>evaluateDurationScenario(net,'A1',-21),/negative/);
  assert.throws(()=>evaluateDurationScenario(net,'MISSING',1),/unique/);
  net.nodes[0].completed=true;assert.throws(()=>evaluateDurationScenario(net,'A0',1),/incomplete/);
});
