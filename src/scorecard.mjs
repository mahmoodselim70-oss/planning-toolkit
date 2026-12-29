/** Configurable, transparent schedule review metrics; not an official certification. */
export const SCORE_DEFAULTS={hours:8,floatDays:44,durationDays:44,open:5,highFloat:5,long:5,positiveLag:5,nonFS:10};
const scText=v=>String(v??'').trim();
const scNum=v=>scText(v)&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(scText(v))&&Number.isFinite(Number(v))?Number(v):null;
const scStatus=a=>{const s=scText(a.status_code).toUpperCase();return ['TK_COMPLETE','COMPLETE','COMPLETED'].includes(s)?'complete':['TK_ACTIVE','TK_NOTSTART','ACTIVE','NOTSTART','NOT STARTED'].includes(s)?'open':'unknown';};
const scType=a=>scText(a.task_type).toUpperCase();
const scMilestone=a=>['TT_MILE','TT_FINMILE'].includes(scType(a));
const scCode=a=>scText(a.task_code)||scText(a.task_id);
export function scheduleScorecard(data,options={}){
  const c={...SCORE_DEFAULTS,...options};
  for(const k of Object.keys(SCORE_DEFAULTS)){const v=scNum(c[k]);if(v===null||v<0||(k==='hours'&&v===0)||(!['hours','floatDays','durationDays'].includes(k)&&v>100))throw new Error('Invalid scorecard threshold: '+k);c[k]=v;}
  const activities=data.activities||[],links=data.relationships||[],fields=data.tableFields||{},ids=new Set();
  if(!activities.length)throw new Error('No activities in the selected project.');
  if(new Set(activities.map(a=>scText(a.proj_id))).size>1)throw new Error('Select one project for the scorecard.');
  for(const a of activities){const k=scText(a.task_id);if(!k||ids.has(k))throw new Error('Missing or duplicate activity IDs. Run XER preflight first.');ids.add(k);}
  const rows=[],evidence=[];
  const malformed=new Set((data.parseDiagnostics||[]).map(d=>d.table));
  if(malformed.has('TASK'))throw new Error('Malformed TASK structure. Run XER preflight first.');
  const asActivity=a=>({code:scCode(a),name:scText(a.task_name),project:scText(a.proj_id)});
  const codes=new Map(activities.map(a=>[scText(a.task_id),scCode(a)]));
  const asLink=r=>({code:(codes.get(scText(r.pred_task_id))||scText(r.pred_task_id)||'(missing)')+' → '+(codes.get(scText(r.task_id))||scText(r.task_id)||'(missing)'),name:scText(r.pred_type),project:''});
  const incoming=new Set(),outgoing=new Set();
  const haveLinks=!!data.hasRelationships&&!malformed.has('TASKPRED')&&['task_id','pred_task_id'].every(k=>(fields.TASKPRED||[]).includes(k));
  for(const r of links){const p=scText(r.pred_task_id),s=scText(r.task_id);if(p&&s&&p!==s){incoming.add(s);outgoing.add(p);}}
  const unavailable=(type,limit,definition)=>rows.push({type,verdict:'Unavailable',count:null,eligible:null,unknown:null,rate:null,limit,definition});
  const check=(type,limit,definition,records,identify,evaluate,available=true)=>{
    if(!available){unavailable(type,limit,definition);return;}
    let count=0,eligible=0,unknown=0;
    for(const r of records){
      const result=evaluate(r);
      if(result===undefined)continue; // not part of denominator
      if(result===null){unknown++;evidence.push({type,...identify(r),finding:'Unknown / incomplete'});continue;}
      eligible++;
      if(result){count++;evidence.push({type,...identify(r),finding:'Flagged'});}
    }
    // Unknown eligibility or value must never be scored as a pass; percentage is observed known records only.
    const rate=eligible?100*count/eligible:null;
    const verdict=unknown?'Incomplete':rate===null?'Not applicable':rate>limit?'Exceeds':'Within limit';
    rows.push({type,verdict,count,eligible,unknown,rate:rate===null?null:Number(rate.toFixed(6)),limit,definition});
  };
  const activity=(type,limit,definition,evaluate,available=true,exclude=()=>false)=>check(type,limit,definition,activities,asActivity,a=>{
    if(scStatus(a)==='complete'||exclude(a))return undefined;
    if(scStatus(a)==='unknown')return null;
    return evaluate(a);
  },available);
  const aFields=fields.TASK||[],lFields=fields.TASKPRED||[];
  const typeKnown=a=>['TT_TASK','TT_RSRC','TT_LOE','TT_WBS','TT_MILE','TT_FINMILE'].includes(scType(a));
  activity('Missing predecessors',c.open,'Open activities except start milestones; recorded incoming ties, including external ties; self ties excluded.',a=>typeKnown(a)?!incoming.has(scText(a.task_id)):null,haveLinks,a=>scType(a)==='TT_MILE');
  activity('Missing successors',c.open,'Open activities except finish milestones; recorded outgoing ties, including external ties; self ties excluded.',a=>typeKnown(a)?!outgoing.has(scText(a.task_id)):null,haveLinks,a=>scType(a)==='TT_FINMILE');
  const float=(a,fn)=>{const n=scNum(a.total_float_hr_cnt);return n===null?null:fn(n/c.hours);};
  activity('High total float',c.highFloat,'Open activities with total float above '+c.floatDays+' days ('+c.hours+' h/day).',a=>float(a,n=>n>c.floatDays),aFields.includes('total_float_hr_cnt'));
  activity('Negative total float',0,'Open activities with total float below zero.',a=>float(a,n=>n<0),aFields.includes('total_float_hr_cnt'));
  activity('Long remaining duration',c.long,'Open non-milestone activities above '+c.durationDays+' days ('+c.hours+' h/day).',a=>{const n=scNum(a.remain_drtn_hr_cnt);return !typeKnown(a)||n===null||n<0?null:n/c.hours>c.durationDays;},aFields.includes('remain_drtn_hr_cnt'),scMilestone);
  for(const [field,label] of [['cstr_type','Primary mandatory constraints'],['cstr_type2','Secondary mandatory constraints']]){
    activity(label,0,'Open activities with '+field+' equal to CS_MSO or CS_MFO; blank exported value means no constraint.',a=>['CS_MSO','CS_MFO'].includes(scText(a[field]).toUpperCase()),aFields.includes(field));
  }
  const lag=(r,fn)=>{const n=scNum(r.lag_hr_cnt);return n===null?null:fn(n);};
  check('Positive lag links',c.positiveLag,'Recorded relationship rows touching selected activities; lag > 0 hours.',links,asLink,r=>lag(r,n=>n>0),haveLinks&&lFields.includes('lag_hr_cnt'));
  check('Negative lag links',0,'Recorded relationship rows touching selected activities; lag < 0 hours.',links,asLink,r=>lag(r,n=>n<0),haveLinks&&lFields.includes('lag_hr_cnt'));
  check('Non-FS relationships',c.nonFS,'Recorded relationship rows touching selected activities; SS, FF or SF among known types.',links,asLink,r=>{const t=scText(r.pred_type).toUpperCase().replace(/^PR_/,'');return ['FS','SS','FF','SF'].includes(t)?t!=='FS':null;},haveLinks&&lFields.includes('pred_type'));
  const seen=new Set();
  check('Duplicate relationship rows',0,'Repeated predecessor/successor/type records (each additional row flagged); missing endpoints/type are unknown.',links,asLink,r=>{const p=scText(r.pred_task_id),s=scText(r.task_id),t=scText(r.pred_type).toUpperCase().replace(/^PR_/,'');if(!p||!s||!['FS','SS','FF','SF'].includes(t))return null;const k=JSON.stringify([p,s,t]),duplicate=seen.has(k);seen.add(k);return duplicate;},haveLinks&&lFields.includes('pred_type'));
  const summary={within:0,exceeds:0,incomplete:0,unavailable:0,notApplicable:0};
  for(const r of rows){const k=({'Within limit':'within','Exceeds':'exceeds','Incomplete':'incomplete','Unavailable':'unavailable','Not applicable':'notApplicable'})[r.verdict];summary[k]++;}
  return {rows,evidence,summary,options:c};
}
