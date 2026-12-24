const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const block = (from,to) => {
  const start = html.indexOf(from);
  const end = html.indexOf(to,start);
  assert.ok(start>=0 && end>start, 'editor code block found');
  return html.slice(start,end);
};

// Exercise the renderer's real export functions/click handlers with a minimal
// DOM and an IPC stub; native-media.test.js separately verifies encoded audio.
function setup() {
  const button = () => ({
    handlers:{}, disabled:false,
    addEventListener(event,fn) { this.handlers[event] = fn; },
    click() { return this.handlers.click(); }
  });
  const convert = button(), trim = button(), split = button(), volume = button();
  const results = {
    children:[],
    querySelectorAll:()=>[],
    replaceChildren(){this.children=[]},
    appendChild(child){this.children.push(child)}
  };
  const calls = [], opened = [];
  const context = vm.createContext({
    container:{value:'source'},masterPercent:()=>100, isAdvanced:true, nativeSourcePath:'source.mp4',editorVideoDuration:10,
    volumeEnvelopePoints:[{position:0,gain:165},{position:.5,gain:50},{position:1,gain:0}],
    outputEngineSelect:{value:'native'}, advancedFormat:{value:'mp4'},
    nativeExport:async options=>{calls.push(options);return {filePath:`output-${calls.length}.mp4`}},
    desktopRecorder:{showInFolder:p=>opened.push(p)},
    getEditRange:()=>({start:2,end:8}),
    beginEditorExport:()=>true, endEditorExport:()=>{},
    document:{getElementById:id=>id==='clipContainer'?context.container:id.startsWith('clip')?{value:({clipFormat:'mp4',clipCodec:'h264',clipQuality:'balanced'})[id]}:convert,createElement:button},
    splitDownloads:results, editorStatus:{textContent:''}, exportTrimBtn:trim, splitVideoBtn:split, exportVolumeBtn:volume,
    parseEditorTime:Number,splitTimeInput:{value:'5'}
  });
  vm.runInContext(block('    const clipField=', '    function updateClipEstimate()'),context);
  vm.runInContext(block('    function getNativeVolumeEnvelope()', '    async function renderEditedClip('),context);
  vm.runInContext(block('    function clearEditorDownloads()', '    let previewStopTimer;'),context);
  vm.runInContext(block("    document.getElementById('advancedConvertBtn').addEventListener('click'", '    function clearFinishedRecording()'),context);
  return {context,convert,trim,split,volume,results,calls,opened};
}

test('complete conversion and precise trim send identical absolute volume nodes', async () => {
  const {convert,trim,volume,calls} = setup();
  await convert.click();
  await trim.click();
  await volume.click();
  const expected = [{time:0,gain:165},{time:5,gain:50},{time:10,gain:0}];
  for(const call of calls) assert.deepEqual(JSON.parse(JSON.stringify(call.volume)),expected);
  assert.equal(calls.length,3);
  assert.equal(calls[0].start,undefined);
  assert.equal(calls[0].end,undefined);
  assert.equal(calls[1].start,2);
  assert.equal(calls[1].end,8);
  assert.equal(calls[2].audioOnly,true);
  assert.equal(calls[2].start,undefined);
  assert.equal(calls[2].end,undefined);
});

test('subsequent successful exports replace folder buttons; split retains both new results', async () => {
  const {convert,trim,split,results,opened,context} = setup();
  await convert.click();
  await convert.click();
  await trim.click();
  assert.equal(results.children.length,1);
  assert.equal(results.children[0].title,'output-3.mp4');
  results.children[0].click();
  assert.deepEqual(opened,['output-3.mp4']);
  await split.click();
  assert.deepEqual(results.children.map(x=>x.title),['output-4.mp4','output-5.mp4']);
  context.nativeExport = async ()=>{throw new Error('已取消影片處理。')};
  await trim.click();
  assert.equal(results.children.length,2,'failed export preserves last successful results');
  context.nativeExport = async ()=>({filePath:'latest.mp4'});
  await convert.click();
  assert.deepEqual(results.children.map(x=>x.title),['latest.mp4']);
});

test('lossless mode never silently discards modified volume nodes', async () => {
  const {context,trim,convert,calls} = setup();
  context.outputEngineSelect.value = 'original';
  context.container.value = 'mkv';
  await trim.click();
  assert.equal(calls.length,0);
  assert.match(context.editorStatus.textContent,/精準剪輯/);
  // Full format conversion is always encoded, not remuxed.
  await convert.click();
  assert.equal(calls[0].volume.length,3);
  context.volumeEnvelopePoints.forEach(p=>p.gain=100);
  await trim.click();
  assert.equal(calls[1].copy,true);
  assert.equal(calls[1].format,'mkv');
  assert.equal(calls[1].volume.length,0);
  assert.match(context.editorStatus.textContent,/未調整音量/);
});

test('overall gain multiplies the existing envelope for full, trim and split exports', async () => {
  const {context,convert,trim,split,calls} = setup();
  context.masterPercent = () => 200;
  await convert.click();
  await trim.click();
  await split.click();
  assert.equal(calls.length,4);
  for (const call of calls) assert.deepEqual(Array.from(call.volume,p=>p.gain),[330,100,0]);
  context.masterPercent = () => 0;
  await convert.click();
  assert.deepEqual(Array.from(calls.at(-1).volume,p=>p.gain),[0,0,0]);
});

