// Exercise the actual editor controls in Electron with an in-memory WAV.
// Only local markup is loaded. No capture device or network is needed.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
const html = fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function section(from,to) {
  const begin = html.indexOf(from), end = html.indexOf(to,begin);
  assert.ok(begin >= 0 && end > begin);
  return html.slice(begin,end);
}
async function measure() {
  const sampleRate = 48000, frames = sampleRate * 6;
  const buffer = new ArrayBuffer(44 + frames * 2), view = new DataView(buffer);
  const stringAt = (offset,str) => [...str].forEach((ch,i)=>view.setUint8(offset+i,ch.charCodeAt(0)));
  stringAt(0,'RIFF'); view.setUint32(4,buffer.byteLength-8,true); stringAt(8,'WAVEfmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true); view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true); view.setUint16(34,16,true);
  stringAt(36,'data'); view.setUint32(40,frames*2,true);
  for(let i=0;i<frames;i++) view.setInt16(44+i*2,1000*Math.sin(2*Math.PI*440*i/sampleRate),true);
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  const setGain = value => {
    editorMasterGain.value = String(value);
    editorMasterGain.dispatchEvent(new Event('input'));
  };
  playbackVideo.src = URL.createObjectURL(new Blob([buffer],{type:'audio/wav'}));
  playbackVideo.loop = true;
  setGain(165);
  await playbackVideo.play();
  syncEditorAudio();
  if (!previewAudio) throw new Error(editorStatus.textContent || 'No preview graph');
  const meter = previewAudio.context.createAnalyser();
  previewAudio.output.connect(meter);
  const sample = async () => {
    const data = new Float32Array(meter.fftSize);
    for(let n=0;n<15;n++) {
      await wait(160);
      meter.getFloatTimeDomainData(data);
      const rms = Math.sqrt(data.reduce((sum,x)=>sum+x*x,0)/data.length);
      if (rms > .001) return rms;
    }
    throw new Error('No Web Audio samples');
  };
  const first = await sample();
  listenOriginal.checked = true;
  listenOriginal.dispatchEvent(new Event('change'));
  const original = await sample();
  setGain(300);
  const louder = await sample();
  setGain(50);
  const quieter = await sample();
  setGain(100);
  for (const p of volumeEnvelopePoints) p.gain=400;
  renderVolumeEnvelope();
  const raisedLine = await sample();
  setGain(200);
  const both = await sample();
  playbackVideo.pause();
  return [first/original,louder/original,quieter/original,raisedLine/original,both/original];
}
setTimeout(()=>app.exit(1),45000).unref();
app.whenReady().then(async()=>{
  const win = new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}});
  const markup = section('<div id="waveformTrack"', '<div class="grid grid-cols-3 gap-3">');
  await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<video id="playbackVideo"></video>'+markup));
  const script = section('    const editorMasterGain = document.getElementById(', '    function scheduleVolumeEnvelope(');
  const ratios = await win.webContents.executeJavaScript(`
    (async () => {
      const isAdvanced=true, editorVideoDuration=6, formatTimelineTime=String, editorStatus={};
      let volumeEnvelopePoints=[], activeVolumeNode=null;
      const playbackVideo=document.getElementById('playbackVideo'),
        volumeEnvelopeLine=document.getElementById('volumeEnvelopeLine'),
        volumeEnvelopeNodes=document.getElementById('volumeEnvelopeNodes'),
        volumeGainValue=document.getElementById('volumeGainValue'),
        waveformTrack=document.getElementById('waveformTrack');
      ${script}
      return await (${measure.toString()})();
    })()
  `,true);
  console.log('Preview RMS ratios vs original',ratios);
  [1.65,3,.5,4,8].forEach((expected,i)=>assert.ok(Math.abs(ratios[i]-expected)<Math.max(.09,expected*.04)));
  app.exit(0);
}).catch(err=>{console.error(err);app.exit(1)});
