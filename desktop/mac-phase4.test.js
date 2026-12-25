const {test}=require('node:test');
const assert=require('node:assert/strict');
const {estimate}=require('./mac-preflight');
const {findUpdate}=require('./updates');
const {validateRustOptions}=require('./rust-recorder');
test('Mac estimate includes mixed audio once, reserves space per source',()=>{
  const free=32e9;
  const a=estimate(4,{},free),b=estimate(4,{microphone:true},free),c=estimate(4,{microphone:true,systemAudio:true},free);
  assert.equal(a.minute,'30.0');
  assert.equal(b.minute,'31.2');
  assert.equal(c.hour,'1.87');
  assert.ok(a.seconds>b.seconds && b.seconds>c.seconds);
  assert.equal(estimate(8,{},536870912).seconds,0);
});
test('Mac releases match version, platform, channel and CPU',()=>{
  const release=(v,arch)=>({tag_name:'advanced-v'+v,assets:[{name:'Screenrecorder-Pro-Advanced-'+v+'-Mac-'+arch+'.dmg'}]});
  const list=[release('1.1.0','x64'),release('1.2.0-beta.1','arm64'),{...release('2.0.0','arm64'),draft:true},{...release('1.0.0','arm64'),tag_name:'v3.0.0'}];
  assert.equal(findUpdate(list,'1.0.0','mac-arm64').status,'unpublished');
  assert.equal(findUpdate(list,'1.0.0','mac-x64').latestVersion,'1.1.0');
  assert.equal(findUpdate(list,'1.0.0-beta.9','mac-arm64').latestVersion,'1.2.0-beta.1');
});
test('Mac retains device and limits without upscaling settings',{skip:process.platform!=='darwin'},()=>{
  const args={format:'mp4',source:'monitor:1',microphone:true,microphoneName:'usb:1'};
  for(const maxEdge of [4096,2560,1920,1280]){
    const o=validateRustOptions({...args,maxEdge});
    assert.equal(o.maxEdge,maxEdge);
    assert.equal(o.microphoneName,'usb:1');
  }
});
