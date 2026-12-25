const {app,BrowserWindow,nativeImage}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const {listRustSources}=require('./rust-recorder');
const temp=path.resolve('.advanced-settings-smoke.html');
async function run() {
  const check=(condition,msg)=>{if (!condition) throw Error(msg)};
  const id=n=>document.getElementById(n);
  const choose=(el,value)=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))};
  const visible=el=>el.getClientRects().length>0;
  if (recordingAdvancedPanel.classList.contains('panel-collapsed')) recordingAdvancedPanelToggle.click();
  const space={folder:'C:/Test',rate:4,minute:'31.2',hour:'1.87',freeGB:'70.85',seconds:45360};
  renderSpace(space,true);
  check(!id('spaceCard').hidden && id('spaceSummary').textContent.includes('12 小時 36 分鐘'),'space preview');
  id('hideSpace').click();
  renderSpace(space,true);
  check(id('spaceCard').hidden&&!id('showSpace').hidden,'remember collapsed space');
  renderSpace({...space,seconds:90,warn:true});
  check(id('spaceCard').hidden && id('showSpace').textContent.includes('1 分鐘'),'low warning without modal');
  id('showSpace').click();
  check(!id('spaceCard').hidden&&id('showSpace').hidden,'reopen capacity');
  check(!visible(recordingEngine)&&recordingEngine.value==='rust','Rust default');
  check(!displaySurfaceMode.querySelector('[value=region]').disabled,'region enabled');
  check(id('nativeMaxEdge').options.length===4 && id('nativeMaxEdge').value==='4096','resolution options');
  check(id('nativeMic').options[1]?.value==='USB test','native inputs');
  choose(id('nativeMic'),'USB test');
  check(id('nativeEstimate').textContent.includes('GB／小時'),'storage summary');
  if(!micToggle.checked)micToggle.click();
  await id('testNativeMic').onclick();
  check(window.testPeak>0 && id('nativeMicLevel').value===0 && !id('testNativeMic').disabled,'mic test and reset');
  check(window.recordingPreferences.storage.getItem('windowsNativeMic')==='USB test','remember microphone');
  choose(advancedFormat,'webm');
  check(advancedFormat.value==='mp4'&&!visible(advancedAutoConvert)&&!visible(advancedRecordingMode)&&!visible(encodingPresetSelect),'Rust only');
  check(visible(nativeRate)&&visible(advancedQuality)&&!visible(micDeviceSelect),'Rust auto');
  choose(backgroundEffectSelect,'image');
  check(!id('virtualPhotoRow').hidden && !id('effectInfo').hidden && !segmentationQualitySelect.closest('label').classList.contains('mode-hidden'),'native virtual backdrop');
  choose(backgroundEffectSelect,'remove');
  check(id('virtualPhotoRow').hidden && backgroundEffectSelect.value==='remove','native cutout');
  const tile=(color)=>{const c=document.createElement('canvas');c.width=c.height=8;
    const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,8,8);return c};
  const red=tile('red'),blue=tile('blue'),clear=tile('transparent'),white=tile('white');
  const target=tile('white').getContext('2d');
  const draw=window.createCameraCompositor();
  if(draw){
    draw(target,red,clear,blue,0);
    check(target.getImageData(1,1,1,1).data[3]===0,'alpha');
    draw(target,red,clear,blue,2);
    check(target.getImageData(1,1,1,1).data[2]>230,'virtual backdrop');
    draw(target,red,white,blue,1);
    check(target.getImageData(1,1,1,1).data[0]>230,'matte foreground');
    console.log('WebGL camera compositor passed');
  } else console.log('WebGL unavailable in runner');
  backgroundPhoto=blue;
  webcamEffectCanvas.width=webcamEffectCanvas.height=8;
  choose(backgroundEffectSelect,'image');
  renderCamera2D({image:red,rvmForegroundCanvas:red,rvmMatteCanvas:clear},clear);
  check(webcamEffectCtx.getImageData(1,1,1,1).data[2]>230,'2D virtual backdrop');
  backgroundPhoto=null;
  check(segmentationQualitySelect.value==='quality','default portrait model');
  const photo=new Image();
  photo.src='./.portrait-test.png';
  await photo.decode();
  const segmenter=await initializeQualitySegmenter();
  const portrait=segmenter.segmentForVideo(photo,1);
  try{
    check(portrait.confidenceMasks.length===6,'six portrait categories');
    const w=webcamEffectCanvas.width=photo.naturalWidth;
    const h=webcamEffectCanvas.height=photo.naturalHeight;
    const pixel=(ctx,x,y)=>ctx.getImageData(x,y,1,1).data;
    const original=tile('black');original.width=w;original.height=h;
    const ref=original.getContext('2d');ref.drawImage(photo,0,0);
    for(const mode of ['remove','blur']){
      choose(backgroundEffectSelect,mode);
      const mask=writeStabilizedMatte(portrait);
      renderCamera2D({image:photo},mask);
      const face=pixel(webcamEffectCtx,225,110);
      const suit=pixel(webcamEffectCtx,190,300);
      const wall=pixel(webcamEffectCtx,440,40);
      const before=pixel(ref,225,110);
      check(face[3]>=250 && before.slice(0,3).every((v,i)=>Math.abs(v-face[i])<=3),'original face '+mode+' '+face);
      if(mode==='remove')check(wall[3]<20 && suit[3]>235,'portrait alpha '+wall+' '+suit);
      if(draw){
        draw(target,original,mask,original,mode==='remove'?0:1);
        check(pixel(target,3,1)[3]>240,'GPU face alpha');
      }
    }
  }finally{portrait.close();}
  choose(backgroundEffectSelect,'none');
  choose(nativeRate,'custom');
  check(!visible(advancedQuality)&&visible(nativeMbps),'custom rate');
  editorPanel.classList.remove('hidden');
  check(visible(id('clipQuality')),'independent editor quality');
  editorVideoDuration=60;editStartInput.value='0:00';editEndInput.value='0:30';splitTimeInput.value='0:15';
  choose(id('clipQuality'),'custom');
  check(visible(id('clipRate')) && id('clipEstimate').textContent.includes('23.1 MB'),'custom size estimate');
  check(outputEngineSelect.options.length===2 && !visible(id('clipContainer')),'two editing modes');
  choose(outputEngineSelect,'original');
  check(visible(id('clipContainer')) && id('clipContainer').value==='source' && id('clipContainer').options.length===2,'default original container');
  choose(id('clipContainer'),'mkv');
  check(outputEngineSelect.parentElement.nextElementSibling.textContent.includes('輸出 MKV'),'MKV summary');
  check(!visible(id('clipRate'))&&!visible(id('clipQuality'))&&!visible(id('advancedConvertBtn')),'no encoding controls in copy mode');
  choose(outputEngineSelect,'native');
  check(!visible(id('clipContainer')) && visible(id('clipRate')),'restore precise editing controls');
  choose(id('clipFormat'),'webm');
  check(!visible(id('clipCodec')) && visible(id('clipQuality')),'webm uses VP9');
  editorVideoDuration=0;
  editorPanel.classList.add('hidden');
  choose(advancedFormat,'mkv');
  check(!visible(encodingPresetSelect)&&visible(advancedCodec),'native mkv');
  choose(recordingEngine,'browser');
  check(recordingEngine.value==='rust' && !visible(encodingPresetSelect),'ignore old browser preference');
  choose(advancedFormat,'webm');
  check(advancedFormat.value==='mp4'&&advancedFormat.options[2].disabled,'invalid saved format');
  choose(displaySurfaceMode,'monitor');
  const result=chooseDesktopCaptureSource(true);
  async function waitForImage(){
    for(let i=0;i<80;i++){
      const img=document.querySelector('#desktopSourcePicker img');
      if(img?.naturalWidth>0)return;
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    throw Error('screen preview not rendered');
  }
  await waitForImage();
  document.querySelector('[data-refresh]').click();
  await waitForImage();
  document.querySelector('#desktopSourcePicker [data-grid] button').click();
  check(await result && window.picked===window.expected && window.loads===2,'source id and reload');
  choose(displaySurfaceMode,'region');
  const picking=chooseDesktopCaptureSource(true);
  await waitForImage();
  document.querySelector('#desktopSourcePicker [data-grid] button').click();
  for(let i=0;i<80&&!document.querySelector('[data-stage]');i++)await new Promise(r=>setTimeout(r,40));
  const stage=document.querySelector('[data-stage]');
  check(stage && stage.querySelector('canvas').width>0,'region preview');
  const rect=stage.querySelector('canvas').getBoundingClientRect();
  stage.setPointerCapture=()=>{};stage.hasPointerCapture=()=>true;
  for(const [kind,pos] of [['pointerdown',0.2],['pointermove',0.7]]){
    stage.dispatchEvent(new PointerEvent(kind,{clientX:rect.left+rect.width*pos,clientY:rect.top+rect.height*pos,pointerId:1}));
  }
  check(!document.querySelector('[data-ok]').disabled,'region drag');
  document.querySelector('[data-ok]').click();
  check(await picking && nativeCrop.width>=32 && nativeCrop.x>0,'region selected');
  return 'Offline portrait segmentation, face RGB, suit and background alpha passed. Advanced control matrix and native monitor preview passed';
}
app.whenReady().then(async()=>{
  const sources=await listRustSources(path.resolve('vendor/native/screenrecorder-native.exe'),'screen');
  const {preview:p,id}=sources[0];
  const thumbnail=nativeImage.createFromBitmap(Buffer.from(p.bgra,'hex'),{width:p.w,height:p.h}).toDataURL();
  const bridge=`<script>
    window.expected=${JSON.stringify(id)}; window.loads=0;
    window.desktopRecorderBridge={isDesktop:true,edition:'advanced',version:'test',initialPreferences:{},
      listNativeMics:async()=>['USB test'],onRustEvent(fn){window.nativeEvent=fn},
      testNativeMic:async name=>{
        if(name!=='USB test')throw Error('wrong device');
        window.nativeEvent({event:'micLevel',test:true,peak:0.5});
        window.testPeak=document.getElementById('nativeMicLevel').value;
      },onNativeProgress(){},onShortcut(){},getRecordingFolder:async()=>'',configureShortcuts:async()=>({}),
      setRecordingIndicator:async()=>{},savePreferences:async()=>{},listRustSources:async()=>{window.loads++;return [{id:window.expected,name:'Test monitor',width:${p.width},height:${p.height},thumbnail:${JSON.stringify(thumbnail)}}]},
      selectCaptureSource:async s=>{window.picked=s.id}};
  </script>`;
  const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:[^"]+"><\/script>/g,'').replace('<head>',()=>'<head>'+bridge);
  fs.writeFileSync(temp,html);
  const win=new BrowserWindow({show:false,width:1440,height:960,webPreferences:{backgroundThrottling:false}});
  win.webContents.on('console-message',(_e,d,message)=>console.log(message||d.message||d));
  await win.loadFile(temp);
  console.log(await win.webContents.executeJavaScript('('+run.toString()+')()'));
  app.exit(0);
}).catch(err=>{console.error(err);app.exit(1)});
app.on('will-quit',()=>fs.rmSync(temp,{force:true}));
