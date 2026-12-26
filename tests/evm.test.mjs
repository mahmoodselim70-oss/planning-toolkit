import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePerformanceCSV,calculatePerformance,performanceDemoCSV} from '../src/evm.mjs';
const h='period,planned_value,earned_value,actual_cost';
const calc=(csv,bac)=>calculatePerformance(parsePerformanceCSV(csv),bac);
const close=(a,b)=>assert.ok(Math.abs(a-b)<0.000001,`Expected ${a} ≈ ${b}`);
test('demo reports cumulative EVM and cash separately',()=>{
  const r=calc(performanceDemoCSV,1000000),s=r.summary;
  assert.equal(s.reportPeriod,'2027-03');assert.equal(s.pv,450000);assert.equal(s.ev,380000);assert.equal(s.ac,425000);
  assert.equal(s.sv,-70000);assert.equal(s.cv,-45000);close(s.spi,380000/450000);close(s.cpi,380000/425000);
  close(s.eac,1000000/s.cpi);close(s.etc,s.eac-425000);close(s.vac,1000000-s.eac);close(s.tcpi,620000/575000);
  assert.equal(s.earnedPercent,38);assert.equal(s.plannedPercent,45);assert.equal(s.plannedCash,410000);assert.equal(s.actualCash,385000);assert.equal(s.cashVariance,25000);
  assert.equal(r.warnings.length,0);
});
test('future months retain planned curve without inventing future earned or actual values',()=>{
  const r=calc(performanceDemoCSV,1000000);
  assert.equal(r.series[5].cumulative_pv,1000000);assert.equal(r.series[3].cumulative_ev,null);
  assert.equal(r.series[3].cumulative_ac,null);assert.equal(r.series[5].cumulative_actual_cash,null);
  assert.equal(r.series[5].cumulative_planned_cash,950000);
});
test('all future periods yield no EVM forecast but preserve planned profile',()=>{
  const r=calc(h+'\n2027-01,100,,\n2027-02,100,,',200);
  assert.equal(r.summary.reportPeriod,null);assert.equal(r.summary.cpi,null);assert.equal(r.summary.eac,null);
  assert.equal(r.series[1].cumulative_pv,200);assert.ok(r.warnings.some(s=>s.includes('No reported')));
});
test('zero incurred cost suppresses CPI and trend forecast',()=>{
  const r=calc(h+'\n2027-01,100,20,0',100);
  assert.equal(r.summary.cpi,null);assert.equal(r.summary.eac,null);assert.ok(r.warnings.some(s=>s.includes('zero')));
});
test('zero planned value suppresses SPI without suppressing cost variance',()=>{
  const r=calc(h+'\n2027-01,0,3,4\n2027-02,10,,',10);
  assert.equal(r.summary.spi,null);assert.equal(r.summary.cv,-1);
});
test('completed scope forecasts actual cost and zero remaining work',()=>{
  const r=calc(h+'\n2027-01,100,100,110',100);
  assert.equal(r.summary.eac,110);assert.equal(r.summary.etc,0);assert.equal(r.summary.vac,-10);assert.equal(r.summary.tcpi,null);
});
test('earned value beyond BAC suppresses forecast instead of guessing',()=>{
  const r=calc(h+'\n2027-01,100,110,100',100);
  assert.equal(r.summary.eac,null);assert.ok(r.warnings.some(s=>s.includes('exceeds BAC')));
});
test('plan horizon mismatch is explicit',()=>{
  const r=calc(h+'\n2027-01,50,20,25',100);
  assert.ok(r.warnings.some(s=>s.includes('differs from BAC')));
});
test('reject incomplete, invalid, negative or formatted money fields',()=>{
  for(const row of ['2027-01,10,5,','2027-01,10,,5','2027-01,-1,0,0','2027-01,10,abc,0','2027-01,"1,000",0,0'])
    assert.throws(()=>parsePerformanceCSV(h+'\n'+row));
});
test('reject invalid monthly periods, duplicates, gaps, out-of-order and actual after future',()=>{
  for(const rows of ['2027-13,4,2,1','2027-01,4,2,1\n2027-01,4,2,1','2027-01,4,2,1\n2027-03,4,2,1','2027-02,4,2,1\n2027-01,4,2,1','2027-01,4,,\n2027-02,4,2,1'])
    assert.throws(()=>parsePerformanceCSV(h+'\n'+rows));
});
test('CSV parser handles BOM, CRLF, quoted fields and reordered headers',()=>{
  const p=parsePerformanceCSV('\uFEFFactual_cost,period,earned_value,planned_value\r\n"12","2027-01","10","20"');
  assert.equal(p.rows[0].planned,20);assert.equal(p.rows[0].actual,12);assert.equal(p.hasCash,false);
});
test('cash columns must be paired and reported values aligned with EVM',()=>{
  assert.throws(()=>parsePerformanceCSV(h+',planned_cash\n2027-01,1,1,1,1'));
  assert.throws(()=>parsePerformanceCSV(h+',planned_cash,actual_cash\n2027-01,1,1,1,1,'));
  assert.throws(()=>parsePerformanceCSV(h+',planned_cash,actual_cash\n2027-01,1,,,1,1'));
});
test('reject invalid BAC',()=>{
  for(const b of [0,-1,'',Infinity])assert.throws(()=>calc(h+'\n2027-01,10,10,10',b),/BAC/);
});
test('zero-value months are real reported periods and December rolls to January',()=>{
  const r=calc(h+'\n2026-12,0,0,0\n2027-01,10,1,1',10);
  assert.equal(r.series[0].cumulative_ev,0);assert.equal(r.summary.reportPeriod,'2027-01');
});
