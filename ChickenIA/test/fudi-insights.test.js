'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {growth,validate,save}=require('../lib/fudi-insights');
const crypto=require('crypto');
test('two distinct four-week periods and no filling missing dates',()=>{
 const rows=Array.from({length:63},(_,i)=>[new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),i<35?2:4,2000]);
 const g=growth(rows);
 assert.equal(g.before.orders,56);
 assert.equal(g.now.orders,112);
 assert.equal(g.now.cents,56000);
 rows.splice(20,1);
 assert.equal(growth(rows),null);
});
test('reject wrong period, unsafe numbers and unknown results',()=>{
 const day='2026-01-01',result={start:'2025-12-18',end:'2025-12-31',matched:1,winner:{name:'sample',unit:'kg',before:1,after:2}};
 assert.ok(validate({day,kind:'cost',result},day));
 result.winner.before=0;
 assert.ok(!validate({day,kind:'cost',result},day));
 assert.ok(!validate({day,kind:'other',result},day));
 assert.ok(!validate({day,kind:'stock',result:{count:0,name:'',qty:0,unit:''}},'2026-01-02'));
});
test('unsigned and tampered uploads never access storage',async()=>{
 const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
 const res={status(n){this.code=n;return this},json(){return this.code}};
 const insights=JSON.stringify({day:require('../lib/inventory-domain').today(new Date()),kind:'stock',result:{count:0,name:'',qty:0,unit:''}});
 const signature=crypto.sign(null,Buffer.from('insights:'+insights),privateKey).toString('base64');
 let calls=0;
 const invoke=body=>save({body},res,publicKey,()=>async()=>{calls++});
 assert.equal(await invoke({insights}),403);
 assert.equal(await invoke({insights:insights+' ',signature}),403);
 assert.equal(calls,0);
 assert.equal(await invoke({insights,signature}),200);
 assert.equal(calls,2);
});

test('menu rolls one day at a time across year boundaries',()=>{
 const result={start:'2025-12-05',end:'2026-01-01',top:'A',low:'B',focus:'A',leader:'A',pair:'B',tickets:9,review:0,units:8,least:2,leaderCents:200,cents:200,base:8,both:1,peak:15,peakOrders:5,slot:16,orders:4}
 const valid=day=>validate({day,kind:'menu',result},day)
 assert.ok(valid('2026-01-02'))
 assert.ok(!valid('2026-01-03'))
 result.start='2025-12-06'
 result.end='2026-01-02'
 assert.ok(valid('2026-01-03'))
})
