'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {lateTrial,analyzeHours}=require('../js/fudi-hours')
const {validate}=require('../lib/fudi-insights')
const pilot={start:19,end:21,nights:8,orders:6,ticket:170,shift:1,food:70,labor:150,power:50,waste:50}
test('net excludes shifted orders and covers the full extra shift',()=>{
 assert.deepEqual(lateTrial(pilot),{sales:850,fixed:400,net:800,needed:5})
 assert.deepEqual(lateTrial({...pilot,labor:null}),{sales:850})
 assert.equal(lateTrial({...pilot,food:170}).needed,null)
 for(const bad of [{start:21},{orders:0},{ticket:null},{shift:-1},{nights:29}])assert.equal(lateTrial({...pilot,...bad}),null)
})
test('weak slot needs interior data, not just empty evenings',()=>{
 const hourly=Array.from({length:28},(_,i)=>[16,17,18].map(h=>[i,h,i%7===1&&h===17?1:3,30000])).flat()
 const m={start:'2026-11-17',hourly}
 const report=analyzeHours(m)
 assert.equal(report.dip.i,2)
 assert.equal(report.dip.n,4)
 assert.equal(report.dip.ref,12)
 assert.equal(report.count,160)
 assert.equal(report.avg,105)
 assert.equal(analyzeHours({...m,hourly:hourly.slice(1)}).dip,undefined)
})
test('reject duplicate or missing tickets and external redirects in feed',()=>{
 const day='2026-12-15',r={start:'2026-11-17',end:'2026-12-14',tickets:10,review:0,units:1,least:1,leaderCents:1,cents:1,base:1,both:1,peak:17,peakOrders:10,slot:17,orders:10,top:'a',low:'b',focus:'a',leader:'a',pair:'b',hourly:[[1,17,10,500]]}
 const ok=()=>validate({day,kind:'menu',result:r},day)
 assert.ok(ok())
 r.hourly=[[1,17,5,250],[1,17,5,250]]
 assert.ok(!ok())
 r.hourly.pop()
 assert.ok(!ok())
 r.hourly[0][2]=10
 r.news=[{title:'a',date:day,source:'b',url:'javascript:void(0)'}]
 assert.ok(!ok())
})
