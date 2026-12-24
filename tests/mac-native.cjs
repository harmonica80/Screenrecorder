const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const ffmpeg=process.env.FFMPEG_TEST_BINARY;
for(const format of ['mp4','mkv']){
  const output=path.resolve('native-test.'+format);
  const input=JSON.stringify({format,output,ffmpeg,codec:'h264',quality:'balanced',fps:20,source:'monitor:1',microphone:true,systemAudio:true})+'\n';
  const result=spawnSync('vendor/native/screenrecorder-native',['--self-test'],{input,encoding:'utf8',timeout:30000});
  console.log(result.stdout,result.stderr);
  assert.equal(result.status,0);
  assert.match(result.stdout,/finished/);
  assert.doesNotMatch(result.stdout,/warning/);
  const decoded=spawnSync(ffmpeg,['-hide_banner','-i',output,'-map','0:v:0','-map','0:a:0','-f','null','-'],{encoding:'utf8'});
  assert.equal(decoded.status,0,decoded.stderr);
  assert.match(decoded.stderr,/Duration: 00:00:0(0\.9|1\.0)/);
  fs.unlinkSync(output);
}
