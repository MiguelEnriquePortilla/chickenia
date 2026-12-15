'use strict';
const {today}=require('./inventory-domain');
const offset=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
const pair=r=>Array.isArray(r)&&r.length===2&&r.every(x=>Number.isSafeInteger(x)&&x>0);
function valid(race,day,packet){
  const {target,predictions}=race;
  return target===offset(day,1)&&packet.through===offset(target,-2)&&
    Array.isArray(predictions)&&predictions.length===10&&predictions.every(pair)&&
    packet.forecasts.some(([d,n,c])=>d===target&&n===predictions[5][0]&&c===predictions[5][1]);
}
function rounds(packets){
  const actual=new Map(),out=[];
  for(const {packet,stamp} of packets){
    for(const [date,n,c] of packet.rows){
      if(!actual.has(date)&&date<today(new Date(stamp)))actual.set(date,[n,c]);
    }
    if(packet.race)out.push(packet.race);
  }
  return out.map(r=>({...r,actual:actual.get(r.target)||null})).sort((a,b)=>b.target.localeCompare(a.target));
}
function losses(days,packets){
  // FI-010 starts with the original backtest, then learns from completed rounds.
  const data=Object.entries(days).map(([target,r])=>({target,
    actual:[r.real[0],Math.round(r.real[1]*100)],
    predictions:Array.from({length:9},(_,i)=>{const p=r['FI-00'+(i+1)];return [p[0],Math.round(p[1]*100)]})}));
  return data.concat(rounds(packets).filter(r=>r.actual).reverse()).map(({target,actual,predictions})=>
    [target,...[0,1].map(j=>predictions.slice(0,9).map(p=>Math.abs(p[j]-actual[j])))]);
}
function board(packets,day){
  const all=rounds(packets);
  const closed=all.filter(r=>r.actual&&r.target<day);
  const scores=Array.from({length:10},(_,i)=>({wins:0,error:0}));
  let volume=0;
  const results=closed.map(({target,predictions,actual})=>{
    const errors=predictions.map(p=>Math.abs(p[1]-actual[1]));
    const min=Math.min(...errors),winners=[];
    volume+=actual[1];
    errors.forEach((e,i)=>{
      scores[i].error+=e;
      if(e===min){scores[i].wins++;winners.push(i)}
    });
    return {target,predictions,actual,winners};
  });
  return {current:all.find(r=>r.target===day)||null,next:all.find(r=>r.target===offset(day,1))||null,
    closed:results.slice(0,90),count:closed.length,
    scores:scores.map(s=>({wins:s.wins,wape:volume?s.error/volume:null}))};
}
module.exports={valid,board,losses};