test('preview matches the master × local curve, bypasses only for listening, and resets per source', () => {
  const handlers = {};
  const element = id => ({
    addEventListener(name,fn){ handlers[id+name]=fn; },
    classList:{add(){}}, setAttribute(){},replaceChildren(){},appendChild(){},
    getBoundingClientRect:()=>({width:1000,height:200,left:0,top:0}),
    setPointerCapture(){},hasPointerCapture(){return true},releasePointerCapture(){}
  });
  const controls = {}, values = [], ramps = [];
  let sources = 0;
  class AudioContext {
    currentTime = 1;
    createGain(){return {connect(){},gain:{
      setValueAtTime(value){values.push(value)},
      cancelScheduledValues(){ramps.length=0},
      linearRampToValueAtTime(gain,time){ramps.push([gain,time])}
    }}}
    createWaveShaper(){return {connect(){}}}
    createMediaElementSource(){sources++;return {connect(){}}}
  }
  const ctx = vm.createContext({
    document:{getElementById:id=>controls[id]??=element(id), createElementNS:()=>element('node')},
    isAdvanced:true, AudioContext, editorStatus:{}, editorVideoDuration:10,
    volumeEnvelopePoints:[], activeVolumeNode:null,
    volumeEnvelopeLine:element('line'),volumeEnvelopeNodes:element('nodes'),volumeGainValue:{},
    playbackVideo:{...element('player'),paused:true,currentTime:0,playbackRate:1},
    waveformTrack:element('wave'),formatTimelineTime:String
  });
  vm.runInContext(block("    const editorMasterGain = document.getElementById(", '    function scheduleVolumeEnvelope('),ctx);
  for (const clientX of [1,999]) {
    handlers.wavepointerdown({preventDefault(){},button:0,clientX,clientY:ctx.gainY(165)*2});
    handlers.wavepointerup({});
  }
  assert.deepEqual(Array.from(ctx.volumeEnvelopePoints,p=>p.gain),[165,165]);
  for (let g=0;g<=400;g+=5) assert.equal(ctx.gainFromY(ctx.gainY(g)),g);
  assert.equal(ctx.gainFromY(-5),400);
  ctx.playbackVideo.paused=false;
  handlers.playerplay();
  assert.ok(Math.abs(values.at(-1)-1.65)<1e-6);
  controls.editorMasterGain.value='200';
  handlers.editorMasterGaininput();
  assert.ok(Math.abs(values.at(-1)-3.3)<1e-6);
  controls.listenOriginal.checked=true;
  handlers.listenOriginalchange();
  assert.equal(values.at(-1),1);
  assert.deepEqual(ramps,[]);
  controls.listenOriginal.checked=false;
  ctx.volumeEnvelopePoints[1].gain=0;
  ctx.playbackVideo.currentTime=5;
  ctx.playbackVideo.playbackRate=2;
  handlers.playerseeked();
  assert.ok(Math.abs(values.at(-1)-1.65)<1e-6);
  assert.deepEqual(ramps,[[0,3.5]]);
  ctx.initializeVolumeEnvelope();
  assert.equal(values.at(-1),1);
  for (const clientX of [1,999]) {
    handlers.wavepointerdown({preventDefault(){},button:0,clientX,clientY:0});
    handlers.wavepointerup({});
  }
  assert.deepEqual(Array.from(ctx.volumeEnvelopePoints,p=>p.gain),[400,400]);
  assert.equal(values.at(-1),4);
  controls.editorMasterGain.value='200';
  handlers.editorMasterGaininput();
  assert.match(ctx.volumeGainValue.textContent,/整體 200% × 白線 400% ＝ 設定 800%/);
  assert.equal(values.at(-1),8);
  handlers.resetEnvelopeclick();
  assert.equal(values.at(-1),2);
  assert.equal(controls.editorMasterGain.value,'200');
  assert.equal(sources,1);
  assert.equal(ctx.editorStatus.textContent,undefined);
});

test('original format split submits a single job, retains both results and leaves input alone',async()=>{
  const {context,split,results}=setup();
  context.nativeSourcePath='source.webm';
  context.outputEngineSelect.value='original';
  context.volumeEnvelopePoints=[];
  const calls=[];
  context.nativeExport=async o=>{calls.push(o);return {filePath:'one.webm',second:{filePath:'two.webm'}}};
  await split.click();
  assert.equal(calls.length,1);
  assert.equal(calls[0].format,'webm');
  assert.equal(calls[0].splitAt,5);
  assert.equal(calls[0].copy,true);
  assert.deepEqual(results.children.map(x=>x.title),['one.webm','two.webm']);
});

test('container applies to fast trim, split and gain but cannot override precise mode',async()=>{
  const {context,trim,split,volume,calls}=setup();
  context.outputEngineSelect.value='original';
  await volume.click();
  context.container.value='mkv';
  await volume.click();
  context.outputEngineSelect.value='native';
  await volume.click();
  assert.deepEqual(calls.map(c=>c.format),['mp4','mkv','mp4']);
  context.volumeEnvelopePoints=[];
  await trim.click();
  assert.equal(calls[3].format,'mp4');
  assert.ok(!calls[3].copy);
  context.outputEngineSelect.value='original';
  context.nativeExport=async o=>{calls.push(o);return {filePath:'one.mkv',second:{filePath:'two.mkv'}}};
  await split.click();
  assert.equal(calls[4].format,'mkv');
  context.container.value='source';
  context.nativeSourcePath='video.mov';
  await trim.click();
  assert.equal(calls[5].format,'mp4');
});
