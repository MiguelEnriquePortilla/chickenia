'use strict';
const auth=require('./inventory-auth');
const production=require('./production-daily');
function fail(message,status){throw Object.assign(Error(message),{status});}
module.exports=async function dailyHandler(req,res,queryOverride,sheetsOverride){
  res.setHeader('Cache-Control','no-store');
  try{
    if(!['GET','POST'].includes(req.method))fail('Método no permitido.',405);
    const user=auth.authenticate(req);
    if(!['manager','kitchen','processor'].includes(user.role))fail('Sin permiso de captura.',403);
    if(req.method==='POST'){
      if(!String(req.headers['content-type']||'').startsWith('application/json'))fail('Se requiere JSON.',415);
      let origin;try{origin=new URL(req.headers.origin);}catch{fail('Origen requerido.',403);}
      if(origin.host!==req.headers.host||req.headers['sec-fetch-site']==='cross-site')fail('Origen no permitido.',403);
      if(Buffer.byteLength(JSON.stringify(req.body||{}))>100000)fail('Captura demasiado grande.',413);
    }
    const action=req.query?.action;
    const mode=req.method==='GET'?req.query?.mode:req.body?.mode;
    if(mode==='close')fail('Este m?dulo fue retirado de la plataforma.',410);
    if(action!=='daily-overview'&&mode!=='production')fail('Captura inválida.',400);
    const actor={...user,business:'chicanito',environment:'production',canWrite:true};
    const domain=production;
    if(action==='daily-calculate'&&req.method==='POST')return res.status(200).json({totals:domain.calculate(req.body.data)});
    const date=req.method==='GET'?req.query.date:req.body?.date;
    const test=req.query?.test==='1';
    if(test&&user.name!=='MIGUEL')fail('Prueba disponible para Direccion.',403);
    const sheetModule=require('./production-daily-sheets');
    if(!queryOverride&&(test||date>=sheetModule.CUTOVER)){
      const service=(sheetsOverride||sheetModule.configured(test)).service(actor);
      if(action==='daily-overview'&&req.method==='GET')return res.status(200).json({date,location:'Jojutla Mercado',production:await service.get(date)});
      if(action==='daily-get'&&req.method==='GET')return res.status(200).json(await service.get(date));
      if(action==='daily-save'&&req.method==='POST')return res.status(200).json(await service.save(req.body));
      fail('Accion o metodo no permitido.',405);
    }
    if(!queryOverride&&req.method==='POST')fail('Esta fecha se conserva para conciliacion.',409);
    const query=queryOverride||((s,p)=>require('@neondatabase/serverless').neon(process.env.DATABASE_URL)(s,p));
    if(action==='daily-overview'&&req.method==='GET')return res.status(200).json({date,location:'Jojutla Mercado',production:await production.service(query,actor).get(date)});
    const service=production.service(query,actor);
    if(action==='daily-get'&&req.method==='GET')return res.status(200).json(await service.get(date));
    if(action==='daily-save'&&req.method==='POST')return res.status(200).json(await service.save(req.body));
    fail('Acción o método no permitido.',405);
  }catch(e){return res.status(e.status|| (e.name==='ZodError'?400:500)).json({error:e.status?e.message:e.name==='ZodError'?'Revisa los datos: cantidades válidas y campos completos.':'No se pudo recuperar o guardar la captura. Conserva los datos y reintenta.'});}
};
