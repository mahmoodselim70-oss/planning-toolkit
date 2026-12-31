import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseXER} from '../src/core.mjs';
import {demoXER,updatedDemoXER} from '../src/demo.mjs';
import {analyzeDelayMovement as analyze} from '../src/delay.mjs';
const prev=()=>parseXER(demoXER),cur=()=>parseXER(updatedDemoXER);
const activity=(d,code='A130')=>d.activities.find(a=>a.task_code===code);
const row=(r,code='A130')=>r.rows.find(a=>a.code===code);
test('demo separates target shift from forecast delay and exposes supporting movements',()=>{
  const r=analyze(prev(),cur()),x=row(r);
  assert.equal(x.finishMovementDays,5);assert.equal(x.comparison,'Target only');assert.equal(x.change,'Slipped');
  assert.equal(x.floatMovementHours,8);assert.equal(r.summary.targetSlipped,1);assert.equal(r.summary.forecastSlipped,0);
  const exc=row(r,'A120');assert.equal(exc.remainingMovementHours,-64);assert.equal(exc.progressMovementPP,20);
  assert.equal(r.summary.notComparable,2);
});
test('early finish comparison calculates signed calendar days including partial days',()=>{
  const a=prev(),b=cur();activity(a).early_end_date='2027-03-10 08:00';activity(b).early_end_date='2027-03-12 20:00';
  const x=row(analyze(a,b));assert.equal(x.finishMovementDays,2.5);assert.equal(x.comparison,'Forecast / actual');
  activity(b).early_end_date='2027-03-09 08:00';assert.equal(row(analyze(a,b)).change,'Recovered');
});
test('actual completion replaces earlier forecast only with actual finish evidence',()=>{
  const a=prev(),b=cur(),x=activity(b);activity(a).early_end_date='2027-03-10';x.status_code='TK_Complete';x.act_end_date='2027-03-14';
  assert.equal(row(analyze(a,b)).finishMovementDays,4);
  delete x.act_end_date;assert.equal(row(analyze(a,b)).finishMovementDays,null);assert.equal(row(analyze(a,b)).currentBasis,'Missing actual finish');
});
test('no mixing target dates with forecast or actual dates',()=>{
  const a=prev(),b=cur();activity(b).early_end_date='2027-03-15';const x=row(analyze(a,b));assert.equal(x.finishMovementDays,null);assert.equal(x.change,'Not comparable');
});
test('invalid preferred dates are not replaced by fallback',()=>{
  const a=prev(),b=cur();activity(a).early_end_date='2027-02-30';activity(b).early_end_date='2027-03-15';const x=row(analyze(a,b));assert.equal(x.finishMovementDays,null);assert.match(x.previousBasis,/Invalid/);
});
test('start milestone actual start can be used when actual finish is absent',()=>{
  const a=prev(),b=cur();activity(a,'M100').act_start_date='2026-12-01';activity(b,'M100').act_start_date='2026-12-03';
  const x=row(analyze(a,b),'M100');assert.equal(x.finishMovementDays,2);assert.equal(x.currentBasis,'Actual start milestone');
});
test('added and removed activity codes are distinguished without invented movement',()=>{
  const a=prev(),b=cur();b.activities[3].task_code='NEW';
  const r=analyze(a,b);assert.equal(r.summary.added,1);assert.equal(r.summary.removed,1);assert.equal(row(r).change,'Removed');assert.equal(row(r,'NEW').finishMovementDays,null);
});
test('activity type changes and missing status suppress date movement',()=>{
  const a=prev(),b=cur();activity(b).task_type='TT_FINMILE';assert.equal(row(analyze(a,b)).change,'Not comparable');
  activity(b).task_type='TT_Task';activity(b).status_code='';assert.equal(row(analyze(a,b)).change,'Not comparable');
});
test('missing or out-of-range supporting values remain unknown',()=>{
  const a=prev(),b=cur();activity(b).phys_complete_pct='101';activity(b).remain_drtn_hr_cnt='-5';activity(a).total_float_hr_cnt='';
  const x=row(analyze(a,b));assert.equal(x.progressMovementPP,null);assert.equal(x.remainingMovementHours,null);assert.equal(x.floatMovementHours,null);
});
test('activity code matching survives different database IDs; duplicate codes and multi-project input are rejected',()=>{
  const a=prev(),b=cur();b.activities.forEach(x=>x.task_id='NEW'+x.task_id);assert.equal(row(analyze(a,b)).finishMovementDays,5);
  b.activities[0].proj_id='OTHER';assert.throws(()=>analyze(a,b),/one project/);
  const c=cur();c.activities.push({...c.activities[0]});assert.throws(()=>analyze(a,c),/duplicate/);
});
test('finish milestones are individually identified, not summed into project delay',()=>{
  const a=prev(),b=cur();activity(a,'M190').early_end_date='2027-03-21';activity(b,'M190').early_end_date='2027-03-24';
  const r=analyze(a,b);assert.equal(r.summary.finishMilestones,1);assert.equal(row(r,'M190').milestone,'Finish milestone');assert.equal(row(r,'M190').finishMovementDays,3);
});
test('malformed TASK is rejected and input is unchanged',()=>{
  const a=prev(),b=cur(),before=JSON.stringify([a,b]);analyze(a,b);assert.equal(JSON.stringify([a,b]),before);b.parseDiagnostics.push({table:'TASK'});assert.throws(()=>analyze(a,b),/preflight/);
});
