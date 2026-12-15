'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {valid,board,losses}=require('../lib/forecast-race');
const predictions=Array.from({length:10},(_,i)=>[100,10000+i*100]);
const race={target:'2026-12-16',predictions};
const packet={race,through:'2026-12-14',rows:[],forecasts:[[race.target,100,10500]]};
const packets=[{packet,stamp:'2026-12-15T14:00Z'}];
test('require ten complete predictions for tomorrow including the official figure',()=>{
 assert.ok(valid(race,'2026-12-15',packet));
 assert.ok(!valid(race,'2026-12-16',packet));
 assert.ok(!valid({...race,predictions:predictions.slice(1)},'2026-12-15',packet));
 assert.ok(!valid(race,'2026-12-15',{...packet,forecasts:[]}));
});
test('no premature winners, ties, weighted errors and nine ensemble inputs',()=>{
 const start=board(packets,'2026-12-15');
 assert.equal(start.count,0);
 assert.equal(start.next.target,race.target);
 const closed=packets.concat({stamp:'2026-12-17T15:00Z',packet:{rows:[[race.target,102,10150]]}});
 const b=board(closed,'2026-12-17');
 assert.deepEqual(b.closed[0].winners,[1,2]);
 assert.equal(b.scores[2].wape,50/10150);
 assert.equal(b.scores[0].wins,0);
 assert.equal(losses({},closed)[0][2].length,9);
 assert.equal(losses({},closed)[0][1][0],2);
 assert.equal(board(closed,race.target).count,0);
});