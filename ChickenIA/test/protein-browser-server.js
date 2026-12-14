'use strict';
// Isolated, in-memory browser fixture. Never connects to Neon or sends reports.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite'),auth=require('../lib/inventory-auth');
const root=path.resolve(__dirname,'../public');
process.env.CHICKENIA_PILOT_ACCESS='0';process.env.INVENTORY_SESSION_SECRET=crypto.randomBytes(48).toString('hex');
const user={id:'test-manager',name:'Nancy',role:'manager',hash:auth.passwordHash(crypto.randomBytes(20).toString('hex'))};
process.env.INVENTORY_USERS_JSON=JSON.stringify([user]);
const payload=Buffer.from(JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+3600,v:crypto.createHash('sha256').update(user.hash+user.role).digest('hex')})).toString('base64url');
const token=payload+'.'+crypto.createHmac('sha256',process.env.INVENTORY_SESSION_SECRET).update(payload).digest('base64url');
(async()=>{
 const db=new PGlite();await db.exec(`CREATE TABLE locations(id serial PRIMARY KEY,code text,active boolean DEFAULT true);INSERT INTO locations(code) VALUES('rastro');CREATE TABLE inventory_items(id serial PRIMARY KEY,sku text UNIQUE,name text,category text,unit text,active boolean DEFAULT true);CREATE TABLE inventory_movements(id serial PRIMARY KEY,item_id int REFERENCES inventory_items(id),location_id int REFERENCES locations(id),movement_type text,quantity numeric,movement_date date,notes text,recorded_by text,recorded_at timestamptz DEFAULT now());`);
 // Serialize fixture connections to model separate PostgreSQL transactions on one embedded connection.
 let tail=Promise.resolve();
 const connect=async()=>{const before=tail;let done;tail=new Promise(r=>done=r);await before;return {query:(s,p)=>db.query(s,p),release:done};};
 const handler=require('../api/protein-inventory').createHandler(connect),rastro=require('../api/rastro').createHandler(connect);
 const q=async(s,p)=>(await db.query(s,p)).rows;
 if(process.env.TEST_PROTEIN_DASHBOARD==='1')await require('./protein-dashboard-fixture').seed(q);
 const inventory=require('../api/inventory').createHandler(()=>require('../lib/inventory-store').repository(q),q);
 let checks,areas;
 if(process.env.TEST_CHICKEN_UNITS==='1'){
  await db.exec(`CREATE TABLE areas(id int PRIMARY KEY,code text,name text,location_type text,active boolean,order_index int);
   INSERT INTO areas VALUES(1,'freidoras','Freidoras','tienda',true,1);
   CREATE TABLE activities(id int PRIMARY KEY,area_id int,name text,criticality text,weight int,requires_quantity boolean,unit text,indicator_type text,target text,frequency text,routine_block text,order_index int,active boolean,valid_from date,valid_until date);
   INSERT INTO activities VALUES(1,1,'Pollo crujiente preparado','critica',5,true,'piezas','PRODUCCIÓN','8–16 piezas','daily','operacion',1,true,NULL,NULL);
   CREATE TABLE kitchen_plans(activity_id int,plan_date date,kg numeric);
   CREATE TABLE activity_checks(activity_id int,location_id int,check_date date,done boolean,quantity numeric,quality_score numeric,notes text,checked_by text,checked_at timestamptz,UNIQUE(activity_id,location_id,check_date));`);
  await db.exec('ALTER TABLE activities ADD COLUMN measurement text; ALTER TABLE activity_checks ADD COLUMN closure jsonb, ADD COLUMN verified_at timestamptz');
  require('../lib/supervision/db').ensureTables=async()=>(strings,...values)=>q(strings.reduce((s,t,i)=>s+t+(i<values.length?'$'+(i+1):''),''),values);
  checks=require('../api/checks');areas=require('../api/areas');
 }
 if(process.env.TEST_OPERATIONAL_ADJUSTMENTS==='1'){
  await db.exec(`CREATE TABLE areas(id serial PRIMARY KEY,code text UNIQUE,name text,location_type text DEFAULT 'tienda',active boolean DEFAULT true,order_index int DEFAULT 1);
   CREATE TABLE activities(id serial PRIMARY KEY,area_id int,name text,criticality text DEFAULT 'media',weight int DEFAULT 3,requires_quantity boolean DEFAULT false,unit text,indicator_type text,target text,routine_block text DEFAULT 'operacion',frequency text DEFAULT 'daily',order_index int DEFAULT 1,active boolean DEFAULT true,valid_from date,valid_until date);
   CREATE TABLE kitchen_plans(activity_id int,plan_date date,kg numeric);
   CREATE TABLE checklist_catalog_versions(version text PRIMARY KEY,effective_date date);
   CREATE TABLE activity_checks(activity_id int,location_id int,check_date date,done boolean,quantity numeric,quality_score int,notes text,checked_by text,checked_at timestamptz,UNIQUE(activity_id,location_id,check_date));`);
  const sql=(strings,...values)=>q(strings.reduce((s,t,i)=>s+t+(i<values.length?'$'+(i+1):''),''),values);
  const adjustments=require('../lib/supervision/operational-adjustments');
  for(const code of ['cocina','freidoras','rosticero','ventas_barras','supervision'])await q('INSERT INTO areas(code,name) VALUES($1,$1)',[code]);
  for(const c of adjustments.changes)await q('INSERT INTO activities(area_id,name) SELECT id,$1 FROM areas WHERE code=$2',[c.old,c.area]);
  await adjustments.migrate(sql);
  require('../lib/supervision/db').ensureTables=async()=>sql;
  checks=require('../api/checks');areas=require('../api/areas');
 }
 await db.exec("INSERT INTO inventory_items(sku,name,category,unit) VALUES('VER-001','Jitomate','Verduras','kg'),('RAS-011','Bolsas','Rastro','pieza');");
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.json':'application/json'};
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');req.query=Object.fromEntries(url.searchParams);res.status=s=>{res.statusCode=s;return res;};res.json=d=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(d));};
  if(process.env.TEST_PROTEIN_DASHBOARD==='1'&&url.pathname==='/demo-telegram'){
   const sql=(parts,...values)=>q(parts.reduce((s,p,i)=>s+(i?'$'+i:'')+p,''),values);
   const telegram=require('../lib/supervision/telegram');
   const snapshot=telegram.report([],telegram.CUTS[2],'2026-09-26','DEMOSTRACIÓN · DATOS FICTICIOS','2026-09-26T20:00:00Z');
   snapshot.proteins=await require('../lib/protein-summary').snapshot(sql,'2026-09-26');
   res.setHeader('Content-Type','text/plain; charset=utf-8');return res.end('VISTA PREVIA · DATOS FICTICIOS · NO ENVIADO\n\n'+telegram.proteinCaption(snapshot));
  }
  if(['/api/protein-inventory','/api/rastro'].includes(url.pathname)){
   let raw='';for await(const chunk of req)raw+=chunk;try{req.body=raw?JSON.parse(raw):{};}catch{return res.status(400).json({error:'JSON'});}return (url.pathname==='/api/rastro'?rastro:handler)(req,res);
  }
  if(url.pathname==='/api/inventory'){
   if(process.env.TEST_CHICKEN_UNITS==='1'){
    let raw='';for await(const chunk of req)raw+=chunk;req.body=raw?JSON.parse(raw):{};return inventory(req,res);
   }
   if(url.searchParams.get('action')==='session')return res.json({user:{id:user.id,name:user.name,role:user.role}});
   return res.json({cash:null,production:{revision:0}});
  }
  if(checks&&url.pathname==='/api/checks'){let raw='';for await(const chunk of req)raw+=chunk;req.body=raw?JSON.parse(raw):{};return checks(req,res);}
  if(areas&&url.pathname==='/api/areas')return areas(req,res);
  if(url.pathname==='/api/locations')return res.json([{id:1,code:'jojutla',name:'Jojutla',type:'tienda'}]);
  if(url.pathname==='/api/summary'&&req.query.calibre==='1')return res.json({date:req.query.date,start:'9999-12-31',actor:'NANCY',location:{id:1,name:'Jojutla'},areas:[],days:[],history:[],canWrite:false});
  if(url.pathname==='/api/summary')return res.json({date:req.query.date,location:{id:1},overall_score:0,areas:[],critical_pending:[],cross_check:null});
  if(url.pathname.startsWith('/api/'))return res.json([]);
  const file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/proteinas.html':url.pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}
  res.setHeader('Set-Cookie',auth.cookie(token,req));res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
 });
 server.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port));
})();
