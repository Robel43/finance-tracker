import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('CSV download starts with UTF-8 BOM and preserves Amharic and existing CSV protections', async ()=>{
  const priorDocument=globalThis.document;
  const createObjectURL=URL.createObjectURL, revokeObjectURL=URL.revokeObjectURL;
  let blob,filename,clicked=false;
  globalThis.document={
    documentElement:{dataset:{theme:'light',channel:'beta'}},
    querySelector:()=>null,
    createElement:()=>({click(){filename=this.download;clicked=true},remove(){}}),
    body:{appendChild(){}}
  };
  URL.createObjectURL=value=>{blob=value;return 'blob:csv-test'};
  URL.revokeObjectURL=()=>{};
  try{
    const source=readFileSync('app.js','utf8').replace(/'\.\/lib\.js(?:\?[^']*)?'/g,JSON.stringify(new URL('../lib.js',import.meta.url).href)).replace('\ninit();','\n')+'\nexport {state,exportCSV,download};';
    const m=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
    m.state.data={
      accounts:[{id:'bank',name:'ባንክ'}],
      categories:[{id:'salary',name:'ደመወዝ',type:'income'}],
      transactions:[{id:'example',type:'income',accountId:'bank',categoryId:'salary',date:{year:2019,month:4,day:1},amount:5000,note:'ማስታወሻ, "ጽሑፍ"',tags:['=1+1']}],
      settings:[]
    };
    m.exportCSV();
    assert.equal(clicked,true);
    assert.equal(filename,'birrtrack-transactions.csv');
    assert.equal(blob.type,'text/csv;charset=utf-8');
    const bytes=Buffer.from(await blob.arrayBuffer());
    assert.deepEqual([...bytes.subarray(0,3)],[0xef,0xbb,0xbf]);
    const value=bytes.subarray(3).toString('utf8');
    assert.ok(value.startsWith('"Date (E.C.)","Type"'));
    assert.ok(value.includes('"ደመወዝ","ባንክ","5000"'));
    assert.ok(value.includes('"ማስታወሻ, ""ጽሑፍ"""'));
    assert.ok(value.includes('"\'=1+1"'));
    // Generic download (including JSON backups) must not gain a BOM.
    m.download('test.json','{"name":"ባንክ"}');
    const jsonBytes=Buffer.from(await blob.arrayBuffer());
    assert.equal(jsonBytes[0],0x7b);
    assert.deepEqual(JSON.parse(jsonBytes.toString('utf8')),{name:'ባንክ'});
  }finally{
    globalThis.document=priorDocument;
    URL.createObjectURL=createObjectURL;
    URL.revokeObjectURL=revokeObjectURL;
  }
});
