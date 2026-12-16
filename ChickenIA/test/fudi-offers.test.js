'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {fudiOffers}=require('../js/fudi-offers')
const {validate}=require('../lib/fudi-insights')
const p={name:'Paquete',base:200,sides:[
 {name:'A',both:60,other:120,paid:240000},
 {name:'B',both:40,other:10,paid:150000},
 {name:'C',both:19,other:0,paid:23500}]}
test('distinguishes overall popularity, preference and small samples',()=>{
 const {rows,favorites}=fudiOffers(p,600)
 assert.equal(rows[0].name,'A')
 assert.deepEqual(favorites.map(x=>x.name),['B'])
 assert.equal(favorites[0].otherRate,.025)
 assert.equal(favorites[0].extra,5)
 assert.equal(favorites[0].total,18750)
 assert.equal(fudiOffers(p,600,5).favorites[0].extra,8)
})
test('validates paid pair counts against both populations',()=>{
 const day='2026-12-15',result={start:'2026-11-17',end:'2026-12-14',tickets:600,review:0,top:'A',low:'B',focus:'A',leader:'A',pair:'B',units:1,least:1,leaderCents:1,cents:1,base:200,both:1,peak:12,peakOrders:100,slot:13,orders:90,offers:[structuredClone(p)]}
 const ok=()=>validate({day,kind:'menu',result},day)
 assert.ok(ok())
 result.offers[0].sides[0].other=401
 assert.ok(!ok())
})
