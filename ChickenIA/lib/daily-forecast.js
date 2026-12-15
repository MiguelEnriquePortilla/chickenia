'use strict';
const crypto = require('node:crypto');
const {today} = require('./inventory-domain');
const key = crypto.createPublicKey({
  key: Buffer.from('302a300506032b6570032100'+'146b752e47e9d04395f5de4e5f325468d1d576def1a46f60c9d710286a2db660','hex'),
  format:'der', type:'spki'
});
const shift = (date,n) => new Date(Date.parse(date+'T12:00Z')+86400000*n).toISOString().slice(0,10);
const positive = x => Number.isSafeInteger(x) && x>0;
const sql = () => require('@neondatabase/serverless').neon(process.env.DATABASE_URL);
function checked(body,day){
  const {payload,signature}=body;
  if(!crypto.verify(null,Buffer.from(payload),key,Buffer.from(signature,'base64'))) throw Error();
  const {through,rows,forecasts}=JSON.parse(payload);
  if(![shift(day,-1),shift(day,-2)].includes(through) || rows.length!==63 ||
     !rows.every(([d,n,c],i)=>d===shift(through,i-62)&&positive(n)&&positive(c)) ||
     !forecasts.length || forecasts.length>2 ||
     !forecasts.every(([d,n,c],i)=>d===shift(through,2-i)&&positive(n)&&positive(c))) throw Error();
  return {through,rows,forecasts};
}
async function history(db=sql()){
  return db("SELECT packet, issued AS stamp FROM chickenia_fudi_daily ORDER BY issued, cut",[]);
}
async function publish(req,res){
  if(req.body?.insights)return require('./fudi-insights').save(req,res,key,sql);
  if(req.body?.race){
    const {race,signature}=req.body;
    if(typeof race!=='string'||typeof signature!=='string'||
        !crypto.verify(null,Buffer.from('race:'+race),key,Buffer.from(signature,'base64')))
      return res.status(403).json({error:'Firma inválida'});
    const round=JSON.parse(race),day=today(new Date()),packet=await latest();
    if(!require('./forecast-race').valid(round,day,packet))return res.status(400).json({error:'Corte inválido'});
    const db=sql();
    await db("UPDATE chickenia_fudi_daily SET packet=jsonb_set(packet,'{race}',$1::jsonb) WHERE cut=$2::date AND NOT (packet ? 'race') AND (now() AT TIME ZONE 'America/Mexico_City')::date=$3::date",
      [JSON.stringify({...round,issued:new Date().toISOString()}),packet.through,day]);
    const saved=(await latest()).race;
    return res.status(saved?200:409).json({target:saved?.target,count:saved?.predictions.length});
  }
  // Only a dated, signed request from the forecast worker can read training rows.
  if(req.body?.history){
    const {history,signature}=req.body;
    if(history!=='training:'+today(new Date()) || typeof signature!=='string' ||
       !crypto.verify(null,Buffer.from(history),key,Buffer.from(signature,'base64')))
      return res.status(403).json({error:'Invalid signature'});
    const packets=await module.exports.history();
    const {lab}=require('./intelligence').unpack(require('./intelligence-report.json'),process.env.FUDI_REPORT_KEY);
    const losses=require('./forecast-race').losses(lab.days,packets);
    const unique=new Map();
    for(const {packet:{rows}} of packets)for(const row of rows)unique.set(row[0],row);
    return res.status(200).json({rows:Array.from(unique.values()),forecasts:packets.at(-1)?.packet.forecasts||[],losses});
  }
  let data;
  try { data=checked(req.body,today(new Date())); }
  catch { return res.status(403).json({error:'Firma o corte inválido'}); }
  const db=sql();
  await db('CREATE TABLE IF NOT EXISTS chickenia_fudi_daily (cut date PRIMARY KEY, packet jsonb NOT NULL, issued timestamptz DEFAULT now())',[]);
  const archived=require('./forecast-evaluation').archive(await history(db),data,new Date());
  await db('INSERT INTO chickenia_fudi_daily(cut,packet) VALUES ($1,$2::jsonb) ON CONFLICT DO NOTHING',[data.through,JSON.stringify(archived)]);
  const stored=await latest();
  return res.status(200).json({through:stored.through,forecasts:stored.forecasts});
}
async function latest(){
  const [row]=await sql()('SELECT packet FROM chickenia_fudi_daily ORDER BY cut DESC LIMIT 1',[]);
  return row.packet;
}
function daily({through,rows,forecasts},target,days){
  const actuals=rows.filter(([d])=>d<=shift(target,-2)&&new Date(d).getUTCDay()===new Date(target).getUTCDay()).slice(-8);
  if(actuals.length!==8 || target<=through) throw Error();
  const series=actuals.map(([d,n,c])=>[d,n,c/100]);
  const recent=actuals.slice(-4);
  const avg=j=>recent.reduce((sum,r)=>sum+r[j],0)/4;
  const match=forecasts.find(([d])=>d===target);
  const model=match?'FI-006':'FI-001';
  const [,tickets,cents]=match||[target,Math.round(avg(1)),Math.round(avg(2))];
  const brief={target,through:match?shift(target,-2):through,tickets,cents,model};
  if(!days)return brief;
  const comparable=Object.entries(days).filter(([d])=>new Date(d).getUTCDay()===new Date(target).getUTCDay());
  const errors=[0,1].map(j=>comparable.map(([,r])=>Math.abs(r.real[j]-r[model][j])));
  const sales=cents/100, unit=sales/tickets;
  const mx=v=>'$'+v.toLocaleString('es-MX',{maximumFractionDigits:2});
  const base='Usamos los cuatro días de la semana más recientes comparables con la fecha prevista.';
  const simulation='Es un escenario con el ticket medio previsto. No incluye costos.';
  const questions=[
    ['¿Cómo se compara la venta?',mx(sales)+' previstos', 'La venta promedio fue de '+mx(avg(2)/100)+'.',base],
    ['¿Cuántos tickets esperamos?',tickets+' tickets','El promedio reciente fue de '+avg(1)+' tickets.',base],
    ['¿Cuál sería el ticket medio?',mx(unit),'El promedio reciente fue de '+mx(avg(2)/100/avg(1))+'.','Dividimos las ventas entre los tickets de cada periodo.'],
    ['¿Cuántos tickets darían $40,000?',Math.ceil(40000/unit)+' tickets','Con un consumo medio de '+mx(unit)+'.',simulation],
    ['¿Y con 10 tickets más?',mx(sales+10*unit),'La diferencia sería de '+mx(10*unit)+'.',simulation],
    ['¿Y si cada ticket subiera $10?',mx(sales+10*tickets),'Serían '+mx(10*tickets)+' adicionales.','Se mantiene la cantidad prevista de tickets.']
  ];
  return {...brief,series,estimate:[tickets,sales],count:comparable.length,errors,questions};
}
module.exports={history,publish,latest,daily,checked};