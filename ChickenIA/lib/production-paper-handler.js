'use strict';
const auth=require('./inventory-auth'),paper=require('./production-paper');
module.exports=async(req,res,queryOverride,sheetsOverride)=>{
 res.setHeader('Cache-Control','no-store');
 try{
  const user=auth.authenticate(req);
  const date=req.method==='GET'?req.query.date:req.body?.date;
  const sheets=require('./production-paper-sheets');
  const test=req.query?.test==='1';
  const sheetsOnly=req.query?.source==='sheets';
  if(sheetsOnly&&typeof date!=='string')throw Object.assign(Error('Fecha inválida.'),{status:400});
  if(sheetsOnly&&!test&&date<sheets.CUTOVER)throw Object.assign(Error('Esta captura está disponible desde el 29 de noviembre de 2026.'),{status:409});
  if(test&&user.name!=='MIGUEL')throw Object.assign(Error('Prueba disponible para Direccion.'),{status:403});
  if(!queryOverride&&req.method==='POST'&&!test&&date<sheets.CUTOVER)throw Object.assign(Error('Esta fecha se conserva para conciliacion.'),{status:409});
  const service=sheetsOnly||(!queryOverride&&(test||date>=sheets.CUTOVER))
   ? (sheetsOverride||sheets.configured(test))
   : paper.service(queryOverride||((s,p)=>require('@neondatabase/serverless').neon(process.env.DATABASE_URL)(s,p)));

  if(req.method==='GET'&&req.query.action==='paper-get')return res.status(200).json(await service.get(req.query.date));
  if(req.method==='POST'&&req.query.action==='paper-save'){
   if(!String(req.headers['content-type']||'').startsWith('application/json'))throw Object.assign(Error('Se requiere JSON.'),{status:415});
   if(!req.headers.origin||new URL(req.headers.origin).host!==req.headers.host||req.headers['sec-fetch-site']==='cross-site')throw Object.assign(Error('Origen no permitido.'),{status:403});
   if(user.role!=='manager')throw Object.assign(Error('Sin permiso de captura.'),{status:403});
   if(Buffer.byteLength(JSON.stringify(req.body||{}))>30000)throw Object.assign(Error('Captura demasiado grande.'),{status:413});
   return res.status(200).json(await service.save(req.body,user.name));
  }
  return res.status(405).json({error:'Método no permitido.'});
 }catch(e){return res.status(e.status||400).json({error:e.message});}
};
