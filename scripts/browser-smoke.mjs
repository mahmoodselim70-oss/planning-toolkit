/** Integration smoke checks against a real headless Chromium/Chrome via its local CDP. */
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:http';
import {demoXER,updatedDemoXER} from '../src/demo.mjs';
import {performanceDemoCSV} from '../src/evm.mjs';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const chrome=process.env.CHROME_BIN||['google-chrome','google-chrome-stable','chromium','chromium-browser'].map(c=>spawnSync('which',[c],{encoding:'utf8'}).stdout.trim()).find(Boolean);
if(!chrome)throw new Error('Chrome not found; set CHROME_BIN.');
const directory=await mkdtemp(join(tmpdir(),'pt-browser-'));
const proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+join(directory,'profile'),'about:blank'],{stdio:['ignore','ignore','pipe']});
let stderr='',socket,server;
proc.stderr.on('data',b=>{stderr=(stderr+b).slice(-4000);});
const knownFiles=new Set(['index.html','standalone.html','src/app.mjs','src/core.mjs','src/demo.mjs','src/evm.mjs','src/evm-ui.mjs','src/analysis.mjs','src/analysis-ui.mjs','src/reconcile.mjs','src/reconcile-ui.mjs','src/preflight.mjs','src/scorecard.mjs','src/delay.mjs','src/style.css']);
async function until(fn,description,timeout=15000){
  const end=Date.now()+timeout;
  while(Date.now()<end){try{const x=await fn();if(x)return x;}catch{}if(proc.exitCode!==null)throw new Error('Browser exited: '+stderr);await pause(120);}
  throw new Error('Timed out: '+description+'\n'+stderr);
}
try{
  const port=await until(async()=>Number((await readFile(join(directory,'profile','DevToolsActivePort'),'utf8')).split('\n')[0]),'DevTools port');
  const tab=await until(async()=>{const x=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();return x.find(t=>t.type==='page');},'page target');
  socket=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok,no)=>{socket.addEventListener('open',ok,{once:true});socket.addEventListener('error',no,{once:true});});
  const pending=new Map(),exceptions=[];let seq=0;
  socket.addEventListener('message',event=>{
    const m=JSON.parse(event.data);
    if(m.id&&pending.has(m.id)){const p=pending.get(m.id);clearTimeout(p.timer);pending.delete(m.id);m.error?p.no(new Error(JSON.stringify(m.error))):p.ok(m.result);}
    if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.text);
  });
  const call=(method,params={})=>new Promise((ok,no)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);no(new Error('CDP timeout: '+method));},12000);pending.set(id,{ok,no,timer});socket.send(JSON.stringify({id,method,params}));});
  await call('Runtime.enable');await call('Page.enable');await call('DOM.enable');
  const evaluate=async expression=>{
    const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
    return result.result.value;
  };
  const navigate=async url=>{
    const r=await call('Page.navigate',{url});if(r.errorText)throw new Error(r.errorText);
    await until(()=>evaluate("location.href==="+JSON.stringify(url)+" && document.readyState==='complete' && typeof document.getElementById('demo')?.onclick==='function'"),'app initialization');
  };
  const click=async id=>evaluate("document.getElementById("+JSON.stringify(id)+").click(); true");
  const check=async(expression,message)=>assert.equal(await evaluate(expression),true,message);
  const setFile=async(selector,path)=>{
    const doc=await call('DOM.getDocument');const {nodeId}=await call('DOM.querySelector',{nodeId:doc.root.nodeId,selector});
    await call('DOM.setFileInputFiles',{nodeId,files:[path]});
  };
  const checkArabicImport=async()=>{
    const fixture=(hex)=>Buffer.concat([
      Buffer.from('%T\tPROJECT\r\n%F\tproj_id\tproj_short_name\r\n%R\t100\tSynthetic\r\n%T\tTASK\r\n%F\ttask_id\tproj_id\ttask_code\ttask_name\r\n%R\t1\t100\tA100\t'),
      Buffer.from(hex,'hex'),Buffer.from('\r\n')
    ]);
    const current=join(directory,'arabic-current.xer'),reference=join(directory,'arabic-reference.xer');
    await writeFile(current,fixture('c5dacfc7cf20e6cbc7c6de20c7e1cad3e1ede3'));
    await writeFile(reference,fixture('cdddd120c7e1cee4cfde'));
    await click('compareTab');
    const changeEncoding=async value=>evaluate("document.getElementById('xerEncoding').value="+JSON.stringify(value)+"; document.getElementById('xerEncoding').dispatchEvent(new Event('change')); true");
    await changeEncoding('windows-1256');
    await setFile('#currentFile',current);
    await until(()=>evaluate("document.getElementById('currentName').textContent==='arabic-current.xer'"),'Arabic current file');
    await setFile('#referenceFile',reference);
    await until(()=>evaluate("document.getElementById('referenceName').textContent==='arabic-reference.xer'"),'Arabic reference file');
    await click('run');
    await check("!document.getElementById('results').hidden && document.querySelector('#body').textContent.includes('إعداد وثائق التسليم') && document.querySelector('#body').textContent.includes('حفر الخندق')",'Windows-1256 exact activity names in both schedules');
    await changeEncoding('auto');
    await check("document.getElementById('results').hidden && document.getElementById('export').disabled && document.getElementById('currentFile').value==='' && document.getElementById('referenceFile').value==='' && document.getElementById('currentName').textContent==='No XER selected' && document.getElementById('referenceName').textContent==='No XER selected'",'encoding change clears both schedules and results');
    await click('run');
    await check("document.getElementById('status').textContent.includes('Select the current XER file first')",'no stale comparison after encoding change');
  };
  server=createServer(async(req,res)=>{
    const path=String(req.url).split('?')[0].replace(/^\//,'')||'index.html';
    if(!knownFiles.has(path)){res.writeHead(404);res.end();return;}
    try{const data=await readFile(resolve(path));res.setHeader('Content-Type',path.endsWith('.mjs')?'text/javascript':path.endsWith('.css')?'text/css':'text/html');res.end(data);}
    catch{res.writeHead(500);res.end();}
  });
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await navigate('http://127.0.0.1:'+server.address().port+'/');
  await check("document.querySelector('.community-links a[href$=\"/issues/6\"]')?.textContent==='Share feedback' && document.querySelector('.community-links a[lang=ar]')!==null",'community links and Arabic guide');
  await click('demo');
  await check("!document.getElementById('results').hidden && document.querySelectorAll('#metrics .metric').length===18",'health check sample');
  await click('preflightTab');await click('run');await check("!document.getElementById('results').hidden && document.querySelector('#body').textContent.includes('Unresolved activity WBS')",'whole-export preflight');
  await click('scorecardTab');await click('run');await check("!document.getElementById('results').hidden && document.querySelector('#body').textContent.includes('High total float') && document.querySelector('#body').textContent.includes('Exceeds')",'health scorecard');
  await click('compareTab');await click('run');
  await check("!document.getElementById('results').hidden && document.querySelector('#body').textContent.includes('Lag modified')",'compare sample');
  await click('delayTab');await click('run');await check("!document.getElementById('results').hidden && document.querySelector('#body').textContent.includes('Target only') && document.querySelector('#body').textContent.includes('Slipped')",'update delay movement');
  await click('timelineTab');await click('run');
  await check("!document.getElementById('timelinePanel').hidden && document.querySelectorAll('#ganttRows .gantt-row').length===7 && !document.getElementById('logicTableWrap').hidden",'timeline and CPM');
  await click('scenarioRun');await check("!document.getElementById('scenarioTableWrap').hidden && document.querySelectorAll('#scenarioMetrics .metric').length===8",'delay scenario');
  await click('riskRun');await check("!document.getElementById('riskDistribution').hidden && document.querySelectorAll('#riskMetrics .metric').length===6",'risk distribution');
  await click('resourcesTab');await click('run');await check("!document.getElementById('resourcePanel').hidden && document.querySelectorAll('#resourceBody tr').length===2",'resource report');
  await click('reconcileTab');await click('run');
  await check("!document.getElementById('reconcilePanel').hidden && document.querySelector('#reconcileBody').textContent.includes('EXC') && document.querySelector('#reconcileBody').textContent.includes('+200')",'activity-resource update reconciliation');
  // Exercise the actual file input route and verify uploaded text is not inserted as HTML.
  const xer=join(directory,'sample.xer');await writeFile(xer,updatedDemoXER.replace('Prepare handover documents','<img src=x onerror=alert(1)>'));
  await click('auditTab');await setFile('#currentFile',xer);
  await until(()=>evaluate("document.getElementById('status').textContent.includes('loaded')"),'XER file read');
  await click('run');
  await check("!document.getElementById('results').hidden && document.querySelector('#body img')===null && document.querySelector('#body').textContent.includes('<img src=x onerror=alert(1)>')",'untrusted XER text escaped');
  await checkArabicImport();
  await click('demo');
  // EVM CSV file input and downloadable data.
  const csv=join(directory,'monthly.csv');await writeFile(csv,performanceDemoCSV);
  await click('performanceTab');await setFile('#evmFile',csv);
  await until(()=>evaluate("document.getElementById('evmStatus').textContent.includes('imported')"),'CSV upload');
  await click('evmRun');await check("!document.getElementById('evmResults').hidden && document.getElementById('evmChart').width>0 && document.querySelectorAll('#evmBody tr').length===6",'EVM calculation and chart');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await check("document.documentElement.scrollWidth <= innerWidth + 2",'mobile EVM horizontal overflow');
  await click('timelineTab');await click('run');await check("document.documentElement.scrollWidth <= innerWidth + 2",'mobile timeline horizontal overflow');
  await click('reconcileTab');await click('run');await check("!document.getElementById('reconcilePanel').hidden && document.documentElement.scrollWidth <= innerWidth + 2",'mobile reconciliation horizontal overflow');
  // The inline standalone edition must also boot directly from disk.
  await navigate(pathToFileURL(resolve('standalone.html')).href);await click('performanceTab');await click('evmDemo');
  await check("!document.getElementById('evmResults').hidden && document.getElementById('evmReportDate').textContent==='2027-03'",'offline standalone EVM');
  await click('reconcileTab');await click('demo');
  await check("!document.getElementById('reconcilePanel').hidden && document.querySelector('#reconcileBody').textContent.includes('+200')",'offline standalone reconciliation');
  await evaluate("document.getElementById('reconcileMeasure').value='actualCost'; document.getElementById('reconcileMeasure').dispatchEvent(new Event('change')); true");
  await check("document.querySelector('#reconcileBody').textContent.includes('+20,000')",'offline actual cost measure switch');
  await checkArabicImport();
  await check("document.documentElement.scrollWidth <= innerWidth + 2",'mobile encoding control horizontal overflow');
  assert.deepEqual(exceptions,[],'uncaught page exceptions');
  console.log('Browser smoke checks passed: all review tabs, real file import, escaped uploaded text, responsive layout and local standalone execution.');
}finally{
  socket?.close();if(server)await new Promise(ok=>server.close(ok));proc.kill();await pause(250);await rm(directory,{recursive:true,force:true});
}
