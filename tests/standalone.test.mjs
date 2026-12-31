import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// DOM/Canvas adapter smoke test for the bundled event wiring. Not a real browser test.
class MockElement {
  constructor(tag='div'){this.tag=tag;this.children=[];this.listeners={};this.value='';this.textContent='';this.hidden=false;this.disabled=false;
    this.clientWidth=650;this.clientHeight=270;this.classes=new Set();this.style={};this.checked=false;
    this.classList={add:c=>this.classes.add(c),toggle:(c,on)=>on?this.classes.add(c):this.classes.delete(c)};
    this.drawCount=0;
  }
  append(...children){if(this.tag==='select'&&!this.children.length&&children.length)this.value=children[0].value;this.children.push(...children);}
  replaceChildren(...children){this.children=[];if(this.tag==='select')this.value='';this.append(...children);}
  addEventListener(event,fn){this.listeners[event]=fn;}
  checkValidity(){return true;}
  setAttribute(name,value){this[name]=value;}
  get options(){return this.children;}
  getContext(){return new Proxy({}, {get:(_,field)=>()=>{if(field==='stroke')this.drawCount++;},set:()=>true});}
  click(){this.onclick?.();}
}
class MockOption extends MockElement{constructor(label,value){super('option');this.textContent=label;this.value=value;}}
function bundledApp(){
  const html=readFileSync(new URL('../standalone.html',import.meta.url),'utf8');
  const script=html.split('<script type="module">')[1].split('</script>')[0],nodes=new Map();
  for(const match of html.matchAll(/<([a-z][a-z0-9]*)\b([^>]*\bid="([^"]+)"[^>]*)>/gi)){
    const [,tag,attrs,id]=match,el=new MockElement(tag);
    el.hidden=/(?:^|\s)hidden(?:\s|$)/.test(attrs);el.disabled=/(?:^|\s)disabled(?:\s|$)/.test(attrs);
    el.value=/\bvalue="([^"]*)"/.exec(attrs)?.[1]??'';nodes.set(id,el);
  }
  const document={getElementById:id=>nodes.get(id),createElement:tag=>new MockElement(tag),body:new MockElement('body')};
  vm.runInNewContext(script,{document,window:{devicePixelRatio:1,addEventListener(){}},Option:MockOption,console,Intl,URL,Blob,setTimeout});
  return id=>nodes.get(id);
}
test('standalone performance tab sample and validation event flow',()=>{
  const get=bundledApp();get('performanceTab').click();
  assert.equal(get('scheduleInputs').hidden,true);assert.equal(get('performancePanel').hidden,false);
  get('evmDemo').click();
  assert.equal(get('evmResults').hidden,false);assert.equal(get('evmMetrics').children.length,17);assert.equal(get('evmBody').children.length,6);
  assert.equal(get('evmReportDate').textContent,'2027-03');assert.equal(get('evmCashPanel').hidden,false);
  assert.ok(get('evmChart').drawCount>0);assert.ok(get('evmCashChart').drawCount>0);
  assert.equal(get('evmExport').disabled,false);assert.match(get('evmStatus').textContent,/Calculated 6/);
  get('evmCSV').value='broken';get('evmCSV').listeners.input();assert.equal(get('evmResults').hidden,true);
  get('evmRun').click();assert.ok(get('evmStatus').classes.has('error'));assert.equal(get('evmExport').disabled,true);
});
test('standalone keeps XER audit and compare event flow working after EVM tab addition',()=>{
  const get=bundledApp();get('demo').click();
  assert.equal(get('results').hidden,false);assert.equal(get('metrics').children.length,18);
  get('compareTab').click();get('run').click();
  assert.equal(get('results').hidden,false);assert.ok(get('body').children.length>=9);
  get('performanceTab').click();assert.equal(get('results').hidden,true);
  get('auditTab').click();get('run').click();
  assert.equal(get('results').hidden,false);assert.equal(get('performancePanel').hidden,true);
});
test('standalone timeline, risk and resources event wiring',()=>{
  const get=bundledApp();get('timelineTab').click();get('demo').click();
  assert.equal(get('timelinePanel').hidden,false);assert.equal(get('ganttRows').children.length,7);
  assert.equal(get('logicTableWrap').hidden,false);assert.equal(get('logicBody').children.length,7);
  assert.equal(get('scenarioPanel').hidden,false);get('scenarioRun').click();assert.equal(get('scenarioTableWrap').hidden,false);assert.equal(get('scenarioMetrics').children.length,8);
  assert.equal(get('riskPanel').hidden,false);get('riskRun').click();
  assert.equal(get('riskDistribution').hidden,false);assert.equal(get('riskMetrics').children.length,6);assert.ok(get('riskBins').children.length>0);
  get('resourcesTab').click();get('run').click();
  assert.equal(get('resourcePanel').hidden,false);assert.equal(get('resourceBody').children.length,2);assert.equal(get('resourceExport').disabled,false);
  get('clearReference').click();assert.equal(get('resourcePanel').hidden,true);get('run').click();assert.equal(get('resourcePanel').hidden,false);
});
test('standalone monthly reconciliation filters and validates reference input',()=>{
  const get=bundledApp();get('reconcileTab').click();get('demo').click();
  assert.equal(get('reconcilePanel').hidden,false);assert.equal(get('reconcileMetrics').children.length,10);
  assert.equal(get('reconcileBody').children.length,1);
  assert.deepEqual(get('reconcileBody').children[0].children.slice(3,6).map(x=>x.textContent),['350','550','+200']);
  get('reconcileMeasure').value='actualCost';get('reconcileMeasure').listeners.change();
  assert.deepEqual(get('reconcileBody').children[0].children.slice(3,6).map(x=>x.textContent),['35,000','55,000','+20,000']);
  get('reconcileFilter').value='negativeMeasure';get('reconcileFilter').listeners.change();
  assert.match(get('reconcileBody').children[0].children[0].textContent,/No matching/);
  assert.equal(get('reconcileFilterExport').disabled,true);assert.equal(get('reconcileExport').disabled,false);
  get('clearReference').click();assert.equal(get('reconcilePanel').hidden,true);get('run').click();assert.match(get('status').textContent,/both previous and current/);
});
test('standalone preflight scans whole export and displays WBS finding',()=>{
  const get=bundledApp();get('preflightTab').click();get('demo').click();
  assert.equal(get('results').hidden,false);assert.equal(get('metrics').children.length,7);
  assert.equal(get('referenceWrap').hidden,true);assert.equal(get('currentSelectWrap').hidden,true);
  assert.ok(get('body').children.length>=1);assert.equal(get('export').disabled,false);
  get('auditTab').click();get('run').click();assert.equal(get('metrics').children.length,18);
});
test('standalone health scorecard supports custom limits and evidence export',()=>{
  const get=bundledApp();get('scorecardTab').click();get('demo').click();
  assert.equal(get('results').hidden,false);assert.equal(get('metrics').children.length,6);
  assert.equal(get('body').children.length,11);assert.equal(get('scoreEvidenceExport').hidden,false);assert.equal(get('scoreEvidenceExport').disabled,false);
  const high=()=>get('body').children.find(r=>r.children[0].textContent==='High total float');
  assert.equal(high().children[1].children[0].textContent,'Exceeds');
  get('scoreFloat').value='20';get('run').click();assert.equal(high().children[1].children[0].textContent,'Within limit');
  get('auditTab').click();assert.equal(get('scoreEvidenceExport').hidden,true);
});
test('standalone delay movement separates target movements and requires two exports',()=>{
  const get=bundledApp();get('delayTab').click();get('demo').click();assert.equal(get('results').hidden,false);
  assert.equal(get('metrics').children.length,10);
  const pipe=get('body').children.find(r=>r.children[0].textContent==='A130');
  assert.equal(pipe.children[3].children[0].textContent,'Slipped');
  assert.equal(pipe.children[4].textContent,'5');assert.equal(pipe.children[5].textContent,'Target only');
  get('clearReference').click();get('run').click();assert.match(get('status').textContent,/both previous and current/);
});
