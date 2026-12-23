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
    const photoData='data:image/png;base64,'+fs.readFileSync('.portrait-test.png').toString('base64');
    const info=await page.evaluate(async data=>{
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      const response=await fetch('/assets/person-model/vision_bundle.mjs',{method:'HEAD'});
      const type=response.headers.get('content-type');
      check(response.ok && /javascript/.test(type),'Module type '+type);
      const image=new Image();image.src=data;await image.decode();
      const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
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
      return {type,origin:location.origin,version:window.desktopRecorderBridge.version};
    },photoData);
    console.log('Packaged offline portrait and damaged RVM mask regression passed',info);
  }finally{await app.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
