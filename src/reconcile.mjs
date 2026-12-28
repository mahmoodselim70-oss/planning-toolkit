/** Activity × resource update reconciliation; no mutation of either source schedule. */
export const RECON_FIELDS=[
  {key:'plannedQty',label:'Planned quantity',columns:['target_qty'],kind:'quantity'},
  {key:'actualQty',label:'Actual quantity',columns:['act_reg_qty','act_ot_qty'],kind:'quantity'},
  {key:'remainingQty',label:'Remaining quantity',columns:['remain_qty'],kind:'quantity'},
  {key:'budgetCost',label:'Budget cost',columns:['target_cost'],kind:'cost'},
  {key:'actualCost',label:'Actual cost',columns:['act_reg_cost','act_ot_cost'],kind:'cost'},
  {key:'remainingCost',label:'Remaining cost',columns:['remain_cost'],kind:'cost'}
];
const reconText=v=>String(v??'').trim();
function reconNum(v){
  const s=reconText(v);
  return /^[+\-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+\-]?\d+)?$/i.test(s)&&Number.isFinite(Number(s))?Number(s):null;
}
const reconRound=n=>Number(n.toFixed(6));
function reconIndex(records,idField,codeField){
  const ids=new Map(), duplicateIds=new Set(),codes=new Map();
  for(const r of records){
    const id=reconText(r[idField]),code=reconText(r[codeField]);
    if(id){if(ids.has(id))duplicateIds.add(id);else ids.set(id,r);}
    if(code)codes.set(code,(codes.get(code)||0)+1);
  }
  return {ids,duplicateIds,codes};
}
function reconIdentity(index,id,codeField){
  const row=index.ids.get(id),code=reconText(row?.[codeField]);
  if(!id||!row)return {row:null,code:'',reason:'Missing or unresolved identifier'};
  if(index.duplicateIds.has(id))return {row,code,reason:'Duplicate internal ID'};
  if(!code)return {row,code,reason:'Missing stable code'};
  if(index.codes.get(code)!==1)return {row,code,reason:'Duplicate stable code'};
  return {row,code,reason:''};
}
function reconcileGroups(data,side){
  const taskIndex=reconIndex(data.activities||[],'task_id','task_code');
  const resourceIndex=reconIndex(data.resources||[],'rsrc_id','rsrc_short_name');
  const groups=new Map(),uncertainActivities=new Set(),diagnostics=[];let globalUncertainty=false;
  const addDiagnostic=(assignment,activityCode,reason)=>{
    diagnostics.push({side,activityCode,task_id:reconText(assignment.task_id),rsrc_id:reconText(assignment.rsrc_id),reason});
    if(activityCode)uncertainActivities.add(activityCode);else globalUncertainty=true;
  };
  for(const a of data.assignments||[]){
    const task=reconIdentity(taskIndex,reconText(a.task_id),'task_code');
    const resource=reconIdentity(resourceIndex,reconText(a.rsrc_id),'rsrc_short_name');
    if(task.reason){
      // Duplicate internal activity IDs can point at different codes; do not assume which.
      addDiagnostic(a,task.reason==='Duplicate internal ID'?'':task.code,'Activity: '+task.reason);continue;
    }
    if(resource.reason){addDiagnostic(a,task.code,'Resource: '+resource.reason);continue;}
    const key=JSON.stringify([task.code,resource.code]);
    if(!groups.has(key)){
      const group={activityCode:task.code,activityName:reconText(task.row.task_name),resourceCode:resource.code,
        resourceName:reconText(resource.row.rsrc_name),resourceType:reconText(resource.row.rsrc_type),count:0};
      for(const f of RECON_FIELDS)group[f.key]=f.columns.every(c=>data.assignmentFields.includes(c))?0:null;
      groups.set(key,group);
    }
    const group=groups.get(key);group.count++;
    for(const field of RECON_FIELDS){
      if(group[field.key]===null)continue;
      const values=field.columns.map(c=>reconNum(a[c]));
      if(values.some(v=>v===null)){group[field.key]=null;continue;}
      const sum=group[field.key]+values.reduce((s,v)=>s+v,0);
      group[field.key]=Number.isFinite(sum)?sum:null;
    }
  }
  return {groups,uncertainActivities,globalUncertainty,diagnostics};
}
// Keep potential orphan assignments in the selected scope for diagnostics.
// Assignments of known activities belonging to another project remain excluded.
export function preserveReconciliationOrphans(full,selected){
  const allIds=new Set((full.activities||[]).map(a=>reconText(a.task_id)).filter(Boolean));
  const projectIds=new Set((selected.activities||[]).map(a=>reconText(a.proj_id)));
  const originals=new Set(selected.assignments||[]);
  const orphans=(full.assignments||[]).filter(a=>!originals.has(a)&&!allIds.has(reconText(a.task_id))&&
    (!reconText(a.proj_id)||projectIds.has(reconText(a.proj_id))));
  return {...selected,assignments:[...(selected.assignments||[]),...orphans]};
}
export function reconcileActivityResources(reference,current){
  const valid=d=>d?.hasAssignments&&d?.hasResources&&['task_id','rsrc_id'].every(c=>d.assignmentFields?.includes(c));
  if(!valid(reference)||!valid(current))return {available:false,rows:[],diagnostics:[],summary:null,reason:'Both XER files must include TASKRSRC with task_id/rsrc_id and RSRC metadata for stable resource matching.'};
  const a=reconcileGroups(reference,'Reference'),b=reconcileGroups(current,'Current'),rows=[];
  for(const key of new Set([...a.groups.keys(),...b.groups.keys()])){
    const from=a.groups.get(key),to=b.groups.get(key),base=to||from;
    const unknownA=a.globalUncertainty||a.uncertainActivities.has(base.activityCode);
    const unknownB=b.globalUncertainty||b.uncertainActivities.has(base.activityCode);
    const typeChanged=!!(from?.resourceType&&to?.resourceType&&from.resourceType!==to.resourceType);
    const row={activityCode:base.activityCode,activityName:base.activityName,resourceCode:base.resourceCode,resourceName:base.resourceName,
      referenceResourceType:from?.resourceType||'',currentResourceType:to?.resourceType||'',referenceCount:unknownA?null:from?.count??0,currentCount:unknownB?null:to?.count??0,
      status:'Unchanged',incomplete:false,notes:''};
    let comparable=0,changed=0;
    for(const field of RECON_FIELDS){
      const x=unknownA?null:from?from[field.key]:0,y=unknownB?null:to?to[field.key]:0;
      const delta=x===null||y===null||(typeChanged&&field.kind==='quantity')?null:y-x;
      row[field.key+'Before']=x;row[field.key+'After']=y;
      row[field.key+'Delta']=delta!==null&&Number.isFinite(delta)?reconRound(delta):null;
      if(row[field.key+'Delta']!==null){comparable++;if(row[field.key+'Delta']!==0)changed++;}
    }
    row.incomplete=comparable<RECON_FIELDS.length;
    const notes=[];
    if(unknownA||unknownB)notes.push('Unresolved identity may make '+[unknownA?'reference':'',unknownB?'current':''].filter(Boolean).join(' and ')+' totals incomplete');
    if(typeChanged)notes.push('Resource type changed; quantity deltas withheld');
    if(from&&to&&from.count!==to.count)notes.push('Assignment record count changed');
    if(row.incomplete&&!unknownA&&!unknownB&&!typeChanged)notes.push('Some amount fields unavailable');
    row.notes=notes.join('; ');
    if(unknownA||unknownB)row.status='Unverified';
    else if(!from)row.status='Added';
    else if(!to)row.status='Removed';
    else if(changed||from.count!==to.count||typeChanged)row.status='Modified';
    else if(row.incomplete)row.status='Unverified';
    row.comparableMetrics=comparable;rows.push(row);
  }
  rows.sort((x,y)=>x.activityCode.localeCompare(y.activityCode,undefined,{numeric:true})||x.resourceCode.localeCompare(y.resourceCode,undefined,{numeric:true}));
  const diagnostics=[...a.diagnostics,...b.diagnostics];
  const statusCounts=Object.fromEntries(['Modified','Added','Removed','Unverified','Unchanged'].map(s=>[s,rows.filter(r=>r.status===s).length]));
  return {available:true,rows,diagnostics,summary:{pairs:rows.length,...statusCounts,incomplete:rows.filter(r=>r.incomplete).length,
    negativeActualQty:rows.filter(r=>r.actualQtyDelta!==null&&r.actualQtyDelta<0).length,
    negativeActualCost:rows.filter(r=>r.actualCostDelta!==null&&r.actualCostDelta<0).length,
    excludedReference:a.diagnostics.length,excludedCurrent:b.diagnostics.length}};
}
