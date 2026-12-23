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
  choose(advancedFormat,'webm');
  check(!visible(advancedCodec)&&!visible(advancedRecordingMode)&&visible(encodingPresetSelect),'WebM controls');
  choose(advancedFormat,'mp4');
  choose(advancedRecordingMode,'post');
  check(visible(advancedAutoConvert)&&visible(encodingPresetSelect),'post conversion');
  choose(recordingEngine,'rust');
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
  choose(backgroundEffectSelect,'none');
  choose(nativeRate,'custom');
  check(!visible(advancedQuality)&&visible(nativeMbps),'custom rate');
  editorPanel.classList.remove('hidden');
  check(visible(advancedQuality)&&editorPanel.contains(advancedQuality),'editor quality');
  editorPanel.classList.add('hidden');
  choose(advancedFormat,'mkv');
  check(!visible(encodingPresetSelect)&&visible(advancedCodec),'native mkv');
  choose(recordingEngine,'browser');
  choose(advancedRecordingMode,'direct');
  choose(advancedCodec,'auto');
  check(!visible(advancedQuality)&&!visible(advancedAutoConvert),'MKV remux');
  choose(advancedCodec,'h265');
  check(visible(advancedQuality),'MKV transcode');
  choose(advancedFormat,'mp4');
  check(visible(encodingPresetSelect)&&!visible(advancedAutoConvert),'direct MP4');
  choose(advancedFormat,'webm');
  choose(recordingEngine,'rust');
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
  return 'Advanced control matrix and native monitor preview passed';
}
app.whenReady().then(async()=>{
  const sources=await listRustSources(path.resolve('vendor/native/screenrecorder-native.exe'),'screen');
  const {preview:p,id}=sources[0];
  const thumbnail=nativeImage.createFromBitmap(Buffer.from(p.bgra,'hex'),{width:p.w,height:p.h}).toDataURL();
  const bridge=`<script>
    window.expected=${JSON.stringify(id)}; window.loads=0;
    window.desktopRecorderBridge={isDesktop:true,edition:'advanced',version:'test',initialPreferences:{},
      onRustEvent(){},onNativeProgress(){},onShortcut(){},getRecordingFolder:async()=>'',configureShortcuts:async()=>({}),
      setRecordingIndicator:async()=>{},savePreferences:async()=>{},listRustSources:async()=>{window.loads++;return [{id:window.expected,name:'Test monitor',thumbnail:${JSON.stringify(thumbnail)}}]},
      selectCaptureSource:async s=>{window.picked=s.id}};
  </script>`;
  const html=fs.readFileSync('index.html','utf8').replace(/<script src="https:[^"]+"><\/script>/g,'').replace('<head>',()=>'<head>'+bridge);
  fs.writeFileSync(temp,html);
  const win=new BrowserWindow({show:false,width:1440,height:960,webPreferences:{backgroundThrottling:false}});
  win.webContents.on('console-message',(_e,d)=>console.log(d.message));
  await win.loadFile(temp);
  console.log(await win.webContents.executeJavaScript('('+run.toString()+')()'));
  app.exit(0);
}).catch(err=>{console.error(err);app.exit(1)});
app.on('will-quit',()=>fs.rmSync(temp,{force:true}));
