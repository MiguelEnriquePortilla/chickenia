'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {bundleMath}=require('../js/fudi-bundles')
const input={base:20900,side:4000,cost:1125,mainCost:6321,extra:24,existing:66}
test('discount goes to existing buyers as well',()=>{
 const evaluate=price=>bundleMath({...input,price})
 assert.deepEqual(evaluate(24400),{discount:500,each:2375,lost:33000,unit:16954,net:24000,minimum:14})
 assert.equal(evaluate(24900).net,69000)
 assert.equal(evaluate(23900).net,-21000)
 assert.equal(evaluate(23900).minimum,36)
})
test('negative margins, exact break-even and missing costs',()=>{
 assert.equal(bundleMath({...input,price:20900}).minimum,null)
 assert.equal(bundleMath({...input,price:24400,cost:null}).net,null)
 assert.equal(bundleMath({...input,price:24400,mainCost:null}).unit,null)
 assert.equal(bundleMath({...input,price:24400,mainCost:null}).net,24000)
 assert.equal(bundleMath({...input,price:24400,cost:2000,extra:22}).net,0)
})
test('invalid current prices cannot pass validation',()=>{
 const {validate}=require('../lib/fudi-insights')
 const day='2026-01-29'
 const result={start:'2026-01-01',end:'2026-01-28',top:'A',low:'B',focus:'A',pair:'B',leader:'A',tickets:500,review:1,units:20,least:1,leaderCents:200,cents:200,base:200,both:20,peak:12,peakOrders:20,slot:13,orders:18,offers:[{name:'A',base:200,quote:{price:100,cost:null},sides:[{name:'B',both:20,other:50,paid:10,quote:{price:10,cost:1}}]}]}
 const ok=()=>validate({day,kind:'menu',result},day)
 assert.ok(ok())
 result.offers[0].sides[0].quote.cost=-1
 assert.ok(!ok())
})
