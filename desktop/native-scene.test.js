const {test} = require('node:test');
const assert = require('node:assert/strict');
const {matchCamera,validateRustOptions} = require('./rust-recorder');
const base={source:'monitor:4',format:'mp4'};
const rgba={w:1,h:1,hex:'ff880080'};
test('native fps, bitrate and overlays survive both IPC validation passes', ()=>{
  for(const fps of [15,24,30,60]){
    const input={...base,fps,mbps:20,
      camera:{device:'USB Video',shape:'circle',x:.2,y:.6,width:.17,aspect:1,decoration:rgba},
      watermark:{position:'top-left',width:.1,mx:.02,my:.03,texture:rgba}};
    const validated=validateRustOptions(input);
    assert.deepEqual(validateRustOptions(validated),validated);
    assert.equal(validated.fps,fps);
    assert.equal(validated.mbps,20);
    assert.deepEqual(validated.camera,input.camera);
    assert.deepEqual(validated.watermark.texture,rgba);
  }
  assert.equal(validateRustOptions(base).fps,30);
  for(const patch of [{fps:100},{mbps:0},{mbps:51},{mbps:NaN},{watermark:{texture:{...rgba,w:20}}}]){
    assert.throws(()=>validateRustOptions({...base,...patch}));
  }
});
test('DirectShow must match exactly one preview camera', ()=>{
  const list='[dshow @ a] "USB Video" (video)\r\n[dshow @ a] "Mic" (audio)';
  assert.equal(matchCamera('USB Video (abcd:1234)',list),'USB Video');
  assert.throws(()=>matchCamera('Mic',list));
  assert.throws(()=>matchCamera('USB Video',list+'\n'+list));
});
