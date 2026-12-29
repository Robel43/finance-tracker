import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync('app.js','utf8');
const code=source.slice(source.indexOf('// Approved Option B'),source.indexOf('\nlet renderId='));
const makeRuntime=()=>{
  let next=0,frames=new Map(),reduced=false;
  const ctx={document:{createElement:()=>makeNode(),activeElement:null},window:{addEventListener(){},removeEventListener(){}},getComputedStyle:()=>({getPropertyValue:()=> '53px'}),requestAnimationFrame:f=>(frames.set(++next,f),next),cancelAnimationFrame:id=>frames.delete(id),matchMedia:()=>({matches:reduced})};
  const api=vm.runInNewContext(code+'\n;({walletPose,walletSnapshot,animateWalletSelection,WALLET_DURATION})',ctx);
  return {...api,tick(t){const current=[...frames.values()];frames.clear();current.forEach(f=>f(t))},pending:()=>frames.size,reduce:()=>{reduced=true}};
};
const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
function makeNode(name=''){
  const classes=new Set(name.split(' '));const n={parent:null,children:[],style:{},dataset:{},isConnected:true,rect:rect(0,0,320,162),
    classList:{contains:c=>classes.has(c),add:c=>classes.add(c),remove:c=>classes.delete(c)},
    getBoundingClientRect(){return n.rect},closest:()=>null,
    append(el){if(el.parent)el.parent.children.splice(el.parent.children.indexOf(el),1);n.children.push(el);el.parent=n},
    replaceWith(el){const parent=n.parent;if(el.parent)el.parent.children.splice(el.parent.children.indexOf(el),1);parent.children[parent.children.indexOf(n)]=el;el.parent=parent;n.parent=null},
    remove(){if(n.parent)n.parent.children.splice(n.parent.children.indexOf(n),1);n.parent=null},
    querySelector(s){return n.querySelectorAll(s)[0]||null},
    querySelectorAll(s){return n.children.flatMap(c=>[...(s==='[data-wallet-id]'?c.dataset.walletId?[c]:[]:s.startsWith('.')&&c.classList.contains(s.slice(1))?[c]:[]),...c.querySelectorAll(s)])},
    focus(){}};
  Object.defineProperty(n,'className',{set(value){classes.clear();value.split(' ').forEach(c=>classes.add(c))},get(){return [...classes].join(' ')}});
  return n;
}
function deck(order){
  const main=makeNode(),stack=makeNode('wallet-stack'),cards={};main.rect=rect(0,0,360,700);stack.rect=rect(20,100,320,53*3+162);main.append(stack);
  order.forEach((id,i)=>{const c=makeNode(i===3?'art-wallet wallet-front':'art-wallet wallet-peek');c.dataset.walletId=id;c.rect=rect(20,100+i*53,320,162);for(const cl of ['art-wallet-head','art-wallet-value','wallet-reserved','wallet-compact'])c.append(makeNode(cl));stack.append(c);cards[id]=c});
  return {main,stack,cards};
}
test('Option B matches the approved 1350ms smoothstep path, without bounce or stretch',()=>{
  const m=makeRuntime();assert.equal(m.WALLET_DURATION,1350);
  const start={x:0,y:53,rotation:0,open:0,z:1},end={x:0,y:159,rotation:0,open:1,z:3};
  const midpoint=m.walletPose(start,end,.5,true,false);
  assert.equal(midpoint.x,12);assert.equal(midpoint.y,106);assert.equal(midpoint.rotation,1.8);assert.equal(midpoint.open,.5);
  const outgoing=m.walletPose(end,start,.5,false,true);assert.equal(outgoing.x,-6);assert.equal(outgoing.rotation,-1);
  const settled=m.walletPose(start,end,1,true,false);assert.ok(Math.abs(settled.x)<1e-10);assert.equal(settled.y,159);assert.equal(settled.open,1);
  // Smoothstep has essentially zero velocity at both endpoints.
  assert.ok(m.walletPose(start,end,.001,true,false).y-start.y<.001);
  assert.ok(end.y-m.walletPose(start,end,.999,true,false).y<.001);
});
test('real card faces remain interactive, labels blend, retargeting starts from live positions, and slots restore',()=>{
  const m=makeRuntime(),before=deck(['boa','telebirr','cash','cbe']),after=deck(['boa','cash','cbe','telebirr']);
  m.animateWalletSelection(after.main,m.walletSnapshot(before.main));
  assert.equal(after.stack.querySelector('.wallet-motion-layer').children.length,4);
  assert.equal(after.cards.telebirr.style.opacity,undefined);
  m.tick(0);m.tick(675);
  assert.equal(after.cards.telebirr.style.transform,'translate3d(12.000px,106.000px,0) rotate(1.800deg)');
  assert.equal(after.cards.cbe.style.transform,'translate3d(-6.000px,132.500px,0) rotate(-1.000deg)');
  assert.equal(after.cards.telebirr.querySelector('.wallet-compact').style.opacity,.5);
  assert.equal(after.cards.telebirr.querySelector('.art-wallet-value').style.opacity,.5);
  const live=m.walletSnapshot(after.main),next=deck(['telebirr','cash','cbe','boa']);
  m.animateWalletSelection(next.main,live);
  assert.equal(next.cards.telebirr.style.transform,after.cards.telebirr.style.transform);
  after.stack.isConnected=false;m.tick(690);m.tick(2040);
  assert.equal(next.stack.querySelector('.wallet-motion-layer'),null);
  assert.equal(next.cards.boa.style.transform,'');
  assert.equal(next.cards.boa.classList.contains('wallet-front'),true);
  assert.equal(next.cards.boa.querySelector('.wallet-compact').style.opacity,'');
  assert.equal(m.pending(),0);
});
test('reduced motion leaves normal, settled card markup and large stacks retain their scroll rail',()=>{
  const m=makeRuntime(),a=deck(['boa','telebirr','cash','cbe']),b=deck(['boa','cash','cbe','telebirr']);
  m.reduce();m.animateWalletSelection(b.main,m.walletSnapshot(a.main));
  assert.equal(b.stack.querySelector('.wallet-motion-layer'),null);assert.equal(m.pending(),0);
  assert.match(source,/back.length>4\?'wallet-scroll-stack'/);
  assert.match(fs.readFileSync('interaction-ui.css','utf8'),/\.wallet-back-faces\{display:grid;grid-auto-rows:var\(--wallet-step\)/);
});
