import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
test('BT-01 current reserve guidance',()=>{
 const text=fs.readFileSync('README.md','utf8')
 assert.doesNotMatch(text,/Ordinary spending can still consume reserved funds/)
 assert.match(text,/ordinary ledger changes cannot worsen a reserved-fund shortfall/)
})
test('BT-02 Home KPI icons',()=>{
 const text=fs.readFileSync('app.js','utf8').split('function dashboard(){')[1].split('class="home-section"')[0]
 assert.match(text,/uiIcon\(privateAmounts\?'netFlow':t\.net<0\?'fall':'rise'\)/)
 assert.match(text,/\['income','Income','down',t\.income\]/)
 assert.match(text,/\['expense','Expenses','up',t\.expense\]/)
 assert.doesNotMatch(text,/📈|📉|⚖/)
})
import {assertUnchanged,csvCell} from '../lib.js'
test('BT-03 stale writes, deletions and duplicate ids are refused',()=>{
 const goal={id:'goal_qa',movements:[{amount:100}]}
 const seen=JSON.stringify(goal)
 assert.doesNotThrow(()=>assertUnchanged(seen,goal))
 assert.throws(()=>assertUnchanged(seen,{...goal,movements:[{amount:200}]}),/Nothing was saved/)
 assert.throws(()=>assertUnchanged(seen,undefined))
 assert.throws(()=>assertUnchanged(undefined,goal))
})
test('CSV quoting preserves numeric values and escapes text',()=>{
 assert.equal(csvCell(-100),'"-100"')
 assert.equal(csvCell('a,"b"'),'"a,""b"""')
 assert.equal(csvCell('+123'),'"\' +123"'.replace(' ',''))
})
test('BT-04 names for month and filter controls',()=>{
 const text=fs.readFileSync('app.js','utf8')
 for(const label of ['Previous month','Next month','Transaction type','Account','Category','Month B','Budget for '])assert.ok(text.includes('aria-label="'+label))
})

