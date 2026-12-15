const test=require('node:test')
const assert=require('node:assert/strict')
const {fudiTrust}=require('../js/fudi-questions')
const score=(i,overrides={})=>({day:'2026-01-'+String(31-i).padStart(2,'0'),model:'FI-006',advance:true,tickets:10,cents:i<7?9000:8000,real:{tickets:12,cents:10000},...overrides})
const run=recent=>fudiTrust({through:'2026-01-31',recent})
test('decomposes the total in cents even when effects offset each other',()=>{
 for(const [tickets,cents] of [[12,8000],[8,8901],[9,9900],[10,9000]]){
  const r=run([score(0,{real:{tickets,cents}})])
  assert.equal(r.volume,(tickets-10)*900)
  assert.equal(r.volume+r.spend,cents-9000)
 }
 assert.equal(run([]),null)
})
test('old and same-day models appear but cannot establish a trend',()=>{
 const s=run([score(0,{advance:false}),score(1,{model:'FI-010'})])
 assert.equal(s.points.length,2)
 assert.equal(s.change,null)
 assert.equal(s.windows[0].count,0)
})
test('tracks lower and higher errors with complete comparable weeks only',()=>{
 const a=Array.from({length:31},(_,i)=>score(i))
 const r=run(a)
 assert.equal(r.change,-.1)
 assert.equal(r.points.length,30)
 assert.deepEqual(r.windows.map(w=>w.count),[7,15,30])
 assert.equal(run(a.filter((_,i)=>i!==9)).change,null)
 assert.ok(run(a.map((x,i)=>i<7?score(i,{cents:5000}):x)).change>0)
})
