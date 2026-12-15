'use strict';
const {today}=require('./inventory-domain');
const since=(day,n)=>new Date(Date.parse(day)-(n-1)*86400000).toISOString().slice(0,10);

// Use the first issue and first closed observation. Never backfill predictions.
function evaluate(packets,legacy,through){
  const issued=new Map(),actual=new Map();
  if(legacy)issued.set(legacy.target,{model:'FI-010',tickets:legacy.tickets,cents:legacy.cents,advance:true});
  for(const {packet,stamp} of packets){
    const issueDay=today(new Date(stamp));
    for(const [d,tickets,cents] of packet.forecasts){
      if(d<issueDay||issued.has(d))continue;
      issued.set(d,{model:'FI-006',tickets,cents,advance:d>issueDay,trial:packet.trial?.[d]});
    }
    for(const [d,tickets,cents] of packet.rows){
      if(d<=through && d<issueDay && !actual.has(d))actual.set(d,{tickets,cents});
    }
  }
  const scores=[];
  for(const [day,pred] of issued){
    const real=actual.get(day);
    if(!real)continue;
    const diff=real.cents-pred.cents;
    scores.push({day,...pred,real,diff,error:Math.abs(diff)/real.cents});
  }
  return scores.sort((a,b)=>b.day.localeCompare(a.day));
}
const eligible=r=>r.model==='FI-006'&&r.advance;
const sum=(rows,fn)=>rows.reduce((total,r)=>total+fn(r),0);
function summary(scores,through){
  const windows=[7,30,90].map(days=>{
    const rows=scores.filter(r=>eligible(r)&&r.day>=since(through,days));
    const total=sum(rows,r=>r.real.cents);
    if(!total)return {days,count:0};
    const trials=rows.filter(r=>r.trial);
    const base=sum(trials,r=>r.real.cents);
    return {days,count:rows.length,wape:sum(rows,r=>Math.abs(r.diff))/total,
      bias:sum(rows,r=>r.diff)/total,
      ticketWape:sum(rows,r=>Math.abs(r.real.tickets-r.tickets))/sum(rows,r=>r.real.tickets),
      trialCount:trials.length,
      trialWape:base?sum(trials,r=>Math.abs(r.real.cents-r.trial))/base:null,
      pairedWape:base?sum(trials,r=>Math.abs(r.diff))/base:null};
  });
  return {through,windows,recent:scores.filter(r=>r.day>=since(through,90)),sample:training(scores,through).length};
}
function training(scores,through){
  return scores.filter(r=>eligible(r)&&r.day>=since(through,28));
}
// Test a conservative bias correction alongside the published number.
function archive(packets,data,stamp){
  const previous=packets.at(-1)?.packet.through;
  const scores=evaluate([...packets,{packet:data,stamp}],null,data.through);
  const results=scores.filter(r=>!previous||r.day>previous);
  const sample=training(scores,data.through);
  const trial={};
  if(sample.length>=7){
    const adjustment=Math.max(-.05,Math.min(.05,sum(sample,r=>r.diff)/sum(sample,r=>r.cents)/2));
    for(const [day,,cents] of data.forecasts){
      if(day>today(new Date(stamp)))trial[day]=Math.round(cents*(1+adjustment));
    }
  }
  return {...data,results,trial};
}
module.exports={evaluate,summary,archive};