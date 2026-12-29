import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';

test('Beta deployment really contains every versioned stylesheet and module', () => {
  const dir = mkdtempSync(join(tmpdir(), 'birrtrack-beta-test-'));
  try {
    for (const file of ['build-beta.py','index.html','app.js','lib.js','styles.css','interaction-ui.css','PlusJakartaSans.ttf','OFL.txt','manifest.webmanifest','sw.js','beta-icons']) {
      cpSync(file, join(dir,file), {recursive:true});
    }
    execFileSync('python3', ['build-beta.py'], {cwd:dir});
    const html = readFileSync(join(dir,'dist/index.html'),'utf8');
    const css = readFileSync(join(dir,'dist/interaction-ui.css'),'utf8');
    assert.match(html,/href="interaction-ui\.preview\.5-ui\.\d+\.css"/);
    assert.equal(css,readFileSync('interaction-ui.css','utf8'));
    const rev=html.match(/src="app\.(preview\.5-ui\.\d+)\.js"/)[1];
    const deployedApp=readFileSync(join(dir,'dist','app.'+rev+'.js'),'utf8');
    const worker=readFileSync(join(dir,'dist','sw.js'),'utf8');
    assert.match(deployedApp,new RegExp('from \'\\./lib\\.'+rev.replaceAll('.','\\.')+'\\.js\''));
    assert.ok(worker.includes('./lib.'+rev+'.js'));
    assert.equal(readFileSync(join(dir,'dist','lib.'+rev+'.js'),'utf8'),readFileSync('lib.js','utf8'));
    assert.equal(readFileSync(join(dir,'dist','interaction-ui.'+rev+'.css'),'utf8'),css);
    assert.match(readFileSync(join(dir,'dist','_headers'),'utf8'),/sw\.js\s+Cache-Control: no-cache/);
    assert.match(css,/\.modal\.flow-sheet\s*\{[^}]*display:flex/);
    assert.match(css,/\.flow-category-row\s*\{[^}]*display:grid/);
    assert.match(css,/\.flow-sheet-header\s*\{[^}]*display:flex/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('service worker must refuse a stylesheet accidentally served as HTML', async () => {
  const handlers = {};
  const puts = [];
  let badCss = true;
  vm.runInNewContext(readFileSync('sw.js','utf8'),{
    self:{registration:{scope:'https://example.test/'},addEventListener:(name,fn)=>{handlers[name]=fn}},
    URL,
    caches:{open:async()=>({put:async(req)=>{puts.push(req.url)}})},
    Request:class {constructor(url){this.url=url}},
    fetch:async req=>({ok:true,clone:()=>({arrayBuffer:async()=>new ArrayBuffer(0)}),headers:{get:()=>req.url.includes('interaction-ui.css')&&badCss?'text/html':req.url.includes('.css')?'text/css':req.url.includes('.js')?'application/javascript':'text/html'}})
  });
  let install;
  handlers.install({waitUntil:p=>{install=p}});
  await assert.rejects(install,/Invalid stylesheet/);
  assert.equal(puts.length,0);
  badCss=false;
  handlers.install({waitUntil:p=>{install=p}});
  await install;
  assert.ok(puts.some(url=>url.includes('interaction-ui.css')));
});

test('new app and every shared module have matching revisioned cache URLs',()=>{
  const html=readFileSync('index.html','utf8'),app=readFileSync('app.js','utf8'),sw=readFileSync('sw.js','utf8');
  const revision=html.match(/src="app\.js\?v=([^"]+)"/)[1];
  const imports=[...app.matchAll(/from\s+['"](\.\/lib\.js[^'"]*)['"]/g)];
  assert.ok(imports.length);
  for(const [,ref] of imports){assert.equal(ref,'./lib.js?v='+revision);assert.ok(sw.includes("'"+ref+"'"));}
  assert.match(html,/id="boot-status"/);
  assert.match(html,/onerror="bootFailed\(\)"/);
});
