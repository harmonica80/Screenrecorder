const test=require('node:test');
const assert=require('node:assert/strict');
const {macSources}=require('./mac-sources');
const screen={id:'screen:42:0',display_id:'42',name:'Screen',thumbnail:{isEmpty:()=>false,toDataURL:()=>'preview'}};
const make=(getSources,permission=()=>'granted',nativeList=async()=>[])=>macSources({getSources,permission,nativeList});
test('Failed to get sources after denial gives a permission message',async()=>{
  let state='not-determined',calls=0;
  const picker=make(async()=>{calls++;state='denied';throw Error('Failed to get sources.')},()=>state);
  await assert.rejects(picker.list('screen',false),/尚未允許/);
  assert.equal(calls,1);
});
test('Recover without thumbnails and reuse the exact selected source once',async()=>{
  let calls=0;
  const picker=make(async opts=>{
    calls++;assert.deepEqual(opts.types,['screen']);
    if(opts.thumbnailSize.width)throw Error('Failed to get sources.');
    return [screen];
  });
  assert.equal((await picker.list('screen',false))[0].thumbnail,'');
  assert.equal(picker.take(screen.id),screen);
  assert.throws(()=>picker.take(screen.id));assert.equal(calls,2);
});
test('Rust IDs and thumbnails, then native fallback',async()=>{
  const picker=make(async()=>[screen]);
  assert.equal((await picker.list('screen',true))[0].id,'monitor:42');
  const fallback=make(async()=>{throw Error('Failed to get sources.')},()=> 'granted',async kind=>[{id:kind+':9'}]);
  assert.equal((await fallback.list('window',true))[0].id,'window:9');
  await assert.rejects(fallback.list('window',false),/視窗清單/);
});
test('Old requests cannot replace a newer choice',async()=>{
  let finish;
  const picker=make(async()=>new Promise(resolve=>{finish=resolve}));
  const rows=picker.list('screen',false);
  picker.clear();finish([screen]);
  assert.deepEqual(await rows,[]);assert.throws(()=>picker.take(screen.id));
});
