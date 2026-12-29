import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseXER,selectProject} from '../src/core.mjs';
import {demoXER,updatedDemoXER} from '../src/demo.mjs';
import {scheduleScorecard} from '../src/scorecard.mjs';
const demo=()=>parseXER(updatedDemoXER);
const row=(r,type)=>r.rows.find(x=>x.type===type);
test('demo scorecard rates and denominators are independently reproducible',()=>{
  const r=scheduleScorecard(demo());
  assert.equal(r.rows.length,11);
  assert.deepEqual([row(r,'High total float').count,row(r,'High total float').eligible,row(r,'High total float').rate],[1,5,20]);
  assert.equal(row(r,'Long remaining duration').rate,25);
  assert.equal(row(r,'Non-FS relationships').rate,14.285714);
  assert.deepEqual(r.summary,{within:4,exceeds:6,incomplete:0,unavailable:1,notApplicable:0});
});
test('a rate equal to the configured maximum is within limit; stricter threshold exceeds',()=>{
  const a=scheduleScorecard(demo(),{highFloat:20});
  assert.equal(row(a,'High total float').verdict,'Within limit');
  assert.equal(row(scheduleScorecard(demo(),{highFloat:19.9}),'High total float').verdict,'Exceeds');
});
test('hours per day and duration cutoff are configurable',()=>{
  const r=scheduleScorecard(demo(),{hours:12,durationDays:50});
  assert.equal(row(r,'High total float').count,0);assert.equal(row(r,'Long remaining duration').count,0);
});
test('open-end denominators exclude respective milestone and completed records',()=>{
  const r=scheduleScorecard(parseXER(demoXER));
  assert.deepEqual([row(r,'Missing predecessors').count,row(r,'Missing predecessors').eligible],[1,5]);
  assert.deepEqual([row(r,'Missing successors').count,row(r,'Missing successors').eligible],[0,4]);
});
test('missing TASKPRED table is unavailable, not within limit',()=>{
  const d=parseXER(demoXER.split('%T\tTASKPRED')[0]),r=scheduleScorecard(d);
  for(const n of ['Missing predecessors','Missing successors','Positive lag links','Non-FS relationships'])assert.equal(row(r,n).verdict,'Unavailable');
});
test('unknown numeric values and unknown status prevent false passes',()=>{
  const d=demo();d.activities[2].total_float_hr_cnt='';d.activities[3].status_code='UNKNOWN';
  const r=scheduleScorecard(d);assert.equal(row(r,'High total float').verdict,'Incomplete');assert.equal(row(r,'High total float').unknown,2);assert.equal(row(r,'High total float').eligible,3);
  assert.ok(r.evidence.some(x=>x.code==='A120'&&x.finding==='Unknown / incomplete'));
});
test('missing secondary constraint column is unavailable',()=>{
  const d=demo();assert.equal(row(scheduleScorecard(d),'Secondary mandatory constraints').verdict,'Unavailable');
  d.tableFields.TASK.push('cstr_type2');d.activities[2].cstr_type2='CS_MSO';assert.equal(row(scheduleScorecard(d),'Secondary mandatory constraints').count,1);
});
test('zero eligible records are not applicable',()=>{const d=demo();d.activities.forEach(a=>a.status_code='TK_Complete');assert.equal(row(scheduleScorecard(d),'High total float').verdict,'Not applicable');});
test('duplicate and unknown link records are distinguished',()=>{
  const d=demo();d.relationships.push({...d.relationships[0],pred_type:'FS'});d.relationships.push({...d.relationships[1],pred_type:'UNKNOWN'});
  const r=scheduleScorecard(d);const dup=row(r,'Duplicate relationship rows');
  assert.equal(dup.count,1);assert.equal(dup.unknown,1);assert.equal(dup.verdict,'Incomplete');assert.equal(row(r,'Non-FS relationships').unknown,1);
});
test('external ties count as recorded open-end connections but not self ties',()=>{
  const d=parseXER(demoXER);d.relationships.push({pred_task_id:'999',task_id:'6',pred_type:'PR_FS',lag_hr_cnt:'0'});assert.equal(row(scheduleScorecard(d),'Missing predecessors').count,0);
  d.relationships.pop();d.relationships.push({pred_task_id:'6',task_id:'6',pred_type:'PR_FS',lag_hr_cnt:'0'});assert.equal(row(scheduleScorecard(d),'Missing predecessors').count,1);
});
test('malformed table prevents unsupported results',()=>{
  const d=demo();d.parseDiagnostics.push({table:'TASKPRED'});assert.equal(row(scheduleScorecard(d),'Missing predecessors').verdict,'Unavailable');
  d.parseDiagnostics.push({table:'TASK'});assert.throws(()=>scheduleScorecard(d),/preflight/);
});
test('reject ambiguous IDs and more than one project; selected project is accepted',()=>{
  const d=demo();d.activities[0].proj_id='200';assert.throws(()=>scheduleScorecard(d),/one project/);assert.doesNotThrow(()=>scheduleScorecard(selectProject(d,'100')));
  const a=demo();a.activities.push({...a.activities[0]});assert.throws(()=>scheduleScorecard(a),/duplicate/);
});
test('reject invalid thresholds and preserve input',()=>{
  for(const opts of [{hours:0},{open:101},{long:''},{floatDays:-1},{nonFS:'bad'}])assert.throws(()=>scheduleScorecard(demo(),opts),/threshold/);
  const d=demo(),prev=JSON.stringify(d);scheduleScorecard(d);assert.equal(JSON.stringify(d),prev);
});
