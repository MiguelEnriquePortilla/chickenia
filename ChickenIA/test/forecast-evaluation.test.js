'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {archive,evaluate,summary}=require('../lib/forecast-evaluation');
const day=i=>new Date(Date.UTC(2026,11,27+i)).toISOString().slice(0,10);
function add(list,i,cents=12000){
  const stamp=day(i)+'T13:00:00Z';
  const packet=archive(list,{through:day(i-1),rows:[[day(i-1),100,cents]],
    forecasts:[[day(i+1),90,10000],[day(i),90,10000]]},stamp);
  list.push({stamp,packet});
  return packet;
}
test('first issue, distinct legacy model, late launch and missing days',()=>{
 const list=[];
 const legacy={target:day(-1),cents:11000,tickets:96};
 add(list,0);
 add(list,1);
 list[1].packet.forecasts[1][2]=99999;
 const packet=add(list,2);
 assert.equal(packet.results.length,1);
 assert.equal(packet.results[0].diff,2000);
 const results=evaluate(list,legacy,day(1));
 assert.deepEqual(results.map(r=>[r.model,r.advance]),[['FI-006',true],['FI-006',false],['FI-010',true]]);
 assert.equal(summary(results,day(1)).windows[0].count,1);
 assert.equal(summary(results,day(8)).windows[0].count,0);
 assert.equal(summary([],day(0)).windows[0].wape,undefined);
});
test('weighted error, bias and absolute error differ',()=>{
 const list=[];
 for(let i=0;i<=3;i++)add(list,i,i===3?8000:14000);
 const w=summary(evaluate(list,null,day(2)),day(2)).windows[0];
 assert.equal(w.wape,6000/22000);
 assert.equal(w.bias,2000/22000);
 assert.equal(w.ticketWape,.1);
});
test('parallel correction uses only completed days, is capped, and keeps original',()=>{
 const list=[];
 for(let i=0;i<8;i++)assert.deepEqual(add(list,i).trial,{});
 const issued=add(list,8);
 assert.equal(issued.trial[day(9)],10500);
 assert.equal(issued.forecasts[0][2],10000);
 add(list,9);
 add(list,10,9000);
 const w=summary(evaluate(list,null,day(9)),day(9)).windows[1];
 assert.equal(w.trialCount,1);
 assert.equal(w.trialWape,1500/9000);
 assert.equal(w.pairedWape,1000/9000);
});
test('Mexico midnight and duplicate observations',()=>{
 const packet={rows:[],forecasts:[[day(1),90,10000]]};
 const list=[{stamp:day(1)+'T05:59:59Z',packet}];
 add(list,2); add(list,2,50000);
 const [r]=evaluate(list,null,day(1));
 assert.equal(r.advance,true);
 assert.equal(r.real.cents,12000);
});