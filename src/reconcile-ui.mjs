import {RECON_FIELDS,reconcileActivityResources} from './reconcile.mjs';
import {toCSV} from './core.mjs';
const recEl=id=>document.getElementById(id);
const recNode=(tag,text,klass)=>{const e=document.createElement(tag);e.textContent=String(text??'');if(klass)e.className=klass;return e;};
const recFmt=new Intl.NumberFormat('en-US',{maximumFractionDigits:6});
const recVal=v=>v===null||v===undefined?'—':recFmt.format(v);
const recState={data:null,page:0};
const recBase=['activityCode','activityName','resourceCode','resourceName','referenceResourceType','currentResourceType','status','referenceCount','currentCount','incomplete','comparableMetrics','notes'];
function recDownload(rows,cols,name){
  const clean=rows.map(r=>Object.fromEntries(cols.map(c=>[c,typeof r[c]==='number'?Number(r[c].toFixed(6)):r[c]])));
  const url=URL.createObjectURL(new Blob([toCSV(clean,cols)],{type:'text/csv;charset=utf-8'}));
  const a=recNode('a','');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function recSelection(){
  const field=RECON_FIELDS.find(f=>f.key===recEl('reconcileMeasure').value)||RECON_FIELDS[1];
  const filter=recEl('reconcileFilter').value,q=recEl('reconcileSearch').value.trim().toLowerCase();
  const rows=(recState.data?.rows||[]).filter(r=>{
    if(q&&![r.activityCode,r.activityName,r.resourceCode,r.resourceName].some(x=>x.toLowerCase().includes(q)))return false;
    if(filter==='nonunchanged')return r.status!=='Unchanged';
    if(filter==='changedMeasure')return r[field.key+'Delta']!==null&&r[field.key+'Delta']!==0;
    if(filter==='negativeMeasure')return r[field.key+'Delta']!==null&&r[field.key+'Delta']<0;
    if(filter==='incomplete')return r.incomplete;
    return !filter||r.status===filter;
  });
  return {field,rows};
}
function renderReconciliation(){
  if(!recState.data)return;
  const {field,rows}=recSelection(),pages=Math.max(1,Math.ceil(rows.length/100));recState.page=Math.min(pages-1,Math.max(0,recState.page));
  const body=rows.slice(recState.page*100,(recState.page+1)*100).map(r=>{
    const tr=recNode('tr',''),act=recNode('td','','reconcile-cell'),res=recNode('td','','reconcile-cell'),status=recNode('td','');
    act.append(recNode('strong',r.activityCode),recNode('span',r.activityName));
    res.append(recNode('strong',r.resourceCode),recNode('span',r.resourceName),recNode('span',r.currentResourceType||r.referenceResourceType));
    status.append(recNode('span',r.status,'reconcile-status '+r.status));
    const delta=r[field.key+'Delta'];
    tr.append(act,res,status,recNode('td',recVal(r[field.key+'Before']),'reconcile-num'),recNode('td',recVal(r[field.key+'After']),'reconcile-num'),recNode('td',delta===null?'—':(delta>0?'+':'')+recVal(delta),'reconcile-num'),recNode('td',r.notes||'—'));return tr;
  });
  if(!body.length){const tr=recNode('tr',''),td=recNode('td','No matching activity-resource pairs.');td.colSpan=7;tr.append(td);body.push(tr);}
  recEl('reconcileBody').replaceChildren(...body);
  recEl('reconcilePage').textContent='Page '+(recState.page+1)+' of '+pages+' · '+rows.length+' pairs';
  recEl('reconcilePrev').disabled=recState.page===0;recEl('reconcileNext').disabled=recState.page+1>=pages;
  recEl('reconcileFilterExport').disabled=!rows.length;
}
export function resetReconcileUI(){recState.data=null;recState.page=0;recEl('reconcilePanel').hidden=true;}
export function showReconciliation(reference,current){
  const data=reconcileActivityResources(reference,current);recState.data=data;recState.page=0;
  recEl('reconcileSearch').value='';recEl('reconcileMeasure').value='actualQty';recEl('reconcileFilter').value='nonunchanged';
  const s=data.summary,metrics=s?[['Activity-resource pairs',s.pairs],['Modified',s.Modified],['Added',s.Added],['Removed',s.Removed],['Unverified',s.Unverified],['Incomplete amounts',s.incomplete],['Actual quantity decreases',s.negativeActualQty],['Actual cost decreases',s.negativeActualCost],['Excluded reference rows',s.excludedReference],['Excluded current rows',s.excludedCurrent]]:[];
  recEl('reconcileMetrics').replaceChildren(...metrics.map(([label,v])=>{const card=recNode('div','','metric');card.append(recNode('span',label),recNode('strong',v));return card;}));
  recEl('reconcileNote').textContent=data.available?'Matches unique activity codes and unique RSRC short names; multiple assignments in a pair are summed. Missing values stay unknown; unresolved identity can suppress totals for the affected activity. Confirm matching project scope, units and currency. Added/removed refers to assignment pairs, not individual assignment records.':'Unavailable: '+data.reason;
  recEl('reconcileExport').disabled=!data.rows.length;recEl('reconcileDiagnosticsExport').disabled=!data.diagnostics.length;
  renderReconciliation();recEl('reconcilePanel').hidden=false;return data;
}
export function initReconcileUI(){
  for(const id of ['reconcileSearch','reconcileMeasure','reconcileFilter'])recEl(id).addEventListener(id==='reconcileSearch'?'input':'change',()=>{recState.page=0;renderReconciliation();});
  recEl('reconcilePrev').onclick=()=>{recState.page--;renderReconciliation();};recEl('reconcileNext').onclick=()=>{recState.page++;renderReconciliation();};
  recEl('reconcileExport').onclick=()=>{if(recState.data)recDownload(recState.data.rows,[...recBase,...RECON_FIELDS.flatMap(f=>[f.key+'Before',f.key+'After',f.key+'Delta'])],'activity-resource-reconciliation.csv');};
  recEl('reconcileFilterExport').onclick=()=>{if(recState.data){const {field,rows}=recSelection();const out=rows.map(r=>({...r,measure:field.label,reference:r[field.key+'Before'],current:r[field.key+'After'],difference:r[field.key+'Delta']}));recDownload(out,[...recBase,'measure','reference','current','difference'],'filtered-resource-measure.csv');}};
  recEl('reconcileDiagnosticsExport').onclick=()=>{if(recState.data)recDownload(recState.data.diagnostics,['side','activityCode','task_id','rsrc_id','reason'],'excluded-resource-assignments.csv');};
}
