const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
test('browser scripts parse and control IDs are unique',()=>{
  for(const [,src,code] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)){
    const local=src.match(/src="(assets\/[^"]+)"/);
    if(local)new vm.Script(fs.readFileSync(local[1],'utf8'));
    else if(!src.includes('src=') && !src.includes('application/json'))new vm.Script(code);
  }
  const ids=[...html.replace(/<script[\s\S]*?<\/script>/gi,'').matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
});
test('editor uses one cancellable seek, rejecting media errors and releasing handlers',async()=>{
  const stub={before(){},after(){},append(){},setAttribute(){},classList:{add(){}}};
  stub.parentElement=stub;
  const context={document:{getElementById:()=>stub,createElement:()=>stub,querySelectorAll:()=>[]},window:{},setTimeout,clearTimeout,DOMException};
  vm.runInNewContext(fs.readFileSync('assets/recorder-tools.js','utf8'),context);
  const {seek}=context.window.recorderTools;
  const video=new EventTarget(), controller=new AbortController();
  const first=seek(video,3,controller.signal);
  video.dispatchEvent(new Event('seeked'));
  await first;
  assert.equal(video.currentTime,3);
  const second=seek(video,9,controller.signal);
  video.dispatchEvent(new Event('error'));
  await assert.rejects(second);
  const third=seek(video,5,controller.signal);
  controller.abort();
  await assert.rejects(third);
  for(const event of ['error','emptied','seeked'])assert.equal(require('node:events').getEventListeners(video,event).length,0);
});
