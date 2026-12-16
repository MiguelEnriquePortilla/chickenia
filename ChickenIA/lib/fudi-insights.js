'use strict';
const crypto=require('node:crypto');
const {today}=require('./inventory-domain');
const offset=(iso,n)=>new Date(Date.parse(iso)+n*86400000).toISOString().slice(0,10);
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const label=v=>typeof v==='string'&&v.length<=160;
const finite=Number.isFinite;
function validate({day,kind,result:r},date){
 if(day!==date||!r||typeof r!=='object')return false;
 if(kind==='check')return true;
 if(kind==='mix'){
  if(r.end!==offset(day,-1)||r.start!==offset(day,-28)||r.previous!==offset(day,-56)||
    !natural(r.tickets)||!r.tickets||!Array.isArray(r.rows)||!r.rows.length||r.rows.length>250||
    !Array.isArray(r.families)||r.families.length>12)return false;
  const ids=new Set();
  for(const x of r.rows){
   if(!x||!label(x.name)||!x.name.trim()||!natural(x.id)||ids.has(x.id)||typeof x.promo!=='boolean'||
    !['n','was','paid','old','days'].every(k=>natural(x[k]))||x.days>28||(!x.n&&!x.was))return false;
   ids.add(x.id);
  }
  return r.families.every(f=>f&&label(f.name)&&Array.isArray(f.ids)&&f.ids.length>=2&&
   new Set(f.ids).size===f.ids.length&&f.ids.every(id=>ids.has(id))&&natural(f.count)&&
   natural(f.shared)&&f.shared<=f.count&&f.count<=r.tickets);
 }
 if(kind==='ranking'){
  const list=(xs,ok,max=5)=>Array.isArray(xs)&&xs.length<=max&&xs.every(x=>x&&label(x.name)&&x.name.trim()&&ok(x));
  if(r.breakdown!==undefined&&(!list(r.breakdown,x=>natural(x.paid)&&natural(x.old)&&label(x.cat),300)||
   r.breakdown.reduce((n,x)=>n+x.paid,0)!==r.items||r.breakdown.reduce((n,x)=>n+x.old,0)!==r.previousItems))return false;
  return r.end===offset(day,-1)&&r.start===offset(day,-28)&&r.previous===offset(day,-56)&&
   natural(r.total)&&r.total>0&&natural(r.items)&&r.items>0&&natural(r.previousItems)&&r.previousItems>0&&
   list(r.units,x=>natural(x.n)&&x.n>0)&&list(r.sales,x=>natural(x.n)&&x.n>0)&&
   list(r.gains,x=>natural(x.n)&&natural(x.was)&&x.was>0&&x.n>x.was)&&
   list(r.cuts,x=>natural(x.n)&&natural(x.was),8)&&list(r.breast,x=>natural(x.n)&&natural(x.was),1);
 }
 if(kind==='margin')return r.end===offset(day,-1)&&[r.now,r.before].every(p=>p&&label(p.name)&&p.sales>0&&
  ['sales','items','cost','missing','productSales','productCost'].every(k=>natural(p[k]))&&p.productSales<=p.items&&p.productCost<=p.cost);
 if(kind==='restock'){
  const seen=new Set();
  return r.end===offset(day,-1)&&['moves','counts','buys'].every(k=>typeof r[k]==='boolean')&&
   Array.isArray(r.rows)&&r.rows.length>0&&r.rows.length<=400&&r.rows.every(x=>{
    if(!x||!label(x.id)||!x.id||seen.has(x.id)||!label(x.name)||!x.name.trim()||!label(x.unit))return false;
    seen.add(x.id);
    return finite(x.qty)&&finite(x.cost)&&x.cost>=0&&[0,15,30,60,90].includes(x.idle)&&
     ['three','six','week','out','inbound','close','sent','bought','price','physical'].every(k=>x[k]===null||finite(x[k]))&&
     (x.counted===null?x.physical===null:finite(x.physical)&&typeof x.counted==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.counted)&&x.counted<=day);
   });
 }
 if(kind==='stock')return natural(r.count)&&label(r.name)&&finite(r.qty)&&label(r.unit)&&(r.count?r.qty<0:r.qty===0);
 if(kind==='cost'){
  const w=r.winner;
  if(r.rows!==undefined){
   const purchase=x=>x&&label(x.name)&&label(x.unit)&&label(x.id)&&
    ['old','prior','paid','qty'].every(k=>finite(x[k])&&x[k]>=0);
   if(!natural(r.skipped)||!Array.isArray(r.rows)||r.rows.length!==r.matched||
    !r.rows.every(x=>purchase(x)&&Math.min(x.old,x.prior,x.paid,x.qty)>0)||
    !Array.isArray(r.poultry)||!r.poultry.every(x=>purchase(x)&&x.unit==='p'&&['84','267','268'].includes(x.id))||
    !Array.isArray(r.dishes)||!r.dishes.every(d=>d&&label(d.name)&&['267','268'].includes(d.kind)&&
     natural(d.units)&&d.units>0&&natural(d.cents)&&d.cents>0&&natural(d.pieces)&&d.pieces>0&&d.pieces<=12))return false;
  }
  return r.start===offset(day,-14)&&r.end===offset(day,-1)&&natural(r.matched)&&
   (r.matched?!!w&&label(w.name)&&label(w.unit)&&finite(w.before)&&w.before>0&&finite(w.after)&&w.after>0:w===null);
 }
 const end=offset(day,-1);
 if(kind==='menu'&&r.hourly!==undefined){
  const cells=new Set();
  let count=0;
  if(!Array.isArray(r.hourly)||!r.hourly.length)return false;
  for(const row of r.hourly){
   if(!Array.isArray(row)||row.length!==4||!row.every(natural))return false;
   const [d,h,n,v]=row,k=d*24+h;
   if(d>=28||h>=24||!n||!v||cells.has(k))return false;
   cells.add(k);count+=n;
  }
  if(count!==r.tickets)return false;
  if(r.news!=null&&(!Array.isArray(r.news)||r.news.length>3||!r.news.every(a=>a&&label(a.title)&&label(a.source)&&
   typeof a.url==='string'&&a.url.length<=1200&&a.url.startsWith('https://news.google.com/rss/articles/')&&
   label(a.date)&&a.date<=day&&a.date>=offset(day,-60))))return false;
 }
 if(kind==='menu'&&r.offers!==undefined){
  const quote=x=>x.quote==null||(natural(x.quote.price)&&x.quote.price>0&&
   (x.quote.cost===null||(natural(x.quote.cost)&&x.quote.cost>0)));
  if(!Array.isArray(r.offers)||r.offers.length>10||!r.offers.every(p=>p&&quote(p)&&label(p.name)&&p.name.trim()&&
   natural(p.base)&&p.base>=100&&p.base<=r.tickets-100&&Array.isArray(p.sides)&&p.sides.length&&
   p.sides.every(x=>x&&quote(x)&&label(x.name)&&x.name.trim()&&natural(x.both)&&x.both>0&&x.both<=p.base&&
    natural(x.other)&&x.other<=r.tickets-p.base&&natural(x.paid)&&x.paid>0)))return false;
 }
 return kind==='menu'&&r.end===end&&r.start===offset(day,-28)&&
 ['top','low','focus','leader','pair'].every(k=>label(r[k]))&&
 ['tickets','review','units','least','leaderCents','cents','base','both','peak','peakOrders','slot','orders'].every(k=>natural(r[k]))&&
 r.peak<24&&r.slot<24&&r.orders<=r.peakOrders&&r.peakOrders<=r.tickets&&r.base>0&&r.both<=r.base&&r.base<=r.tickets;
}
async function save(req,res,key,sql){
 let data;
 try{
  const {insights,signature}=req.body;
  if(typeof insights!=='string'||insights.length>160000||!crypto.verify(null,Buffer.from('insights:'+insights),key,Buffer.from(signature,'base64')))throw Error();
  data=JSON.parse(insights);
  if(!validate(data,today(new Date())))throw Error();
 }catch{return res.status(403).json({error:'Invalid insight'});}
 const db=sql();
 await db('CREATE TABLE IF NOT EXISTS chickenia_fudi_insights (kind text PRIMARY KEY, day date NOT NULL, result jsonb NOT NULL, updated timestamptz NOT NULL DEFAULT now())',[]);
 if(data.kind==='check'){
  const [row]=await db("SELECT result->>'end' AS last,result->>'start' AS first FROM chickenia_fudi_insights WHERE kind='menu' AND result->'hourly' IS NOT NULL AND result->'offers' IS NOT NULL AND (jsonb_array_length(result->'offers')=0 OR result->'offers'->0->'quote'->>'price' IS NOT NULL) AND EXISTS (SELECT 1 FROM chickenia_fudi_insights m WHERE m.kind='mix' AND m.day=chickenia_fudi_insights.day)",[]);
  return res.status(200).json({start:row?.first||null,end:row?.last||null});
 }
 await db('INSERT INTO chickenia_fudi_insights(kind,day,result) VALUES ($1,$2,$3::jsonb) ON CONFLICT(kind) DO UPDATE SET day=excluded.day,result=excluded.result,updated=now() WHERE chickenia_fudi_insights.day<=excluded.day',[data.kind,data.day,JSON.stringify(data.result)]);
 return res.status(200).json({ok:true});
}
function growth(rows){
 const recent=rows.slice(-56);
 if(recent.length!==56||recent.some(([d,n,c],i)=>d!==offset(recent[0][0],i)||!natural(n)||!n||!natural(c)||!c))return null;
 function period(part){
  return {start:part[0][0],end:part.at(-1)[0],orders:part.reduce((s,r)=>s+r[1],0),cents:part.reduce((s,r)=>s+r[2],0)};
 }
 const before=recent.slice(0,28),now=recent.slice(28);
 const weekdays=Array.from({length:7},(_,day)=>{
  const select=rows=>period(rows.filter(([d])=>new Date(d).getUTCDay()===day));
  const b=select(before),n=select(now);
  return {day,before:b,now:n,potential:Math.round(b.cents*n.orders/b.orders)-n.cents};
 });
 return {before:period(before),now:period(now),weekdays};
}
async function load(current){
 const result={growth:growth(current.rows)};
 try{
  const db=require('@neondatabase/serverless').neon(process.env.DATABASE_URL);
  for(const {kind,day,result:data,updated} of await db('SELECT kind,day::text,result,updated FROM chickenia_fudi_insights',[])){
   if(['menu','stock','restock','cost','margin','ranking','mix'].includes(kind)&&(validate({day,kind,result:data},day)||(kind==='menu'&&data.end===offset(day.slice(0,8)+'01',-1)&&data.start===data.end.slice(0,8)+'01')))result[kind]={...data,day,updated};
  }
 }catch{console.warn('Fudi aggregates unavailable');}
 return result;
}
module.exports={validate,save,load,growth};
