const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {spawnSync}=require('node:child_process');
const {createLiveRecording}=require('../desktop/live-recording');
module.exports=async function testMacMix(page){
  const ff=process.env.FFMPEG_TEST_BINARY;
  const fixture=spawnSync(ff,['-v','error','-i','.mic-fixture.webm','-vn','-ar','48000','-ac','1','-f','f32le','pipe:1']);
  assert.equal(fixture.status,0);
  const result=await page.evaluate(async base64=>{
    const ctx=new AudioContext({sampleRate:48000});
    await ctx.resume();
    const mic=ctx.createMediaStreamDestination(),system=ctx.createMediaStreamDestination();
    const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    const data=new Float32Array(bytes.buffer);
    const clip=ctx.createBuffer(1,data.length,48000);
    clip.copyToChannel(data,0);
    function feed(dest,offset){
      const node=ctx.createBufferSource();
      node.buffer=clip;node.connect(dest);node.start(offset,0,0.45);
    }
    const original=navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia=async()=>mic.stream;
    try{
      const input=await openMacMic();
      const dest=attachMacMix(input,system.stream.getAudioTracks()[0]);
      const canvas=document.createElement('canvas');
      canvas.width=320;canvas.height=180;
      const paint=()=>canvas.getContext('2d').fillRect(0,0,320,180);
      const pump=setInterval(paint,32);
      const video=canvas.captureStream(30);
      const recorder=new MediaRecorder(new MediaStream([...dest.stream.getAudioTracks(),...video.getVideoTracks()]),{mimeType:'video/webm;codecs=vp8,opus'});
      const chunks=[];
      recorder.ondataavailable=e=>chunks.push(e.data);
      const done=new Promise(resolve=>recorder.onstop=resolve);
      recorder.start();paint();
      feed(system,ctx.currentTime+0.2);
      await wait(900);
      if(input.heard)throw Error('System audio triggered mic meter');
      feed(mic,ctx.currentTime+0.15);
      await wait(850);
      if(!input.heard)throw Error('No mic signal');
      const start=ctx.currentTime+0.1;
      feed(mic,start);feed(system,start);await wait(820);
      recorder.stop();await done;
      clearInterval(pump);video.getTracks().forEach(t=>t.stop());
      return await new Promise(resolve=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(new Blob(chunks));
      });
    }finally{
      navigator.mediaDevices.getUserMedia=original;closeMacMic();
      system.stream.getTracks().forEach(t=>t.stop());await ctx.close();
    }
  },fixture.stdout.toString('base64'));
  const output='mac-mix-test.mp4';
  await fs.writeFile(output,'');
  const live=createLiveRecording(ff,output,{format:'mp4'});
  try{await live.append(Buffer.from(result,'base64'));await live.finalize()}catch(e){await live.cancel();throw e}
  const pcm=spawnSync(ff,['-v','error','-i',output,'-vn','-ac','1','-ar','48000','-f','f32le','pipe:1']);
  assert.equal(pcm.status,0);
  function rms(start,end){
    let sum=0,n=0;
    for(let i=Math.floor(48000*start);i<48000*end;i++){sum+=pcm.stdout.readFloatLE(4*i)**2;n++}
    return Math.sqrt(sum/n);
  }
  const levels=[rms(.32,.53),rms(1.18,1.39),rms(1.98,2.19)];
  console.log('Mac MP4 system/mic/combined RMS',levels);
  assert.ok(levels[0]>.01 && levels[1]>.01 && levels[2]>.01);
  await fs.unlink(output);
};
