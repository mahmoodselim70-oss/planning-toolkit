import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseXER, selectProject, audit, compare, compareRelationships, compareCosts, toCSV} from '../src/core.mjs';
import {demoXER, updatedDemoXER} from '../src/demo.mjs';
test('parse demo tables',()=>{const d=parseXER(demoXER);assert.equal(d.activities.length,7);assert.equal(d.projects.length,1);assert.equal(d.relationships.length,6);});
test('reject malformed XER',()=>assert.throws(()=>parseXER('hello'),/No TASK/));
test('audit expected demo findings',()=>{const {summary:s}=audit(parseXER(demoXER));assert.equal(s.open,5);assert.equal(s.highFloat,1);assert.equal(s.highFloatRate,20);assert.equal(s.negativeFloat,1);assert.equal(s.mandatory,1);assert.equal(s.longDuration,1);assert.equal(s.missingPred,1);assert.equal(s.missingSucc,0);assert.equal(s.cycleBlocked,0);});
test('threshold conversion',()=>{assert.equal(audit(parseXER(demoXER),{hoursPerDay:12}).summary.highFloat,0);});
test('missing TASKPRED does not imply zero open ends',()=>{const d=parseXER(demoXER.split('%T\tTASKPRED')[0]);assert.equal(audit(d).summary.missingPred,null);});
test('detect cycle and external endpoint',()=>{const d=parseXER(demoXER);d.relationships.push({pred_task_id:'7',task_id:'3',pred_type:'PR_FS'},{pred_task_id:'999',task_id:'6',pred_type:'PR_FS'});const r=audit(d);assert.equal(r.summary.cycleBlocked,4);assert.ok(r.linkIssues.some(x=>x.issue.includes('outside')));});
test('comparison matches code, not internal ID',()=>{const a=parseXER(demoXER),b=parseXER(updatedDemoXER);b.activities.forEach(r=>r.task_id='new'+r.task_id);const rows=compare(a,b);assert.equal(rows.length,5);assert.ok(rows.some(r=>r.code==='A120'&&r.field==='Physical progress (%)'&&r.after===55));});
test('added and removed activity',()=>{const a=parseXER(demoXER),b=parseXER(demoXER);b.activities.pop();b.activities.push({...b.activities[0],task_code:'NEW'});const rows=compare(a,b);assert.ok(rows.some(r=>r.change==='Added'));assert.ok(rows.some(r=>r.change==='Removed'));});
test('duplicate codes rejected',()=>{const d=parseXER(demoXER);d.activities.push(d.activities[0]);assert.throws(()=>compare(d,d),/duplicate/);});
test('project selection retains recorded external ties',()=>{const d=parseXER(demoXER);d.activities[0].proj_id='200';assert.equal(selectProject(d,'100').activities.length,6);assert.equal(selectProject(d,'100').relationships.length,6);});
test('CSV quotes and guards formula-like text',()=>{const csv=toCSV([{x:'=1+1',y:'a,"b"'}],['x','y']);assert.ok(csv.includes('"\'=1+1"'));assert.ok(csv.includes('"a,""b"""'));});
test('advanced audit rates have explicit denominators',()=>{
  const r=audit(parseXER(demoXER)).summary;
  assert.equal(r.predEligible,5);
  assert.equal(r.succEligible,4);
  assert.equal(r.missingPredRate,20);
  assert.equal(r.missingSuccRate,0);
  assert.equal(r.nonFSRate,0);
  const updated=audit(parseXER(updatedDemoXER)).summary;
  assert.equal(updated.positiveLag,1);
  assert.equal(updated.nonFS,1);
  assert.equal(updated.missingPred,0);
});
test('relationship comparison detects added links and lag changes',()=>{
  const a=parseXER(demoXER), b=parseXER(updatedDemoXER);
  const r=compareRelationships(a,b);
  assert.equal(r.available,true);
  assert.equal(r.rows.length,2);
  assert.ok(r.rows.some(x=>x.code==='A120 → A130'&&x.change==='Lag modified'&&x.before===0&&x.after===8));
  assert.ok(r.rows.some(x=>x.code==='A120 → A150'&&x.change==='Link added'));
});
test('relationship comparison survives changed internal database IDs',()=>{
  const a=parseXER(demoXER), b=parseXER(demoXER);
  b.activities.forEach(x=>x.task_id='new-'+x.task_id);
  b.relationships.forEach(x=>{x.task_id='new-'+x.task_id;x.pred_task_id='new-'+x.pred_task_id;});
  assert.equal(compareRelationships(a,b).rows.length,0);
});
test('removed link and changed type are accurately reported',()=>{
  const a=parseXER(demoXER),b=parseXER(demoXER);
  b.relationships[0].pred_type='PR_SS';b.relationships.pop();
  const r=compareRelationships(a,b);
  assert.equal(r.rows.filter(x=>x.change==='Link removed').length,2);
  assert.equal(r.rows.filter(x=>x.change==='Link added').length,1);
});
test('external and duplicate ties do not produce guessed differences',()=>{
  const a=parseXER(demoXER),b=parseXER(demoXER);
  b.relationships.push({...b.relationships[0]},{task_id:'3',pred_task_id:'outside',pred_type:'PR_FS',lag_hr_cnt:'0'});
  const r=compareRelationships(a,b);
  assert.equal(r.rows.length,0);assert.equal(r.ambiguous,1);assert.equal(r.skippedExternal,1);
});
test('missing relationship table is unavailable, not empty',()=>{
  const a=parseXER(demoXER),b={...a,hasRelationships:false};
  assert.equal(compareRelationships(a,b).available,false);
});
test('assignment comparison totals actual and remaining changes',()=>{
  const a=parseXER(demoXER),b=parseXER(updatedDemoXER);
  const r=compareCosts(a,b);
  assert.equal(r.rows.length,2);assert.equal(r.beforeTotals.actual,35000);assert.equal(r.afterTotals.actual,55000);
  assert.ok(r.rows.some(x=>x.code==='A120'&&x.field==='Assignment remaining cost'&&x.after===45000));
  assert.equal(r.beforeTotals.budget,340000);
});
test('multiple assignment rows aggregate regular and overtime actual costs',()=>{
  const a=parseXER(demoXER),b=parseXER(demoXER);
  b.assignments.push({...b.assignments[0],target_cost:'100',act_reg_cost:'20',act_ot_cost:'5',remain_cost:'75'});
  const r=compareCosts(a,b);assert.equal(r.afterTotals.actual,35025);assert.equal(r.afterTotals.budget,340100);
});
test('unknown assignment amounts are not silently treated as zero',()=>{
  const a=parseXER(demoXER),b=parseXER(demoXER);b.assignments[0].act_reg_cost='';
  const r=compareCosts(a,b);assert.equal(r.unknownActivities,1);
  assert.equal(r.afterTotals,null);assert.equal(r.rows.length,0);
});
test('missing assignment table or required columns makes comparison unavailable',()=>{
  const a=parseXER(demoXER);
  assert.equal(compareCosts(a,{...a,hasAssignments:false}).available,false);
  assert.equal(compareCosts(a,{...a,assignmentFields:['task_id']}).available,false);
});
test('assignment comparison handles added and removed records without mixing units',()=>{
  const a=parseXER(demoXER),b=parseXER(demoXER);b.assignments.pop();
  const r=compareCosts(a,b);assert.equal(r.afterTotals.budget,100000);assert.ok(r.rows.some(x=>x.code==='A130'&&x.after===0));
});
test('project selection filters assignment rows',()=>{
  const d=parseXER(demoXER);d.activities.find(x=>x.task_id==='3').proj_id='200';
  assert.equal(selectProject(d,'100').assignments.length,1);
});
