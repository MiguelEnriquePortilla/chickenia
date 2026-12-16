'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {costReport,costTrial}=require('../js/fudi-costs')
const {validate}=require('../lib/fudi-insights')
const raw={id:'84',unit:'p',name:'raw',old:100,prior:20,paid:60,qty:10,before:5,after:6}
const data={start:'2026-01-01',end:'2026-01-14',matched:1,skipped:0,rows:[raw],winner:raw,dishes:[],
 poultry:[raw,{...raw,id:'267',old:0,prior:0,paid:160,qty:20}]}
test('pool by pieces without adding the raw price impact twice',()=>{
 const {chicken,lead,rows}=costReport(data)
 assert.equal(lead,chicken)
 assert.equal(chicken.impact,70)
 assert.equal(rows[0].impact,10)
 assert.equal(chicken.after,220/30)
 assert.equal(costReport({...data,poultry:[]}).chicken,null)
 assert.equal(costReport({...data,poultry:data.poultry.slice(1)}).chicken,null)
})
test('negotiation, avoided waste and revenue after losing demand',()=>{
 assert.equal(costTrial(raw,0,5),3)
 assert.equal(costTrial(raw,1,2),12)
 const d={cents:200000,units:10}
 assert.equal(costTrial(raw,2,5,d,0),50)
 assert.equal(costTrial(raw,2,5,d,10),-155)
 assert.equal(costTrial(raw,2,5,d,100),-2000)
})
test('reject invalid prior volume or incompatible poultry units',()=>{
 const ok=result=>validate({kind:'cost',day:'2026-01-15',result},'2026-01-15')
 assert.ok(ok(data))
 assert.ok(!ok({...data,rows:[{...raw,prior:0}]}))
 assert.ok(!ok({...data,poultry:[{...raw,unit:'kg'}]}))
})
