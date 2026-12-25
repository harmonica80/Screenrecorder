const test=require('node:test');
const assert=require('node:assert/strict');
const {estimate,monitor,checkSpace}=require('./windows-storage');
test('mixed AAC counted once, PCM scratch counted separately',()=>{
  const a=estimate({},1e10),b=estimate({microphone:true},1e10),c=estimate({microphone:true,systemAudio:true},1e10);
  assert.equal(a.minute,'30.0');assert.equal(b.minute,'31.2');assert.equal(c.hour,'1.87');
  assert.ok(a.seconds>b.seconds && b.seconds>c.seconds);
  assert.equal(estimate({mbps:50},512*1024*1024).seconds,0);
  assert.ok(estimate({},1e10,5e9,100).seconds<a.seconds);
});
test('warning once, critical stops once, keeps mux reserve',async()=>{
  let free=8e9,stops=0;
  const events=[];
  const disk=monitor({},'video.mp4',42,e=>events.push(e),()=>stops++,async()=>free,async()=>({size:1e9}));
  await disk.check(2000);
  assert.ok(!events[0].warn);
  free=1.8e9;await disk.check(2001);await disk.check(2002);
  assert.ok(events[1].warn&&!events[2].warn);assert.equal(stops,0);
  free=1.59e9;await disk.check(2003);await disk.check(2004);
  assert.equal(stops,1);assert.ok(events[3].critical);
});
test('a closed session ignores late space reports',async()=>{
  const events=[];
  const disk=monitor({},'video.mp4',42,e=>events.push(e),()=>events.push('stop'),async()=>1,async()=>({size:1}));
  const check=disk.check(1);disk.close();await check;assert.deepEqual(events,[]);
});
test('preflight returns overlay data without prompting, blocks only unsafe space',async()=>{
  const folder=process.cwd();
  const p=await checkSpace(folder,{},async()=>1e10);
  assert.equal(p.folder,folder);
  assert.equal(p.freeGB,'10.00');
  assert.equal(p.warn,false);
  assert.equal((await checkSpace(folder,{},async()=>600000000)).warn,true);
  await assert.rejects(checkSpace(folder,{},async()=>1),/可用空間不足/);
});
