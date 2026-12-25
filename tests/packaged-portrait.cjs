const {_electron}=require('../.model-tools/node_modules/playwright-core');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');

(async()=>{
  const dir=path.resolve('release-advanced/win-unpacked');
  const exe=fs.readdirSync(dir).find(x=>x.endsWith('.exe') && !x.startsWith('chrome'));
  const app=await _electron.launch({executablePath:path.join(dir,exe),timeout:45000});
  try{
    assert.equal(await app.evaluate(({app})=>app.isPackaged),true);
    const page=await app.firstWindow();
    await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/index\.html/,{timeout:20000});
    await page.waitForLoadState('load');
    const nativeDir=path.join(dir,'resources','native','portrait');
    const testPixels=await app.evaluate(({nativeImage},file)=>{
      const data=nativeImage.createFromPath(file).resize({width:256,height:256}).toBitmap();
      for(let i=0;i<data.length;i+=4){const r=data[i];data[i]=data[i+2];data[i+2]=r}
      return data.toString('base64');
    },path.resolve('.portrait-test.png'));
    const helper=require('node:child_process').spawnSync(path.join(nativeDir,'portrait.exe'),['--verify'],{
      cwd:nativeDir,input:Buffer.from(testPixels,'base64'),timeout:20000,windowsHide:true});
    assert.equal(helper.status,0,helper.stderr?.toString()||String(helper.error||helper.status));
    assert.equal(helper.stdout.length,65536);
    console.log('Native portrait face, clothing, wall',helper.stdout[55*256+112],helper.stdout[150*256+95],helper.stdout[20*256+220]);
    assert.ok(helper.stdout[55*256+112]>165 && helper.stdout[150*256+95]>140 && helper.stdout[20*256+220]<100);
    const photoData='data:image/png;base64,'+fs.readFileSync('.portrait-test.png').toString('base64');
    page.on('console',msg=>console.log('Renderer:',msg.text().slice(0,300)));
    const info=await page.evaluate(async data=>{
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      const response=await fetch('/assets/person-model/vision_bundle.mjs',{method:'HEAD'});
      const type=response.headers.get('content-type');
      check(response.ok && /javascript/.test(type),'Module type '+type);
      const image=new Image();image.src=data;await image.decode();
      const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
      check(segmentationQualitySelect.querySelector('[value=cpu]'),'manual CPU mode');
      let gpuMask;
      try {gpuMask=await directPortrait(canvas)}catch(e){console.log('DirectML unavailable on runner',String(e))}
      finally{desktopRecorder.stopPortrait()}
      if(gpuMask){
        check(gpuMask[0].getAsFloat32Array()[55*256+112]>.65,'GPU portrait');
        console.log('DirectML GPU inference passed');
      }
      const original=ctx.getImageData(225,110,1,1).data;
      const segmenter=await initializeQualitySegmenter();
      const result=segmenter.segmentForVideo(canvas,1);
      const wrong=document.createElement('canvas');wrong.width=wrong.height=512;
      const bad=wrong.getContext('2d');bad.fillStyle='white';bad.fillRect(320,0,192,512);
      webcamEffectCanvas.width=webcamEffectCanvas.height=512;
      try{
        for(const mode of ['remove','blur']){
          backgroundEffectSelect.value=mode;
          for(const rvm of [null,wrong]){
            resetMatteHistory();
            const mask=writeStabilizedMatte({confidenceMasks:result.confidenceMasks,rvmMatteCanvas:rvm});
            renderCamera2D({image:canvas},mask);
            const pixel=(x,y)=>webcamEffectCtx.getImageData(x,y,1,1).data;
            check(pixel(225,110).every((v,i)=>Math.abs(v-original[i])<4),'face lost '+mode);
            if(mode==='remove')check(pixel(440,40)[3]<20 && pixel(190,300)[3]>235,'background or clothes incorrect');
          }
        }
      }finally{result.close();}
      // Exercise both packaged worker models on real pixels.
      for (const fast of [false,true]){
        console.log('Testing worker',fast);
        const masks=await getPortrait(canvas,fast,segmentationGeneration);
        const mask=writeStabilizedMatte({confidenceMasks:masks});
        check(mask.getContext('2d').getImageData(225,110,1,1).data[3]>180,'worker portrait '+fast);
        stopSegmentationLoop();
      }
      // Move the subject between capture and inference completion. Check both
      // face detail and the alpha at the vacated location, in both directions.
      cameraStream=canvas.captureStream(30);
      webcamVideo.srcObject=cameraStream;
      let x=0;
      function drawScene(){
        ctx.fillStyle='#204080';ctx.fillRect(0,0,512,512);
        ctx.drawImage(image,100,0,256,400,x,10,240,390);
      }
      const pump=setInterval(drawScene,25);
      await Promise.race([webcamVideo.play(),wait(5000).then(()=>{throw Error('No camera frames');})]);
      const read=(context,x)=>context.getImageData(x,120,1,1).data;
      const shift=async pos=>{
        x=pos;
        for(let i=0;i<25;i++){
          await wait(15);
          ref.drawImage(webcamVideo,0,0);
          if(read(ref,pos+120)[0]>100 && read(ref,392-pos)[0]<65)return;
        }
        throw Error('Test source did not move');
      };
      const probe=document.createElement('canvas');probe.width=probe.height=512;
      const ref=probe.getContext('2d',{willReadFrequently:true});
      for(const mode of ['quality','performance','rvm']){
        segmentationQualitySelect.value=mode;
        for(const effect of ['remove','blur']){
          backgroundEffectSelect.value=effect;
          for(const pos of [0,272]){
            await shift(pos);
            captureSegmentationFrame(320);
            const before=read(snapshotCtx,pos+120);
            const alpha=new Float32Array(512*512);
            for(let y=10;y<400;y++)alpha.fill(1,512*y+pos,512*y+pos+240);
            isSegmenting=true;
            await shift(272-pos);
            await cameraTick();
            lastInference=performance.now()-60;
            acceptMatte({confidenceMasks:[{width:512,height:512,getAsFloat32Array:()=>alpha}]});
            isSegmenting=false;
            const face=read(webcamEffectCtx,pos+120);
            const wall=read(webcamEffectCtx,392-pos);
            check(face[3]===255 && face.every((v,i)=>Math.abs(v-before[i])<5),'mask out of sync '+mode+' '+effect);
            check(effect==='remove'?wall[3]===0:wall[0]<70,'ghost at other position '+mode+' '+effect);
          }
          lastMatteAt=performance.now()-500;
          renderEffectPreview();
          check(!effectReady && read(webcamEffectCtx,392)[3]===0,'stale pair '+mode);
          stopSegmentationLoop();
        }
      }
      clearInterval(pump);
      cameraStream.getTracks().forEach(t=>t.stop());webcamVideo.srcObject=null;cameraStream=null;
      return {latencyChecks:'portrait workers and moving subject / delayed mask pairs passed',type,origin:location.origin,version:window.desktopRecorderBridge.version};
    },photoData);
    console.log('Packaged offline portrait and damaged RVM mask regression passed',info);
  }finally{await app.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
