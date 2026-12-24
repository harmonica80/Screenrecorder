const {createLiveRecording}=require('../desktop/live-recording');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
(async()=>{
  const ff=process.env.FFMPEG_TEST_BINARY;
  const fixture=spawnSync(ff,['-v','error','-f','lavfi','-i','testsrc2=size=1696x960:rate=30','-t','8','-c:v','libvpx','-deadline','realtime','-cpu-used','8','-b:v','5M','-f','webm','pipe:1'],{maxBuffer:32*1024*1024});
  assert.equal(fixture.status,0,fixture.stderr.toString());
  for(const [quality,cap] of [['small',2],['balanced',4],['high',8]]){
    const file=path.resolve('size-'+quality+'.mp4');
    await fs.writeFile(file,'',{flag:'wx'});
    const live=createLiveRecording(ff,file,{format:'mp4',quality});
    try {
      for(let i=0;i<fixture.stdout.length;i+=65536)await live.append(fixture.stdout.subarray(i,i+65536));
      await live.finalize();
    } catch(error) {
      await live.cancel();
      throw error;
    }
    const size=(await fs.stat(file)).size;
    console.log('Mac size check',quality,size,'bytes / 8s');
    assert.ok(size>10000 && size<(cap*1000000*10/8)+50000);
    const check=spawnSync(ff,['-hide_banner','-i',file,'-f','null','-'],{encoding:'utf8'});
    assert.equal(check.status,0);
    assert.match(check.stderr,/1696x960/);
    assert.match(check.stderr,/frame=\s*240\b/);
    await fs.unlink(file);
  }
})().catch(error=>{console.error(error);process.exitCode=1});
