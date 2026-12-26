/** Monthly performance calculations. Input values are period increments, not cumulatives. */
const EVM_REQUIRED=['period','planned_value','earned_value','actual_cost'];
const EVM_CASH=['planned_cash','actual_cash'];
function parsePerformanceLine(line,lineNo){
  const cells=[];let value='',quoted=false,closed=false;
  for(let i=0;i<line.length;i++){
    const c=line[i];
    if(quoted){
      if(c==='"'&&line[i+1]==='"'){value+='"';i++;}
      else if(c==='"'){quoted=false;closed=true;}
      else value+=c;
    }else if(c===','){cells.push(value.trim());value='';closed=false;}
    else if(c==='"'&&!closed&&!value.trim()){value='';quoted=true;}
    else if(c==='"'||(closed&&!/\s/.test(c)))throw new Error('Invalid CSV quoting at line '+lineNo+'.');
    else value+=c;
  }
  if(quoted)throw new Error('Unclosed CSV quote at line '+lineNo+'.');
  cells.push(value.trim());return cells;
}
function performanceAmount(value,field,lineNo,optional=false){
  if(value===''&&optional)return null;
  if(!/^\d+(?:\.\d+)?$/.test(value)||!Number.isFinite(Number(value))||Number(value)>1e15)
    throw new Error('Line '+lineNo+': '+field+' must be a nonnegative number without thousands separators (maximum 10^15).');
  return Number(value);
}
function monthlyIndex(period){
  const m=/^(\d{4})-(0[1-9]|1[0-2])$/.exec(period);
  return m && Number(m[1])>=1900 ? Number(m[1])*12+Number(m[2])-1:null;
}
export function parsePerformanceCSV(csv){
  const lines=String(csv).replace(/^\uFEFF/,'').split(/\r\n|\n|\r/).map((line,i)=>({line,lineNo:i+1})).filter(x=>x.line.trim());
  if(lines.length<2)throw new Error('Provide the CSV header and at least one monthly row.');
  if(lines.length>601)throw new Error('A maximum of 600 monthly periods is supported.');
  const cols=parsePerformanceLine(lines[0].line,lines[0].lineNo).map(x=>x.toLowerCase());
  if(new Set(cols).size!==cols.length||!EVM_REQUIRED.every(c=>cols.includes(c))||cols.some(c=>![...EVM_REQUIRED,...EVM_CASH].includes(c)))
    throw new Error('Use the exact CSV field names: period, planned_value, earned_value, actual_cost, and optionally planned_cash, actual_cash.');
  const hasCash=EVM_CASH.every(c=>cols.includes(c));
  if(EVM_CASH.some(c=>cols.includes(c))&&!hasCash)throw new Error('Include both cash columns or neither.');
  let previous=null,future=false;
  const rows=lines.slice(1).map(({line,lineNo})=>{
    const cells=parsePerformanceLine(line,lineNo);
    if(cells.length!==cols.length)throw new Error('Line '+lineNo+': incorrect number of columns.');
    const raw=Object.fromEntries(cols.map((c,i)=>[c,cells[i]]));
    const mi=monthlyIndex(raw.period);
    if(mi===null)throw new Error('Line '+lineNo+': period must be YYYY-MM (year 1900 or later).');
    if(previous!==null&&mi!==previous+1)throw new Error('Line '+lineNo+': periods must be unique, consecutive months in ascending order. Include zero-value months.');
    previous=mi;
    const planned=performanceAmount(raw.planned_value,'planned_value',lineNo);
    const earned=performanceAmount(raw.earned_value,'earned_value',lineNo,true);
    const actual=performanceAmount(raw.actual_cost,'actual_cost',lineNo,true);
    if((earned===null)!==(actual===null))throw new Error('Line '+lineNo+': earned_value and actual_cost must both be provided or both blank.');
    const reported=earned!==null;
    if(reported&&future)throw new Error('Line '+lineNo+': reported months cannot follow an unreported future month.');
    if(!reported)future=true;
    const plannedCash=hasCash?performanceAmount(raw.planned_cash,'planned_cash',lineNo):null;
    const actualCash=hasCash?performanceAmount(raw.actual_cash,'actual_cash',lineNo,true):null;
    if(hasCash&&((actualCash!==null)!==reported))throw new Error('Line '+lineNo+': actual_cash must be provided for reported months and blank for future months.');
    return {period:raw.period,planned,earned,actual,plannedCash,actualCash,reported};
  });
  return {rows,hasCash};
}
const performanceRatio=(n,d)=>d>0?n/d:null;
export function calculatePerformance(data,bac){
  const budget=Number(bac);
  if(!Number.isFinite(budget)||budget<=0||budget>1e15)throw new Error('Enter a positive BAC (Budget at Completion), maximum 10^15.');
  if(!data.rows?.length)throw new Error('No performance periods supplied.');
  let pv=0,ev=0,ac=0,pc=0,paid=0,last=null;
  const series=data.rows.map(r=>{
    pv+=r.planned;
    if(data.hasCash)pc+=r.plannedCash;
    if(r.reported){
      ev+=r.earned;ac+=r.actual;
      if(data.hasCash)paid+=r.actualCash;
      last={period:r.period,pv,ev,ac,plannedCash:data.hasCash?pc:null,actualCash:data.hasCash?paid:null};
    }
    return {period:r.period,planned_value:r.planned,earned_value:r.earned,actual_cost:r.actual,
      cumulative_pv:pv,cumulative_ev:r.reported?ev:null,cumulative_ac:r.reported?ac:null,
      sv:r.reported?ev-pv:null,cv:r.reported?ev-ac:null,spi:r.reported?performanceRatio(ev,pv):null,cpi:r.reported?performanceRatio(ev,ac):null,
      planned_cash:r.plannedCash,actual_cash:r.actualCash,cumulative_planned_cash:data.hasCash?pc:null,
      cumulative_actual_cash:data.hasCash&&r.reported?paid:null,cash_variance:data.hasCash&&r.reported?pc-paid:null};
  });
  const warnings=[];
  if(Math.abs(pv-budget)>0.01)warnings.push('Total planned value ('+pv.toFixed(2)+') differs from BAC. Verify input horizon and baseline scope.');
  if(!last)warnings.push('No reported months yet. Performance and forecast metrics are unavailable.');
  if(last&&last.ev>budget+0.01)warnings.push('Cumulative earned value exceeds BAC. Verify valuation; forecast metrics are suppressed.');
  if(last&&last.ac===0&&last.ev>0)warnings.push('Earned value is positive but cumulative actual cost is zero. CPI-based forecasts are unavailable.');
  const summary={bac:budget,totalPlanned:pv,reportPeriod:last?.period??null,pv:last?.pv??null,ev:last?.ev??null,ac:last?.ac??null,
    sv:null,cv:null,spi:null,cpi:null,earnedPercent:null,plannedPercent:null,eac:null,etc:null,vac:null,tcpi:null,
    plannedCash:last?.plannedCash??null,actualCash:last?.actualCash??null,cashVariance:null};
  if(last){
    const {pv,ev,ac}=last;
    summary.sv=ev-pv;summary.cv=ev-ac;
    summary.spi=performanceRatio(ev,pv);summary.cpi=performanceRatio(ev,ac);
    summary.earnedPercent=100*ev/budget;summary.plannedPercent=100*pv/budget;
    if(data.hasCash)summary.cashVariance=last.plannedCash-last.actualCash;
    if(ev<=budget+0.01){
      const remaining=Math.max(0,budget-ev);
      if(remaining===0){summary.eac=ac;summary.etc=0;summary.vac=budget-ac;}
      else if(summary.cpi!==null&&summary.cpi>0){
        summary.etc=remaining/summary.cpi;summary.eac=ac+summary.etc;summary.vac=budget-summary.eac;
      }
      if(budget-ac>0)summary.tcpi=remaining/(budget-ac);
    }
  }
  return {summary,series,warnings,hasCash:data.hasCash};
}
export const performanceDemoCSV=[
  'period,planned_value,earned_value,actual_cost,planned_cash,actual_cash',
  '2027-01,100000,80000,90000,90000,85000',
  '2027-02,150000,130000,145000,140000,130000',
  '2027-03,200000,170000,190000,180000,170000',
  '2027-04,250000,,,220000,',
  '2027-05,200000,,,210000,',
  '2027-06,100000,,,110000,'
].join('\n');
