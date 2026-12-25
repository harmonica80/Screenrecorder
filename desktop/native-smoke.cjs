// Windows CI smoke: capture a real desktop through WGC, pause/resume, mux a
// video track, then fully decode the result with FFmpeg. Audio needs device tests.
const path = require('node:path');
const fs = require('node:fs/promises');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { listRustSources, createRustRecording } = require('./rust-recorder');
const exec = promisify(execFile);
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
(async () => {
  const binary = path.resolve('vendor/native/screenrecorder-native.exe');
  const ffmpeg = path.resolve('vendor/ffmpeg/ffmpeg.exe');
  const sources = await listRustSources(binary,'screen');
  if (!sources.length) throw new Error('Windows CI has no capture display');
  for (const source of sources) {
    const p=source.preview;
    if (!p?.bgra || p.w*p.h*8 !== p.bgra.length || p.w>960 || p.h>600) throw new Error('Missing Rust monitor preview');
    console.log('Native monitor preview',source.name,p.w,p.h);
  }
  const folder = path.resolve('native-smoke-output');
  await fs.mkdir(folder,{recursive:true});
  const file = path.join(folder,'smoke.mp4');
  const events = [];
  const recording = createRustRecording(binary,ffmpeg,file,{
    source:sources[0].id,format:'mp4',codec:'h264',quality:'small',software:true,
    systemAudio:false,microphone:false,fps:24,mbps:6,maxEdge:1280,
    crop:{x:32,y:32,width:480,height:320,sourceWidth:sources[0].preview.width,sourceHeight:sources[0].preview.height},
    watermark:{texture:{w:1,h:1,hex:'ff0000ff'},width:0.12,position:'top-left',mx:0,my:0}
  }, event => { events.push(event); console.log(JSON.stringify(event)); });
  try {
    const ready = await recording.ready;
    if (!ready.gpuCrop || ready.pixel!=='yuv420p' || ready.width!==480 || ready.height!==320 || ready.fps!==24 || ready.mbps!==6 || !ready.watermark) throw new Error('Wrong native profile');
    await delay(1200);
    await recording.pause(true);
    await delay(1200);
    await recording.pause(false);
    await delay(1200);
    await recording.finalize();
    if (recording.result.seconds < 2 || recording.result.seconds > 3.5) throw new Error('Pause leaked into video duration');
    await exec(ffmpeg,['-v','error','-i',file,'-f','null','-'],{windowsHide:true,timeout:60000});
    const decoded=await exec(ffmpeg,['-hide_banner','-i',file,'-frames:v','1','-f','null','-'],{windowsHide:true});
    if(!decoded.stderr.includes('480x320'))throw Error('Unexpected crop dimensions');
    const {stdout} = await exec(ffmpeg,['-v','error','-i',file,'-frames:v','1','-vf','crop=8:8:4:4,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{encoding:'buffer',windowsHide:true});
    if (stdout.length!==3 || stdout[0]<180 || stdout[1]>60 || stdout[2]>60) throw new Error('Red layer missing in decoded MP4');
    if (!events.some(e=>e.event==='storage' && Number(e.freeGB)>0 && !e.critical))throw Error('Storage monitor did not report free space');
    if (events.some(e=>e.event==='warning'||e.event==='error')) throw new Error('Capture reported a warning/error');
    console.log('Native WGC capture, pause/resume, MP4 mux and full video decode passed.');
  } finally { await recording.cancel(); }
  const overlayFile=path.join(folder,'camera.mp4');
  let timer;
  const overlay=createRustRecording(binary,ffmpeg,overlayFile,{
    source:sources[0].id,format:'mp4',codec:'h264',quality:'small',software:false,fps:24,
    camera:{processed:true,device:'processed',shape:'square',x:0,y:0,width:0.2,aspect:1}
  }, event=>{
    if(event.event!=='cameraSize')return;
    const bytes=Buffer.alloc(event.width*event.height*4);
    for(let i=0;i<bytes.length;i+=4){bytes[i+1]=255;bytes[i+3]=255;}
    timer=setInterval(()=>overlay.cameraFrame(bytes),100);
  });
  try{
    const ready=await overlay.ready;
    if(!ready.camera || ready.gpuCrop || !['nv12','yuv420p','bgra'].includes(ready.pixel))throw Error('Invalid camera profile');
    console.log('Selected encoder',ready.encoder,ready.pixel);
    await delay(650);
    await overlay.pause(true);await delay(200);await overlay.pause(false);
    await delay(650);
    await overlay.finalize();
    const {stdout}=await exec(ffmpeg,['-v','error','-i',overlayFile,'-frames:v','1','-vf','crop=8:8:4:4,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{encoding:'buffer',windowsHide:true});
    if(stdout.length!==3||stdout[0]>60||stdout[1]<180||stdout[2]>60)throw Error('Camera layer missing in decoded MP4');
    console.log('Processed camera pipe, pause/resume and decoded overlay passed.');
  }finally{clearInterval(timer);await overlay.cancel();}
})().catch(error=>{ console.error(error); process.exitCode=1; });
