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
    for (const file of ['build-beta.py','index.html','app.js','lib.js','styles.css','interaction-ui.css','PlusJakartaSans.ttf','OFL.txt','manifest.webmanifest','sw.js','beta-icons','icons','build-source']) {
      cpSync(file, join(dir,file), {recursive:true});
    }
    execFileSync('python3', ['build-beta.py'], {cwd:dir});
    const html = readFileSync(join(dir,'dist/index.html'),'utf8');
    const css = readFileSync(join(dir,'dist/interaction-ui.css'),'utf8');
    assert.match(html,/href="interaction-ui\.2\.0\.0-ui\.\d+\.css"/);
    assert.equal(css,readFileSync('interaction-ui.css','utf8'));
    const rev=html.match(/src="app\.(2\.0\.0-ui\.\d+)\.js"/)[1];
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
    fetch:async req=>({ok:true,clone:()=>({arrayBuffer:async()=>new ArrayBuffer(0)}),headers:{get:()=>req.url.includes('interaction-ui.')&&badCss?'text/html':req.url.includes('.css')?'text/css':req.url.includes('.js')?'application/javascript':'text/html'}})
  });
  let install;
  handlers.install({waitUntil:p=>{install=p}});
  await assert.rejects(install,/Invalid stylesheet/);
  assert.equal(puts.length,0);
  badCss=false;
  handlers.install({waitUntil:p=>{install=p}});
  await install;
  assert.ok(puts.some(url=>url.includes('interaction-ui.')));
});

test('new app and every shared module have matching revisioned cache URLs',()=>{
  const html=readFileSync('index.html','utf8'),app=readFileSync('app.js','utf8'),sw=readFileSync('sw.js','utf8');
  const revision=html.match(/src="app\.([^"]+)\.js"/)[1];
  const imports=[...app.matchAll(/from\s+['"](\.\/lib\.js[^'"]*)['"]/g)];
  assert.ok(imports.length);
  for(const [,ref] of imports){assert.equal(ref,'./lib.js?v='+revision);assert.ok(sw.includes("'./lib."+revision+".js'"));}
  assert.match(html,/id="boot-status"/);
  assert.match(html,/onerror="bootFailed\(\)"/);
});

test('production build matches the files that GitHub Pages serves and retains existing PWA identity',()=>{
  const dir=mkdtempSync(join(tmpdir(),'birrtrack-prod-test-'));
  try{
    for(const f of ['build-beta.py','build-source','app.js','lib.js','styles.css','interaction-ui.css','PlusJakartaSans.ttf','OFL.txt','manifest.webmanifest','icons','beta-icons'])cpSync(f,join(dir,f),{recursive:true});
    execFileSync('python3',['build-beta.py','--production'],{cwd:dir});
    const root=join(dir,'dist-production'),html=readFileSync(join(root,'index.html'),'utf8');
    const rev=html.match(/src="app\.([^"]+)\.js"/)[1];
    for(const f of ['index.html','sw.js','app.'+rev+'.js','lib.'+rev+'.js','styles.'+rev+'.css','interaction-ui.'+rev+'.css']){
      assert.deepEqual(readFileSync(join(root,f)),readFileSync(f),f+' differs from committed production build');
    }
    const manifest=JSON.parse(readFileSync(join(root,'manifest.webmanifest'),'utf8'));
    assert.equal(manifest.id,'/finance-tracker/');assert.equal(manifest.start_url,manifest.id);assert.equal(manifest.scope,manifest.id);
    assert.equal(manifest.short_name,'BirrTrack');assert.doesNotMatch(html,/data-channel="beta"|<title>BirrTrack Beta/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
