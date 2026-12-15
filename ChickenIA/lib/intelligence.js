'use strict';
const crypto=require('node:crypto'),z=require('node:zlib');
function unpack(encoded,key){
  const raw=Buffer.from(encoded,'base64');
  const cipher=crypto.createDecipheriv('aes-256-gcm',Buffer.from(key,'base64'),raw.subarray(0,12));
  cipher.setAuthTag(raw.subarray(12,28));
  return JSON.parse(z.gunzipSync(Buffer.concat([cipher.update(raw.subarray(28)),cipher.final()])));
}
async function report(req,res){
  res.setHeader('Cache-Control','private, no-store');
  try{
    const {lab}=unpack(require('./intelligence-report.json'),process.env.FUDI_REPORT_KEY);
    const view=req.query.view;
    if(view==='lab')return res.status(200).json(lab);
    const {daily,latest}=require('./daily-forecast');
    const day=require('./inventory-domain').today(new Date());
    return res.status(200).json(daily(await latest(),day,view==='home'?lab.days:null));
  }catch{
    return res.status(503).json({error:'Pronóstico temporalmente no disponible.'});
  }
}
module.exports={report,unpack};
