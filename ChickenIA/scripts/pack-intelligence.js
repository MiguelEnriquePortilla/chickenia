'use strict';
// Run locally with the private report directory. Only authenticated ciphertext goes to Git.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),z=require('node:zlib');
const source=process.argv[2];
const key=Buffer.from(process.env.FUDI_REPORT_KEY||'','base64');
if(!source||key.length!==32)throw Error('Missing snapshot directory or key');
function read(file,pattern){
  const match=fs.readFileSync(path.join(source,file),'utf8').match(pattern);
  if(!match)throw Error('Unexpected report format');
  return JSON.parse(match[1]);
}
const home=read('Inicio.html',/const \{series,estimate,count,errors,questions\}=(.*)/);
const lab=read('Fudi-Intelligence.html',/const \{days,f\}=(.*), \$=id=>/);
const {target,through,tickets,cents}=lab.f;
if(home.estimate[0]!==tickets||Math.round(home.estimate[1]*100)!==cents||target!=='2026-12-14'||Object.keys(lab.days).length!==183)throw Error('Inconsistent snapshot');
const brief={target,through,tickets,cents};
const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
const data=Buffer.concat([cipher.update(z.gzipSync(JSON.stringify({brief,home,lab}))),cipher.final()]);
fs.writeFileSync(path.join(__dirname,'../lib/intelligence-report.json'),JSON.stringify(Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64'))+'\n');
