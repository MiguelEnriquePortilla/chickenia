const test=require('node:test'), assert=require('node:assert/strict')
const {menuActions}=require('../js/fudi-menu')
const {validate}=require('../lib/fudi-insights')
const product=(id,was,n,promo=false)=>({id,was,n,old:was*500,paid:n*500,name:'P'+id,days:Math.min(28,n),promo})
const rows=[product(1,2,12),product(2,30,19),product(3,7,6),product(4,30,1,true),product(5,0,15),product(6,8,0)]
const family={name:'Grupo',ids:[1,2],count:28,shared:1}
const mix={end:'2026-01-31',start:'2026-01-04',previous:'2025-12-07',tickets:50,rows,families:[family]}
test('check promos and missing periods before reviewing retirement',()=>{
 const a=menuActions(mix)
 assert.deepEqual(a.push,[rows[0]])
 assert.deepEqual(a.modify,[rows[1]])
 assert.deepEqual(a.review,[rows[2]])
 assert.deepEqual(a.research.map(x=>x.id),[4,5,6])
})
test('require opposing movements and compute the combined change',()=>{
 const [f]=menuActions(mix).families
 assert.equal(f.paid-f.old,-500)
 assert.equal(f.now-f.before,-1)
 for(const ids of [[2,3],[1,4],[1,6]])assert.equal(menuActions({...mix,families:[{...family,ids}]}).families.length,0)
})
test('validate dates, overlap, distinct products and family membership',()=>{
 const day='2026-02-01',ok=patch=>validate({day,kind:'mix',result:{...mix,...patch}},day)
 assert.ok(ok({}))
 for(const patch of [{end:day},{rows:[...rows,rows[0]]},{families:[{...family,ids:[1,99]}]},{families:[{...family,shared:30}]}])assert.ok(!ok(patch))
})
