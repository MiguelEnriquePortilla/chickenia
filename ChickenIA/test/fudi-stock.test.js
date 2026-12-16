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

const {stockTask,stockDistribution}=require('../js/fudi-stock')
test('One primary task per excluded item, including empty histories',()=>{
 assert.equal(stockTask(stockCheck(x)),null)
 for(const [fields,key] of [[{qty:-2},'negative'],[{id:'84'},'units'],[{six:null},'data'],[{three:0},'irregular'],[{qty:250},'excess'],[{six:0,sent:2},'transfer'],[{six:0,bought:3},'purchase'],[{six:0,qty:0},'history'],[{name:'NO USAR'},'duplicate']])
  assert.equal(stockTask(stockCheck({...x,...fields})),key)
})
test('Aging thresholds are cumulative, priced amounts exclude missing costs',()=>{
 const rows=[{idleDays:15,value:90},{idleDays:30,value:40},{idleDays:60,value:0},{idleDays:60,value:10},{idleDays:90,value:50}]
 const d=stockDistribution(rows,30)
 assert.deepEqual([d.list.length,d.total,d.share,d.missing],[4,100,90,1])
 assert.equal(stockDistribution(rows,90).total,50)
 assert.equal(stockDistribution([],15).share,0)
})

test('Idle bars count nested windows and retain items with unknown cost',()=>{
 const {idleChart}=require('../js/fudi-stock')
 const rows=[15,30,60,90].map((idle,i)=>stockCheck({...x,idle,cost:i,six:0,out:0,week:0,three:0}))
 const bars=idleChart([...rows,stockCheck({...x,idle:90,sent:3})])
 assert.deepEqual(bars.map(b=>[b.days,b.count,b.total,b.missing]),[[15,4,60,1],[30,3,60,0],[60,2,50,0],[90,1,30,0]])
 assert.ok(idleChart([]).every(b=>b.count===0))
})
