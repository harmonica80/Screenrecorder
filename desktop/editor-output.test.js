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
    isAdvanced:true, nativeSourcePath:'source.mp4',editorVideoDuration:10,
    volumeEnvelopePoints:[{position:0,gain:165},{position:.5,gain:50},{position:1,gain:0}],
    outputEngineSelect:{value:'native'}, advancedFormat:{value:'mp4'},
    nativeExport:async options=>{calls.push(options);return {filePath:`output-${calls.length}.mp4`}},
    desktopRecorder:{showInFolder:p=>opened.push(p)},
    getEditRange:()=>({start:2,end:8}),
    beginEditorExport:()=>true, endEditorExport:()=>{},
    document:{getElementById:()=>convert,createElement:button},
    splitDownloads:results, editorStatus:{textContent:''}, exportTrimBtn:trim, splitVideoBtn:split, exportVolumeBtn:volume,
    parseEditorTime:Number,splitTimeInput:{value:'5'}
  });
  vm.runInContext(block('    function getNativeVolumeEnvelope()', '    async function renderEditedClip('),context);
  vm.runInContext(block('    function clearEditorDownloads()', "    previewEditBtn.addEventListener('click'"),context);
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
  context.outputEngineSelect.value = 'native-copy';
  await trim.click();
  assert.equal(calls.length,0);
  assert.match(context.editorStatus.textContent,/原生精準輸出/);
  // Full format conversion is always encoded, not remuxed.
  await convert.click();
  assert.equal(calls[0].volume.length,3);
  context.volumeEnvelopePoints.forEach(p=>p.gain=100);
  await trim.click();
  assert.equal(calls[1].copy,true);
  assert.equal(calls[1].volume.length,0);
  assert.match(context.editorStatus.textContent,/未調整音量/);
});
