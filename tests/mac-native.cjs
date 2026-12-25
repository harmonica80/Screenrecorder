const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const ffmpeg=process.env.FFMPEG_TEST_BINARY;
for(const format of ['mp4','mkv']){
  const output=path.resolve('native-test.'+format);
  const camera=format==='mp4'?{x:0.5,y:0.25,width:0.25,aspect:1}:null;
  const watermark=camera?{width:0.1,mx:0.05,my:0.05,position:'top-left',clock:false,texture:{w:16,h:16,hex:'0000ffff'.repeat(256)}}:null;
  const config=JSON.stringify({watermark,camera,format,output,ffmpeg,codec:'h264',quality:'balanced',fps:20,source:'monitor:1',microphone:true,systemAudio:true})+'\n';
  function layer(channel){
    const data=Buffer.alloc(80*80*4);
    for(let y=8;y<44;y++)for(let x=10;x<70;x++){
      const i=(y*80+x)*4;
      data[i+channel]=255;data[i+3]=255;
    }
    return Buffer.concat([Buffer.from('frame\n'),data]);
  }
  const input=camera?Buffer.concat([Buffer.from(config),layer(0),layer(1)]):config;
  const result=spawnSync('vendor/native/screenrecorder-native',['--self-test'],{input,encoding:'utf8',timeout:30000});
  console.log(result.stdout,result.stderr);
  assert.equal(result.status,0);
  assert.match(result.stdout,/finished/);
  assert.doesNotMatch(result.stdout,/warning/);
  const decoded=spawnSync(ffmpeg,['-hide_banner','-i',output,'-map','0:v:0','-map','0:a:0','-f','null','-'],{encoding:'utf8'});
  assert.equal(decoded.status,0,decoded.stderr);
  assert.match(decoded.stderr,/Duration: 00:00:0(0\.9|1\.0)/);
  if(camera){
    for(const [time,ch] of [['0.2',0],['0.8',1]]){
      const frame=spawnSync(ffmpeg,['-v','error','-i',output,'-ss',time,'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
      assert.equal(frame.status,0);
      const pixel=(x,y)=>Array.from(frame.stdout.subarray((y*320+x)*3,(y*320+x)*3+3));
      const stamp=pixel(30,23);
      assert.ok(stamp[2]>180 && stamp[0]<80,'watermark '+stamp);
      const top=pixel(200,65),bottom=pixel(200,110);
      console.log('Mac native camera pixels',top,bottom);
      assert.ok(top[ch]>180 && top[1-ch]<75);
      assert.ok(bottom.every(v=>v>85 && v<150));
    }
  }
  fs.unlinkSync(output);
}
