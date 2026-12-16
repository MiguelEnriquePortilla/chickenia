const test=require('node:test')
const assert=require('node:assert/strict')
const {purchasePlan,stockCheck}=require('../js/fudi-stock')
const {validate}=require('../lib/fudi-insights')
const x={id:'1',name:'A',unit:'kg',out:24,six:6,three:3,week:7,qty:10,close:11,cost:2,price:null,bought:0,inbound:0,sent:0,counted:null,physical:null,idle:0}
const params={qty:2,rate:1.5,days:3,lead:1,factor:2,pending:1,price:10,extra:0}
test('Only matched stock snapshots with finite amounts pass',()=>{
 const r={day:'2026-12-15',kind:'restock',result:{moves:true,counts:true,buys:true,rows:[x],end:'2026-12-14'}}
 assert.ok(validate(r,r.day))
 assert.ok(!validate(r,'2026-12-16'))
 r.result.rows.push(x)
 assert.ok(!validate(r,r.day))
 r.result.rows=[{...x,six:NaN}]
 assert.ok(!validate(r,r.day))
})
test('Exclude transfers, purchases and retired items from idle stock',()=>{
 const idle={...x,idle:90,out:0,week:0,six:0,three:0}
 assert.equal(stockCheck(idle).idleDays,90)
 for(const edit of [{sent:30},{sent:null},{bought:10},{name:'NO USAR'},{qty:-1}])
  assert.equal(stockCheck({...idle,...edit}).idleDays,0)
})
test('Avoid automatic quantities with incomplete or unusual history',()=>{
 assert.equal(stockCheck(x).rate,1)
 for(const edit of [{qty:-1},{three:6},{six:null},{id:'84'},{qty:101},{sent:null}])
  assert.equal(stockCheck({...x,...edit}).rate,null)
})
test('Forecast today only, account for delivery, on-order stock and whole pieces',()=>{
 const p=purchasePlan(params)
 assert.equal(p.buy,4.5)
 assert.equal(p.total,45)
 assert.equal(p.cover,1)
 assert.equal(p.short,false)
 assert.equal(purchasePlan({...params,pieces:true}).buy,5)
 assert.equal(purchasePlan({...params,extra:100}).buy,12)
 assert.equal(purchasePlan({...params,price:null}).total,null)
 assert.equal(purchasePlan({...params,qty:20}).buy,0)
 assert.equal(purchasePlan({...params,qty:0}).short,true)
 for(const qty of [-2,NaN,null])assert.equal(purchasePlan({...params,qty}),null)
})
