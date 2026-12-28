import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseXER,selectProject} from '../src/core.mjs';
import {demoXER,updatedDemoXER} from '../src/demo.mjs';
import {reconcileActivityResources as reconcile,preserveReconciliationOrphans} from '../src/reconcile.mjs';
const sample=()=>parseXER(demoXER);
const updated=()=>parseXER(updatedDemoXER);
const exc=r=>r.rows.find(x=>x.resourceCode==='EXC');
test('monthly reconciliation reports the actual quantity and cost movement in the fictional XER pair',()=>{
  const r=reconcile(sample(),updated()),x=exc(r);
  assert.equal(r.available,true);
  assert.deepEqual([x.actualQtyBefore,x.actualQtyAfter,x.actualQtyDelta],[350,550,200]);
  assert.deepEqual([x.actualCostBefore,x.actualCostAfter,x.actualCostDelta],[35000,55000,20000]);
  assert.equal(x.remainingQtyDelta,-200);assert.equal(x.plannedQtyDelta,0);assert.equal(x.budgetCostDelta,0);
  assert.equal(r.summary.Modified,1);assert.equal(r.summary.Unchanged,1);assert.equal(r.summary.incomplete,0);
});
test('stable codes match after both activity and resource internal IDs change',()=>{
  const b=updated();
  for(const t of b.activities)t.task_id='new-'+t.task_id;
  for(const r of b.resources)r.rsrc_id='new-'+r.rsrc_id;
  for(const a of b.assignments){a.task_id='new-'+a.task_id;a.rsrc_id='new-'+a.rsrc_id;}
  assert.equal(exc(reconcile(sample(),b)).actualQtyDelta,200);
  assert.equal(reconcile(sample(),b).summary.Added,0);
});
test('multiple assignment records for one stable pair are summed, including overtime',()=>{
  const a=sample(),b=sample(),row=b.assignments[0];
  b.assignments.push({...row,act_reg_qty:'20',act_ot_qty:'5',act_reg_cost:'2000',act_ot_cost:'250'});
  const x=exc(reconcile(a,b));
  assert.equal(x.referenceCount,1);assert.equal(x.currentCount,2);assert.equal(x.actualQtyDelta,25);assert.equal(x.actualCostDelta,2250);
  assert.match(x.notes,/record count/);
});
test('missing amount is unknown, not zero, while other metrics still compare',()=>{
  const b=updated();b.assignments[0].act_ot_qty='';
  const x=exc(reconcile(sample(),b));
  assert.equal(x.actualQtyBefore,350);assert.equal(x.actualQtyAfter,null);assert.equal(x.actualQtyDelta,null);
  assert.equal(x.actualCostDelta,20000);assert.equal(x.status,'Modified');assert.equal(x.incomplete,true);
});
test('missing field in table schema makes only its measure unavailable',()=>{
  const b=sample();b.assignmentFields=b.assignmentFields.filter(s=>s!=='act_ot_cost');
  const x=exc(reconcile(sample(),b));
  assert.equal(x.actualCostDelta,null);assert.equal(x.actualQtyDelta,0);assert.equal(x.status,'Unverified');
});
test('new and removed pairs use zero only for reliably absent assignments',()=>{
  const a=sample(),b=sample();
  a.assignments.splice(0,1);b.assignments.splice(1,1);
  const r=reconcile(a,b),x=exc(r),p=r.rows.find(x=>x.resourceCode==='PIPE');
  assert.equal(x.status,'Added');assert.equal(x.actualQtyBefore,0);assert.equal(x.actualQtyDelta,350);
  assert.equal(p.status,'Removed');assert.equal(p.plannedQtyAfter,0);assert.equal(p.plannedQtyDelta,-800);
});
test('unresolved resource assignment does not fabricate a removal or partial total',()=>{
  const b=sample();b.assignments[0].rsrc_id='missing';
  const r=reconcile(sample(),b),x=exc(r);
  assert.equal(x.status,'Unverified');assert.equal(x.currentCount,null);assert.equal(x.actualQtyAfter,null);assert.equal(x.actualQtyDelta,null);
  assert.equal(r.summary.Removed,0);assert.equal(r.summary.excludedCurrent,1);assert.match(r.diagnostics[0].reason,/Resource/);
  assert.equal(r.rows.find(x=>x.resourceCode==='PIPE').status,'Unchanged');
});
test('duplicate stable resource codes are excluded and recorded',()=>{
  const b=updated();b.resources.push({...b.resources[0],rsrc_id:'other'});
  const r=reconcile(sample(),b);assert.equal(exc(r).status,'Unverified');assert.equal(exc(r).actualQtyDelta,null);
  assert.ok(r.diagnostics.some(x=>x.reason==='Resource: Duplicate stable code'));
});
test('duplicate activity codes do not result in false added or removed pairs',()=>{
  const b=updated();const t=b.activities.find(t=>t.task_id===b.assignments[0].task_id);b.activities.push({...t,task_id:'duplicate'});
  const r=reconcile(sample(),b);assert.equal(exc(r).status,'Unverified');
  assert.ok(r.diagnostics.some(x=>x.reason==='Activity: Duplicate stable code'));
});
test('duplicate activity ID may point at another activity; conservative suppression',()=>{
  const b=updated();const t=b.activities.find(t=>t.task_id===b.assignments[0].task_id);b.activities.push({...t,task_code:'other'});
  const r=reconcile(sample(),b);assert.equal(r.summary.Unverified,2);assert.ok(r.rows.every(x=>x.currentCount===null));
});
test('unknown TASK identity does not silently produce complete totals',()=>{
  const b=updated();b.assignments.push({...b.assignments[0],task_id:'missing'});
  const r=reconcile(sample(),b);assert.equal(r.summary.Unverified,2);assert.equal(r.summary.excludedCurrent,1);
});
test('changed resource type withholds quantities but permits cost comparison',()=>{
  const b=updated();b.resources[0].rsrc_type='RT_Mat';
  const x=exc(reconcile(sample(),b));
  assert.equal(x.actualQtyDelta,null);assert.equal(x.actualCostDelta,20000);assert.match(x.notes,/Resource type changed/);
});
test('decreases and negative corrections remain signed; decimal roundoff is bounded',()=>{
  const b=sample();b.assignments[0].act_reg_qty='349.9';b.assignments[0].act_reg_cost='34999.5';
  const r=reconcile(sample(),b),x=exc(r);
  assert.equal(x.actualQtyDelta,-0.1);assert.equal(x.actualCostDelta,-0.5);assert.equal(r.summary.negativeActualQty,1);assert.equal(r.summary.negativeActualCost,1);
});
test('invalid numeric text is not silently interpreted as a valid amount',()=>{
  for(const val of ['1,000','0xFF','Infinity',' ']){const b=sample();b.assignments[0].target_qty=val;assert.equal(exc(reconcile(sample(),b)).plannedQtyDelta,null);}
});
test('empty valid assignment table and absent table have distinct meanings',()=>{
  const b=sample();b.assignments=[];
  assert.equal(reconcile(sample(),b).summary.Removed,2);
  for(const invalid of [{...b,hasAssignments:false},{...b,hasResources:false},{...b,assignmentFields:[]}]){
    const r=reconcile(sample(),invalid);assert.equal(r.available,false);assert.equal(r.summary,null);
  }
});
test('input schedules are not modified during reconciliation',()=>{
  const a=sample(),b=updated(),before=JSON.stringify([a,b]);reconcile(a,b);assert.equal(JSON.stringify([a,b]),before);
});

test('project selection retains potentially in-scope orphan assignments for diagnostic review',()=>{
  const b=updated(),project=b.activities[0].proj_id,other='OTHER';
  b.assignments.push({...b.assignments[0],task_id:'orphan',proj_id:project},{...b.assignments[0],task_id:'other-orphan',proj_id:other});
  const selected=preserveReconciliationOrphans(b,selectProject(b,project));
  assert.ok(selected.assignments.some(a=>a.task_id==='orphan'));
  assert.ok(!selected.assignments.some(a=>a.task_id==='other-orphan'));
  assert.equal(reconcile(sample(),selected).summary.excludedCurrent,1);
});
