'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
test('home exposes the requested supply cards and working order links',()=>{
 const home=fs.readFileSync('index.html','utf8'),hub=fs.readFileSync('abastecimiento.html','utf8');
 assert.match(home,/href="\/abastecimiento\.html"/);
 for(const text of ['Pedidos','Recepci&#243;n','Inventario','Listas de pedidos'])assert.ok(hub.includes(text));
 for(const path of ['/rastro.html?view=rastro','/rastro.html','/pedidos.html'])assert.ok(hub.includes(path));
});
