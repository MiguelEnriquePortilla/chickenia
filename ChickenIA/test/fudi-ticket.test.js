const test=require('node:test')
const assert=require('node:assert/strict')
const {ticketTrial,ticketMix}=require('../js/fudi-ticket')
const {validate}=require('../lib/fudi-insights')
test('simulate cents across the selected orders without assuming zero costs',()=>{
 const n={orders:10,cents:150000}
 assert.deepEqual(ticketTrial(n,'5,25',''),{goal:15525,sales:5250,left:null,exact:false})
 assert.equal(ticketTrial(n,'5.25','2',5252).left,3252)
 assert.equal(ticketTrial(n,'6','2',5252).sales,6000)
 assert.equal(ticketTrial(n,'5.25','2').left,3250)
 assert.equal(ticketTrial(n,'5','7').left,-2000)
 for(const bad of ['','-5','5.123','e'])assert.equal(ticketTrial(n,bad,''),null)
})
test('compare revenue per order across the full menu, with matched dates and totals',()=>{
 const g={before:{start:'2026-10-20',orders:10,cents:5000},now:{start:'2026-11-17',end:'2026-12-14',orders:20,cents:11000}}
 const r={previous:g.before.start,start:g.now.start,end:g.now.end,total:11000,items:10999,previousItems:5000,
  units:[],sales:[],gains:[],cuts:[],breast:[],breakdown:[{name:'A',cat:'31',paid:8000,old:5000},{name:'B',cat:'32',paid:2999,old:0}]}
 const check=()=>validate({kind:'ranking',day:'2026-12-15',result:r},'2026-12-15')
 assert.ok(check())
 const m=ticketMix(g,r)
 assert.equal(m.groups.Guarniciones,-100)
 assert.equal(m.products[0].name,'B')
 assert.equal(m.gap,1)
 assert.equal(ticketMix(g,{...r,end:'2026-12-13'}),null)
 r.breakdown[0].paid++
 assert.equal(check(),false)
})
