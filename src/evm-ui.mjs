import {parsePerformanceCSV,calculatePerformance,performanceDemoCSV} from './evm.mjs';
import {toCSV} from './core.mjs';
const evmEl=id=>document.getElementById(id);
const evmText=(tag,value,klass)=>{const el=document.createElement(tag);el.textContent=String(value??'');if(klass)el.className=klass;return el;};
const evmMoney=new Intl.NumberFormat('en-US',{maximumFractionDigits:2,minimumFractionDigits:2});
const evmIndex=new Intl.NumberFormat('en-US',{maximumFractionDigits:3,minimumFractionDigits:2});
let evmResult=null;
function evmStatus(message,error=false){evmEl('evmStatus').textContent=message;evmEl('evmStatus').classList.toggle('error',error);}
function evmReset(){
  evmResult=null;evmEl('evmResults').hidden=true;evmEl('evmExport').disabled=true;
}
function evmFormat(n,style='money'){
  if(n===null||n===undefined)return 'N/A';
  return style==='percent'?evmIndex.format(n)+'%':style==='index'?evmIndex.format(n):evmMoney.format(n);
}
function evmRenderMetrics(s,hasCash){
  const unit=evmEl('evmCurrency').value.trim();
  const labels=[
    ['BAC',s.bac,'money'],['PV',s.pv,'money'],['EV',s.ev,'money'],['AC',s.ac,'money'],
    ['Schedule variance (SV)',s.sv,'money',true],['Cost variance (CV)',s.cv,'money',true],
    ['SPI',s.spi,'index'],['CPI',s.cpi,'index'],['Earned value / BAC',s.earnedPercent,'percent'],['Planned value / BAC',s.plannedPercent,'percent'],
    ['EAC (CPI trend)',s.eac,'money'],['ETC',s.etc,'money'],['VAC',s.vac,'money',true],['TCPI (to BAC)',s.tcpi,'index']
  ];
  if(hasCash)labels.push(['Planned cash to date',s.plannedCash,'money'],['Actual cash to date',s.actualCash,'money'],['Cash variance',s.cashVariance,'money']);
  evmEl('evmMetrics').replaceChildren(...labels.map(([label,n,style,variance])=>{
    const card=evmText('div','','metric');
    const value=evmText('strong',evmFormat(n,style)+(style==='money'&&n!==null&&unit?' '+unit:''));
    if(variance&&n!==null)value.classList.add(n<0?'evm-negative':n>0?'evm-positive':'neutral');
    card.append(evmText('span',label),value);return card;
  }));
}
const evmColumns=[
  ['period','Period'],['planned_value','Monthly PV'],['earned_value','Monthly EV'],['actual_cost','Monthly AC'],
  ['cumulative_pv','Cumulative PV'],['cumulative_ev','Cumulative EV'],['cumulative_ac','Cumulative AC'],
  ['sv','SV'],['cv','CV'],['spi','SPI'],['cpi','CPI']
];
const evmCashColumns=[['planned_cash','Planned cash'],['actual_cash','Actual cash'],['cumulative_planned_cash','Cum. planned cash'],['cumulative_actual_cash','Cum. actual cash'],['cash_variance','Cash variance']];
function evmRenderTable(result){
  const cols=[...evmColumns,...(result.hasCash?evmCashColumns:[])];
  const tr=evmText('tr','');cols.forEach(([,label])=>tr.append(evmText('th',label)));evmEl('evmHead').replaceChildren(tr);
  evmEl('evmBody').replaceChildren(...result.series.map(r=>{
    const row=evmText('tr','');
    for(const [field] of cols){const n=r[field];row.append(evmText('td',field==='period'?n:n===null?'—':evmFormat(n,['spi','cpi'].includes(field)?'index':'money')));}
    return row;
  }));
}
function evmDrawChart(canvas,data,lines){
  const width=canvas.clientWidth,height=canvas.clientHeight;if(width<50||height<50)return;
  const dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  const ctx=canvas.getContext('2d');if(!ctx)return;ctx.scale(dpr,dpr);ctx.clearRect(0,0,width,height);
  const l=62,r=14,t=12,b=32,W=Math.max(1,width-l-r),H=Math.max(1,height-t-b);
  const maxValue=Math.max(0,...lines.flatMap(x=>data.map(row=>row[x.key]??0)));
  // Nice linear ticks, with an origin and a nonzero scale even for an all-zero series.
  const rawStep=(maxValue||1)/4;
  const magnitude=10**Math.floor(Math.log10(rawStep)),scaled=rawStep/magnitude;
  const step=([1,2,2.5,5,10].find(v=>v>=scaled)||10)*magnitude,ceil=step*4;
  const x=i=>l+(data.length===1?W/2:W*i/(data.length-1)),y=v=>t+H-H*v/ceil;
  const axis=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1});
  ctx.font='11px system-ui';ctx.fillStyle='#526b79';ctx.textAlign='right';ctx.textBaseline='middle';ctx.strokeStyle='#dce4e9';ctx.lineWidth=1;
  for(let i=0;i<=4;i++){const yy=y(step*i);ctx.beginPath();ctx.moveTo(l,yy);ctx.lineTo(l+W,yy);ctx.stroke();ctx.fillText(axis.format(step*i),l-8,yy);}
  const stride=Math.max(1,Math.ceil(data.length/Math.max(2,Math.floor(W/85))));
  ctx.textAlign='center';ctx.textBaseline='top';
  const labelIndices=[...new Set([...data.map((_,i)=>i).filter(i=>i%stride===0&&i<data.length-stride/2),data.length-1])];
  for(const i of labelIndices)ctx.fillText(data[i].period,Math.min(width-24,Math.max(24,x(i))),t+H+8);
  for(const line of lines){
    ctx.strokeStyle=line.color;ctx.fillStyle=line.color;ctx.lineWidth=2.4;ctx.lineJoin='round';ctx.beginPath();let started=false;
    for(let i=0;i<data.length;i++){const n=data[i][line.key];if(n===null){started=false;continue;}if(started)ctx.lineTo(x(i),y(n));else{ctx.moveTo(x(i),y(n));started=true;}}
    ctx.stroke();
    if(data.length<=36)for(let i=0;i<data.length;i++){const n=data[i][line.key];if(n!==null){ctx.beginPath();ctx.arc(x(i),y(n),2.5,0,Math.PI*2);ctx.fill();}}
  }
}
function evmDraw(){
  if(!evmResult||evmEl('performancePanel').hidden)return;
  evmDrawChart(evmEl('evmChart'),evmResult.series,[{key:'cumulative_pv',color:'#3266a0'},{key:'cumulative_ev',color:'#0b866c'},{key:'cumulative_ac',color:'#b35e2b'}]);
  if(evmResult.hasCash)evmDrawChart(evmEl('evmCashChart'),evmResult.series,[{key:'cumulative_planned_cash',color:'#3266a0'},{key:'cumulative_actual_cash',color:'#b35e2b'}]);
}
function evmCalculate(){
  evmReset();
  try{
    const data=parsePerformanceCSV(evmEl('evmCSV').value);
    const result=calculatePerformance(data,evmEl('evmBAC').value);
    evmResult=result;
    evmEl('evmReportDate').textContent=result.summary.reportPeriod||'No reported periods';
    evmRenderMetrics(result.summary,result.hasCash);evmRenderTable(result);
    evmEl('evmWarnings').textContent=result.warnings.length?result.warnings.join(' '):'Inputs are user-supplied period increments. Forecasts use cumulative EVM at the last reported month.';
    evmEl('evmCashPanel').hidden=!result.hasCash;evmEl('evmResults').hidden=false;evmEl('evmExport').disabled=false;
    evmDraw();evmStatus('Calculated '+result.series.length+' monthly periods.');
  }catch(err){evmReset();evmStatus(err.message,true);}
}
function evmDownload(text,filename){
  const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
  const a=evmText('a','');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function initPerformanceUI(){
  evmEl('evmRun').onclick=evmCalculate;
  evmEl('evmDemo').onclick=()=>{evmEl('evmBAC').value='1000000';evmEl('evmCurrency').value='SAR';evmEl('evmCSV').value=performanceDemoCSV;evmEl('evmFile').value='';evmCalculate();};
  evmEl('evmTemplate').onclick=()=>evmDownload(performanceDemoCSV,'monthly-performance-sample.csv');
  evmEl('evmExport').onclick=()=>{
    if(!evmResult)return;
    const cols=[...evmColumns,...(evmResult.hasCash?evmCashColumns:[])].map(([f])=>f);
    evmDownload(toCSV(evmResult.series.map(r=>Object.fromEntries(cols.map(c=>[c,typeof r[c]==='number'?Number(r[c].toFixed(6)):r[c]]))),cols),'monthly-performance-report.csv');
  };
  for(const id of ['evmCSV','evmBAC','evmCurrency'])evmEl(id).addEventListener('input',()=>{evmReset();evmStatus('Inputs changed. Recalculate performance.');});
  evmEl('evmFile').addEventListener('change',async e=>{
    const file=e.target.files[0];if(!file)return;evmReset();
    try{if(file.size>2*1024*1024)throw new Error('CSV exceeds 2 MB.');evmEl('evmCSV').value=await file.text();evmStatus('CSV imported. Calculate performance.');}
    catch(err){evmStatus(err.message,true);}
  });
  window.addEventListener('resize',evmDraw);
}
export function showPerformanceUI(){evmDraw();}
