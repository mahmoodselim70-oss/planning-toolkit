/**
 * Planning Toolkit Lite — independent schedule review utilities.
 * All schedule values remain local to the browser.
 */
const clean = v => String(v ?? '').trim();
const num = v => clean(v) === '' || !Number.isFinite(Number(v)) ? null : Number(v);
const upper = v => clean(v).toUpperCase();
const done = a => ['TK_COMPLETE','COMPLETE','COMPLETED'].includes(upper(a.status_code));
const milestone = a => ['TT_MILE','TT_FINMILE'].includes(upper(a.task_type));
const startMilestone = a => upper(a.task_type) === 'TT_MILE';
const finishMilestone = a => upper(a.task_type) === 'TT_FINMILE';
const id = a => clean(a.task_id);
const code = a => clean(a.task_code) || id(a);
const project = a => clean(a.proj_id);
const key = (p,c) => JSON.stringify([p,c]);
const validDate = v => clean(v) || null;
export function decodeXER(bytes, encoding='auto') {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (encoding === 'windows-1256') return new TextDecoder(encoding).decode(view);
  if (encoding !== 'auto') throw new Error('Unsupported XER encoding.');
  let raw = new TextDecoder('utf-8').decode(view);
  if (raw.includes('\uFFFD')) raw = new TextDecoder('windows-1252').decode(view);
  return raw;
}
export function parseXER(raw) {
  const tables = Object.create(null), tableFields = Object.create(null);
  let table = null, fields = null;
  const parseDiagnostics=[];let line=0;
  for (const original of String(raw).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)) {
    line++;const [tag,...cells] = original.split('\t');
    if (tag === '%T') {
      table = upper(cells[0]); fields = null;
      if (table) tables[table] ??= [];
    } else if (tag === '%F' && table) { fields = cells.map(clean); tableFields[table] = fields; if(fields.some(f=>!f)||new Set(fields).size!==fields.length)parseDiagnostics.push({table,line,type:'Ambiguous field header',detail:'Blank or duplicate column name'}); }
    else if (tag === '%R' && table && fields) {
      if(cells.length!==fields.length)parseDiagnostics.push({table,line,type:'Record width mismatch',detail:'Expected '+fields.length+' fields; received '+cells.length});
      const row = Object.create(null);
      fields.forEach((f,i) => { if(f) row[f] = cells[i] ?? ''; });
      tables[table].push(row);
    }else if(tag==='%R')parseDiagnostics.push({table:table||'(none)',line,type:'Record without schema',detail:'Record has no active table/field header'});
  }
  if (!tables.TASK?.length) throw new Error('No TASK rows found. Select an exported Primavera P6 XER containing activities.');
  if (!tables.TASK.some(a => clean(a.task_id))) throw new Error('TASK records have no task_id field.');
  return { tableFields,parseDiagnostics,wbs:tables.PROJWBS??[], activities: tables.TASK, relationships: tables.TASKPRED ?? [], projects: tables.PROJECT ?? [], hasRelationships: !!tables.TASKPRED, assignments: tables.TASKRSRC ?? [], hasAssignments: !!tables.TASKRSRC, assignmentFields: tableFields.TASKRSRC ?? [], resources: tables.RSRC ?? [], hasResources: !!tables.RSRC };
}
export function selectProject(data, selected='') {
  const activities = selected ? data.activities.filter(a => project(a) === selected) : data.activities;
  const ids = new Set(activities.map(id));
  // Keep external ties if present; they are reported separately, not silently rejected.
  return {...data, activities, assignments: (data.assignments ?? []).filter(r => ids.has(clean(r.task_id))), relationships: data.relationships.filter(r =>
    ids.has(clean(r.task_id)) || ids.has(clean(r.pred_task_id)))};
}
export function audit(data, options={}) {
  const hours = Number(options.hoursPerDay ?? 8);
  const floatLimit = Number(options.floatDays ?? 44);
  const durationLimit = Number(options.durationDays ?? 44);
  if (!(hours>0) || !(floatLimit>=0) || !(durationLimit>=0)) throw new Error('Invalid thresholds.');
  const active = data.activities.filter(a => !done(a));
  const allIds = new Set(data.activities.map(id));
  const incoming = new Map(), outgoing = new Map();
  const issues = [], linkIssues = [];
  const add = (a, type, severity, detail) => issues.push({code: code(a), name: clean(a.task_name), type, severity, detail, project: project(a)});
  const seen = new Set(), seenLinks = new Set();
  for(const a of data.activities) {
    if(!id(a)) add(a,'Missing activity ID','error','TASK record has no ID.');
    if(seen.has(id(a))) add(a,'Duplicate activity ID','error','Repeated TASK ID.');
    seen.add(id(a));
  }
  for (const r of data.relationships) {
    const pred=clean(r.pred_task_id), succ=clean(r.task_id), type=upper(r.pred_type) || 'UNKNOWN';
    const relKey=JSON.stringify([pred,succ,type]);
    const detail = {predecessor:pred, successor:succ, type};
    if (seenLinks.has(relKey)) linkIssues.push({...detail, issue:'Duplicate relationship'});
    seenLinks.add(relKey);
    if(pred === succ) linkIssues.push({...detail, issue:'Self relationship'});
    if (!allIds.has(pred) || !allIds.has(succ)) linkIssues.push({...detail, issue:'Endpoint outside selected scope or missing'});
    if (!['PR_FS','PR_SS','PR_FF','PR_SF','FS','SS','FF','SF'].includes(type)) linkIssues.push({...detail,issue:'Unknown relationship type'});
    const lag=num(r.lag_hr_cnt);
    if(lag !== null && lag < 0) linkIssues.push({...detail, issue:'Negative lag'});
    // Ignore self-relationships; any other recorded tie counts, including external ties.
    if(pred && succ && pred!==succ) {
      incoming.set(succ,(incoming.get(succ)||0)+1);
      outgoing.set(pred,(outgoing.get(pred)||0)+1);
    }
  }
  for(const a of active) {
    if(data.hasRelationships && !startMilestone(a) && !incoming.has(id(a))) add(a,'Missing predecessor','warning','No recorded incoming relationship.');
    if(data.hasRelationships && !finishMilestone(a) && !outgoing.has(id(a))) add(a,'Missing successor','warning','No recorded outgoing relationship.');
    const tf=num(a.total_float_hr_cnt), dur=num(a.remain_drtn_hr_cnt);
    if(tf!==null && tf<0) add(a,'Negative float','error',`${(tf/hours).toFixed(2)} days`);
    if(tf!==null && tf/hours>floatLimit) add(a,'High float','warning',`${(tf/hours).toFixed(2)} days > ${floatLimit}`);
    if(!milestone(a) && dur!==null && dur/hours>durationLimit) add(a,'Long remaining duration','warning',`${(dur/hours).toFixed(2)} days > ${durationLimit}`);
    for(const field of ['cstr_type','cstr_type2']) {
      const c=upper(a[field]);
      if(c && !['CS_NONE','NONE'].includes(c)) {
        const hard=['CS_MSO','CS_MFO'].includes(c);
        add(a,hard?'Mandatory constraint':'Other constraint',hard?'error':'info',`${field}: ${c}`);
      }
    }
    if(tf===null) add(a,'Missing float','info','No numeric total float in record.');
  }
  const codes = new Map();
  for(const a of data.activities) {
    const k=key(project(a),code(a));
    if(codes.has(k)) add(a,'Duplicate activity code','error','Repeated activity code within project.');
    codes.set(k,a);
  }
  // Kahn's algorithm: identifies records blocked by a directed cycle (including downstream nodes).
  const indegree=new Map([...allIds].map(k=>[k,0])), adjacency=new Map();
  for(const r of data.relationships) {
    const p=clean(r.pred_task_id), s=clean(r.task_id);
    if(!allIds.has(p)||!allIds.has(s)) continue;
    if(!adjacency.has(p)) adjacency.set(p,[]);
    adjacency.get(p).push(s); indegree.set(s,indegree.get(s)+1);
  }
  const queue=[...indegree].filter(([,d])=>d===0).map(([k])=>k);
  let processed=0;
  for(let i=0;i<queue.length;i++) {
    const k=queue[i]; processed++;
    for(const s of adjacency.get(k)||[]) {indegree.set(s,indegree.get(s)-1); if(indegree.get(s)===0) queue.push(s);}
  }
  const count=t=>issues.filter(i=>i.type===t).length;
  const rate=(n,d)=>d>0?100*n/d:null;
  const predEligible=active.filter(a=>!startMilestone(a)).length;
  const succEligible=active.filter(a=>!finishMilestone(a)).length;
  const positiveLag=data.relationships.filter(r=>num(r.lag_hr_cnt)>0).length;
  const negativeLag=data.relationships.filter(r=>num(r.lag_hr_cnt)<0).length;
  const nonFS=data.relationships.filter(r=>['PR_SS','PR_FF','PR_SF','SS','FF','SF'].includes(upper(r.pred_type))).length;
  const eligible=active.length;
  return {issues, linkIssues, summary:{activities:data.activities.length, open:eligible, complete:data.activities.length-eligible,
    relationships:data.relationships.length, critical:active.filter(a=>num(a.total_float_hr_cnt)!==null&&num(a.total_float_hr_cnt)<=0).length,
    negativeFloat:count('Negative float'), highFloat:count('High float'), highFloatRate:eligible?100*count('High float')/eligible:0,
    missingPred:data.hasRelationships?count('Missing predecessor'):null, missingSucc:data.hasRelationships?count('Missing successor'):null,
    mandatory:count('Mandatory constraint'), longDuration:count('Long remaining duration'), cycleBlocked:allIds.size-processed,
    predEligible,succEligible, missingPredRate:data.hasRelationships?rate(count('Missing predecessor'),predEligible):null,
    missingSuccRate:data.hasRelationships?rate(count('Missing successor'),succEligible):null,
    missingFloat:count('Missing float'), positiveLag, negativeLag, nonFS, nonFSRate:data.hasRelationships?rate(nonFS,data.relationships.length):null}};
}
export function compare(before, after) {
  // Intended for two exports of one project; project internal IDs can change after import.
  const index = (data,label) => {
    const m=new Map();
    for (const a of data.activities) {
      if(!clean(a.task_code)) throw new Error(label+' contains an activity without an activity code.');
      const k=code(a);
      if(m.has(k)) throw new Error(label+' contains duplicate activity code '+k+'. Select one project in each file.');
      m.set(k,a);
    }
    return m;
  };
  const a=index(before,'Reference'), b=index(after,'Current'), rows=[];
  const fields=[
    ['Name','task_name',clean],['Status','status_code',clean],['Type','task_type',clean],
    ['Planned start','target_start_date',validDate],['Planned finish','target_end_date',validDate],
    ['Early start','early_start_date',validDate],['Early finish','early_end_date',validDate],
    ['Actual start','act_start_date',validDate],['Actual finish','act_end_date',validDate],
    ['Remaining duration (h)','remain_drtn_hr_cnt',num],['Total float (h)','total_float_hr_cnt',num],
    ['Physical progress (%)','phys_complete_pct',num],['Primary constraint','cstr_type',clean],
    ['Secondary constraint','cstr_type2',clean],['Primary constraint date','cstr_date',validDate],['Secondary constraint date','cstr_date2',validDate]
  ];
  for(const k of new Set([...a.keys(),...b.keys()])) {
    const old=a.get(k), cur=b.get(k);
    if(!old||!cur) rows.push({code:k,name:clean((cur||old).task_name),change:cur?'Added':'Removed',field:'Activity',before:old?'Present':'Absent',after:cur?'Present':'Absent'});
    else for(const [label,f,fn] of fields) {
      const x=fn(old[f]), y=fn(cur[f]);
      if(x!==y) rows.push({code:k,name:clean(cur.task_name),change:'Modified',field:label,before:x??'',after:y??''});
    }
  }
  return rows;
}
export function toCSV(rows, columns) {
  // Escaping text cells also mitigates spreadsheet formula injection.
  const cell=value=>{
    let s=String(value??'');
    if(typeof value==='string' && /^[\s]*[=+\-@]/.test(s)) s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  return '\uFEFF'+[columns.map(cell).join(','),...rows.map(r=>columns.map(c=>cell(r[c])).join(','))].join('\r\n');
}

// Compare internal relationships by activity code, never by P6 database IDs.
// Duplicate pair/type records are ambiguous and excluded rather than guessed.
export function compareRelationships(before, after) {
  if(!before.hasRelationships || !after.hasRelationships) return {available:false, rows:[], skippedExternal:0, ambiguous:0, unknownLag:0};
  const relIndex=data=>{
    const byId=new Map(data.activities.map(a=>[id(a),a]));
    const links=new Map(), dup=new Set();let external=0,unknown=0;
    for(const r of data.relationships) {
      const p=byId.get(clean(r.pred_task_id)),s=byId.get(clean(r.task_id));
      const type=upper(r.pred_type).replace(/^PR_/,'');
      if(!p||!s){external++;continue;}
      if(!['FS','SS','FF','SF'].includes(type)){unknown++;continue;}
      const k=JSON.stringify([code(p),code(s),type]);
      if(links.has(k))dup.add(k);
      links.set(k,{code:code(p)+' → '+code(s),name:clean(p.task_name)+' → '+clean(s.task_name),type,lag:num(r.lag_hr_cnt)});
    }
    return {links,dup,external,unknown};
  };
  const a=relIndex(before),b=relIndex(after),rows=[];
  let ambiguous=0,unknownLag=0;
  for(const k of new Set([...a.links.keys(),...b.links.keys()])) {
    if(a.dup.has(k)||b.dup.has(k)){ambiguous++;continue;}
    const x=a.links.get(k),y=b.links.get(k),link=y||x;
    const common={code:link.code,name:link.name,field:'Relationship '+link.type+' (lag h)'};
    if(!x || !y) rows.push({...common,change:y?'Link added':'Link removed',before:x?(x.lag??'Present (lag unknown)'):'Absent',after:y?(y.lag??'Present (lag unknown)'):'Absent'});
    else if(x.lag===null||y.lag===null)unknownLag++;
    else if(x.lag!==y.lag)rows.push({...common,change:'Lag modified',before:x.lag,after:y.lag});
  }
  return {available:true,rows,skippedExternal:a.external+b.external,ambiguous,unknownLag,unknownType:a.unknown+b.unknown};
}

// Aggregate assignment costs per activity; never aggregate heterogeneous resource units.
// Unknown numeric values are not treated as zero. Explicitly absent assignment rows
// have zero totals only when the assignment table and required columns are present.
export function compareCosts(before, after) {
  const required=['task_id','target_cost','act_reg_cost','act_ot_cost','remain_cost'];
  if([before,after].some(d=>!d.hasAssignments||!required.every(f=>d.assignmentFields.includes(f)))) {
    return {available:false,rows:[],unknownActivities:0};
  }
  const costs=data=>{
    const byId=new Map(data.activities.map(a=>[id(a),code(a)]));
    const byCode=new Map(data.activities.map(a=>[code(a),{name:clean(a.task_name),budget:0,actual:0,remaining:0,known:true}]));
    for(const r of data.assignments) {
      const v=byCode.get(byId.get(clean(r.task_id)));
      if(!v)continue;
      const values=['target_cost','act_reg_cost','act_ot_cost','remain_cost'].map(f=>num(r[f]));
      if(values.some(n=>n===null)){v.known=false;continue;}
      v.budget+=values[0];v.actual+=values[1]+values[2];v.remaining+=values[3];
    }
    return byCode;
  };
  const a=costs(before),b=costs(after),rows=[];
  let unknownActivities=0;
  const empty={budget:0,actual:0,remaining:0,known:true};
  const round=n=>Math.round((n+Number.EPSILON)*100)/100;
  const totals=map=>{
    const v=[...map.values()];
    if(v.some(a=>!a.known))return null;
    return {budget:round(v.reduce((s,a)=>s+a.budget,0)),actual:round(v.reduce((s,a)=>s+a.actual,0)),remaining:round(v.reduce((s,a)=>s+a.remaining,0))};
  };
  for(const k of new Set([...a.keys(),...b.keys()])) {
    const x=a.get(k)||empty,y=b.get(k)||empty;
    if(!x.known||!y.known){unknownActivities++;continue;}
    for(const [f,label] of [['budget','Assignment budget cost'],['actual','Assignment actual cost'],['remaining','Assignment remaining cost']]) {
      const old=round(x[f]),cur=round(y[f]);
      if(old!==cur)rows.push({code:k,name:y.name??x.name,change:'Cost modified',field:label,before:old,after:cur});
    }
  }
  return {available:true,rows,unknownActivities,beforeTotals:totals(a),afterTotals:totals(b)};
}
