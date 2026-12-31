const {_electron}=require('../.model-tools/node_modules/playwright-core');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');

(async()=>{
  const dir=path.resolve('release-advanced/win-unpacked');
  const exe=process.env.MAC_APP_EXE || fs.readdirSync(dir).find(x=>x.endsWith('.exe') && !x.startsWith('chrome'));
  const app=await _electron.launch({executablePath:process.env.MAC_APP_EXE || path.join(dir,exe),timeout:45000});
  try{
    assert.equal(await app.evaluate(({app})=>app.isPackaged),true);
    const page=await app.firstWindow();
    await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\/index\.html/,{timeout:20000});
    await page.waitForLoadState('load');
    if(process.env.MAC_APP_EXE){
      // The runner's preferred language can differ from the locale of the fixtures.
      const initial = await page.evaluate(()=>desktopRecorderBridge.language.preference);
      const selectLanguage = async code => {
        await page.locator('#languagePicker > button').click();
        await page.locator('[data-language="'+code+'"]').click();
        await page.waitForFunction(v=>document.querySelector('[data-language="'+v+'"]').getAttribute('aria-pressed')==='true' &&
          !document.querySelector('#languagePicker > button').disabled,code);
      };
      for(const [code,title] of Object.entries({en:'Screen Recorder Pro Advanced',ja:'画面録画ツール Pro 上級版',ko:'화면 녹화 도구 Pro 고급 버전','zh-CN':'屏幕录制工具 Pro 高级版','zh-TW':'螢幕錄影工具 Pro 進階版'})){
        await selectLanguage(code);
        assert.equal(await page.locator('html').getAttribute('lang'),code);
        assert.equal(await page.locator('h1').textContent(),title);
      }
      // Keep the active page in zh-TW for the existing localized assertions.
      await page.evaluate(code=>desktopRecorderBridge.setLanguage(code), initial);

      await assert.rejects(page.evaluate(()=>desktopRecorder.prepareRecording({engine:'browser',format:'mp4'})),/Rust/);
      // Reproduce the exact Electron failure through the real packaged IPC bridge.
      await app.evaluate(({desktopCapturer,systemPreferences})=>{
        const get=desktopCapturer.getSources, status=systemPreferences.getMediaAccessStatus;
        globalThis.restoreSources=()=>{
          desktopCapturer.getSources=get;
          systemPreferences.getMediaAccessStatus=status;
        };
        desktopCapturer.getSources=async()=>{throw Error('Failed to get sources.')};
        systemPreferences.getMediaAccessStatus=type=>type==='screen'?'denied':status.call(systemPreferences,type);
      });
      try{
        await page.evaluate(()=>{window.pickerResult=chooseDesktopCaptureSource(true)});
        const grid=page.locator('#desktopSourcePicker [data-grid]');
        await grid.getByText('開啟螢幕錄製權限').waitFor({timeout:8000});
        const message=await grid.innerText();
        assert.match(message,/尚未允許/);
        assert.doesNotMatch(message,/Mac 系統選擇器/);
        assert.doesNotMatch(message,/Failed to get sources|Error invoking remote/);
        await page.locator('#desktopSourcePicker [data-cancel]').click();
        assert.equal(await page.evaluate(()=>window.pickerResult),false);
        console.log('Mac picker denial IPC recovery passed');
      }finally{await app.evaluate(()=>globalThis.restoreSources())}
    }
    const photoData='data:image/png;base64,'+fs.readFileSync('.portrait-test.png').toString('base64');
    page.on('console',msg=>console.log('Renderer:',msg.text().slice(0,300)));
    const info=await page.evaluate(async data=>{
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      if (navigator.platform.startsWith('Mac')) {
        check(isMacAdvanced && recordingEngine.value==='rust' && recordingEngine.options.length===1,'Mac capture engine');
        const info={folder:'/Movies',rate:4,minute:'31.2',hour:'1.87',freeGB:'70.85',seconds:45360,cropped:true,originalWidth:3840,originalHeight:2160,areaWidth:2560,areaHeight:1440,width:1920,height:1080,fps:30};
        renderSpace(info,true);
        check(spaceEl('spaceSize').textContent.includes('框選 2560') && spaceEl('spaceSummary').textContent.includes('12 小時 36 分鐘'),'Mac storage and crop');
        spaceEl('hideSpace').click();
        renderSpace(info,true);
        check(spaceEl('spaceCard').hidden&&!spaceEl('showSpace').hidden,'remember collapsed space');
        renderSpace({...info,seconds:90});
        check(spaceEl('spaceCard').hidden && spaceEl('showSpace').textContent.includes('1 分鐘'),'Mac low space warning');
        spaceEl('showSpace').click();
        check(!spaceEl('spaceCard').hidden && spaceEl('showSpace').hidden,'Mac reopen capacity');
        const hint=document.getElementById('nativeEstimate');
        for(const [value,rate] of [['small',2],['high',8],['balanced',4]]){
          advancedQuality.value=value;advancedQuality.dispatchEvent(new Event('change'));
          check(hint.textContent.includes(rate+' Mbps') && hint.textContent.includes('GB／小時'),'Mac live size estimate '+value);
        }
        recordingEngine.value='rust';recordingEngine.dispatchEvent(new Event('change'));
        check(!document.getElementById('rustEngineSettings').hidden && !document.getElementById('watermarkPanel').classList.contains('mode-hidden'),'Mac native controls');
        check(!document.getElementById('cameraTogglePanel').classList.contains('mode-hidden') && !cameraControls.classList.contains('mode-hidden'),'Mac camera controls');
        check(document.getElementById('nativeEstimate').textContent.includes('4 Mbps'),'Mac native balanced rate');
        recordingEngine.value='browser';recordingEngine.dispatchEvent(new Event('change'));
        check(recordingEngine.value==='rust' && !watermarkToggle.checked && !nativeWatermark(),'Mac native-only restored settings');
        check(!displaySurfaceMode.querySelector('[value="region"]').disabled,'region available');
        check(document.getElementById('macResolution').value==='4096','Retina default');
        check(document.getElementById('macResolution').options.length===4 && document.getElementById('macResolution').options[3].value==='1280','Mac resolution choices');
        check(document.getElementById('macMicDevice') && document.getElementById('micTest') && !document.getElementById('checkUpdatesBtn').hidden,'Mac microphone and updates');
        watermarkToggle.checked=true;watermarkTypeSelect.value='datetime';
        check(nativeWatermark().clock,'date/time stamp');
        watermarkToggle.checked=false;
        check(document.getElementById('desktopVersionLabel').textContent.includes('Mac'),'Mac edition');
      }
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
      if(isMacAdvanced){
        const saved=[cameraShapeSelect.value,backgroundEffectSelect.value];
        cameraShapeSelect.value='circle';backgroundEffectSelect.value='none';
        cameraTarget={width:160,height:160};
        await sendEffectFrame();
        check(packetCtx.getImageData(0,0,1,1).data[3]===0 && packetCtx.getImageData(80,80,1,1).data[3]===255,'Mac clipped raw camera');
        cameraTarget=null;
        [cameraShapeSelect.value,backgroundEffectSelect.value]=saved;
      }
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
