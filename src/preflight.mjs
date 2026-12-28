import {parseScheduleDate} from './analysis.mjs';
const pfText=v=>String(v??'').trim();
const pfNumber=v=>pfText(v)&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(pfText(v))&&Number.isFinite(Number(v))?Number(v):null;
/** Whole-export data quality review, not a scheduling engine. Missing optional tables are reported. */
export function preflightXER(data){
  const issues=[],fields=data.tableFields||{},wbs=data.wbs||[],tasks=data.activities||[],projects=data.projects||[],resources=data.resources||[],assignments=data.assignments||[];
  const add=(type,severity,code,name,project,detail)=>issues.push({code:pfText(code),name:pfText(name),project:pfText(project),type,severity,detail});
  const index=(rows,id,table)=>{
    const map=new Map(),duplicates=new Set();
    for(const row of rows){
      const k=pfText(row[id]);
      if(!k){add('Missing identifier','error',table,'',row.proj_id,id+' is blank');continue;}
      if(map.has(k)){duplicates.add(k);add('Duplicate identifier','error',k,table,row.proj_id,id+' occurs more than once');}
      else map.set(k,row);
    }
    return {map,duplicates};
  };
  const ti=index(tasks,'task_id','TASK'),pi=index(projects,'proj_id','PROJECT'),wi=index(wbs,'wbs_id','PROJWBS'),ri=index(resources,'rsrc_id','RSRC');
  for(const table of ['PROJECT','PROJWBS','TASKPRED','TASKRSRC','RSRC']){
    if(!Object.hasOwn(fields,table))add('Missing table','info',table,'','','Optional table not provided; related checks may be unavailable.');
  }
  for(const d of data.parseDiagnostics||[])add(d.type,'warning',d.table,'','','XER line '+d.line+': '+d.detail);
  const seenCodes=new Set();
  for(const a of tasks){
    const code=pfText(a.task_code),proj=pfText(a.proj_id),name=a.task_name,task=(type,severity,detail)=>add(type,severity,code||a.task_id,name,proj,detail);
    if(!code)task('Missing activity code','error','task_code is blank');
    else {const key=JSON.stringify([proj,code]);if(seenCodes.has(key))task('Duplicate activity code','error','Code is repeated within the project');seenCodes.add(key);}
    if(!proj)task('Missing project identity','error','proj_id is blank');
    else if(Object.hasOwn(fields,'PROJECT')&&!pi.map.has(proj))task('Unresolved project','warning','Activity refers to a project not in this export');
    if(Object.hasOwn(fields,'PROJWBS')&&(fields.TASK||[]).includes('wbs_id')){
      const k=pfText(a.wbs_id),node=wi.map.get(k);
      if(!k||!node||wi.duplicates.has(k))task('Unresolved activity WBS','error','wbs_id '+(k||'(blank)')+' does not identify a unique exported WBS node');
      else if(proj&&pfText(node.proj_id)&&proj!==pfText(node.proj_id))task('Cross-project WBS assignment','error','Activity and WBS project IDs differ');
    }
    for(const field of ['phys_complete_pct','remain_drtn_hr_cnt']){
      if(!(fields.TASK||[]).includes(field))continue;
      const value=pfNumber(a[field]);
      if(value===null||value<0||(field==='phys_complete_pct'&&value>100))task('Invalid numeric value','warning',field+' is missing, nonnumeric or outside its valid range');
    }
    const validDates={};
    for(const field of ['target_start_date','target_end_date','early_start_date','early_end_date','act_start_date','act_end_date']){
      if(!pfText(a[field]))continue;
      const date=parseScheduleDate(a[field]);
      if(date===null)task('Invalid date','warning',field+' is not a supported valid XER date');
      else validDates[field]=date;
    }
    for(const [start,end] of [['target_start_date','target_end_date'],['early_start_date','early_end_date'],['act_start_date','act_end_date']]){
      if(start in validDates&&end in validDates&&validDates[end]<validDates[start])task('Reversed dates','error',end+' precedes '+start);
    }
    if((fields.TASK||[]).includes('act_start_date')&&(fields.TASK||[]).includes('act_end_date')){
      const st=pfText(a.status_code).toUpperCase(),started=!!pfText(a.act_start_date),finished=!!pfText(a.act_end_date);
      if(st==='TK_NOTSTART'&&(started||finished)||st==='TK_ACTIVE'&&(!started||finished)||st==='TK_COMPLETE'&&(!started||!finished))task('Actual date/status inconsistency','warning','Review actual dates against status '+st+' (milestones may use a single actual date)');
    }
  }
  if(Object.hasOwn(fields,'PROJWBS')&&!(fields.TASK||[]).includes('wbs_id'))add('Missing column','info','TASK','','','wbs_id was not exported; activity WBS membership cannot be checked.');
  const parent=new Map();
  for(const [k,node] of wi.map){
    if(wi.duplicates.has(k))continue;
    const p=pfText(node.parent_wbs_id),proj=pfText(node.proj_id);
    // P6 exports may omit a parent outside the project/WBS scope.
    if(!p||p==='0')continue;
    const pn=wi.map.get(p);
    if(!pn||wi.duplicates.has(p))add('Unresolved WBS parent','warning',k,node.wbs_name,proj,'Parent '+p+' is missing or ambiguous in the export');
    else if(proj&&pfText(pn.proj_id)&&proj!==pfText(pn.proj_id))add('Cross-project WBS parent','warning',k,node.wbs_name,proj,'Parent belongs to another project; review project root or scope');
    else parent.set(k,p);
  }
  // Iterative functional graph walk, reports only nodes actually in cycles.
  const visited=new Set();
  for(const k of parent.keys()){
    if(visited.has(k))continue;
    const path=[],positions=new Map();let cur=k;
    while(parent.has(cur)&&!visited.has(cur)&&!positions.has(cur)){positions.set(cur,path.length);path.push(cur);cur=parent.get(cur);}
    if(positions.has(cur))for(const id of path.slice(positions.get(cur))){const n=wi.map.get(id);add('WBS cycle','error',id,n.wbs_name,n.proj_id,'WBS parent hierarchy contains a cycle');}
    for(const id of path)visited.add(id);
  }
  for(const r of data.relationships||[]){
    const p=pfText(r.pred_task_id),s=pfText(r.task_id);
    if(!p||!s||!ti.map.has(p)||!ti.map.has(s)||ti.duplicates.has(p)||ti.duplicates.has(s))add('Unresolved relationship endpoint','warning',p+' → '+s,'TASKPRED','','Endpoint is absent or ambiguous in this entire export; may be an external tie');
  }
  for(const a of assignments){
    const t=pfText(a.task_id),r=pfText(a.rsrc_id),aTask=ti.map.get(t);
    if(!aTask||ti.duplicates.has(t))add('Unresolved assignment activity','warning',t,'TASKRSRC',a.proj_id,'Assignment activity ID is missing or ambiguous');
    else if(pfText(a.proj_id)&&pfText(aTask.proj_id)&&pfText(a.proj_id)!==pfText(aTask.proj_id))add('Assignment project mismatch','error',t,'TASKRSRC',a.proj_id,'Assignment and activity project IDs differ');
    if(r&&Object.hasOwn(fields,'RSRC')&&(!ri.map.has(r)||ri.duplicates.has(r)))add('Unresolved assignment resource','warning',t,'TASKRSRC',a.proj_id,'Resource '+r+' is missing or ambiguous');
  }
  const summary={activities:tasks.length,projects:projects.length,wbs:Object.hasOwn(fields,'PROJWBS')?wbs.length:null,assignments:Object.hasOwn(fields,'TASKRSRC')?assignments.length:null,errors:0,warnings:0,info:0};
  for(const i of issues){if(i.severity==='error')summary.errors++;else if(i.severity==='warning')summary.warnings++;else summary.info++;}
  return {issues,summary};
}
