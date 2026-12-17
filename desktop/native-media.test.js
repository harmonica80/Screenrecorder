const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const {buildArgs,createNativeMedia} = require('./native-media');
const binary = process.env.FFMPEG_TEST_BINARY || (process.platform === 'win32' ? path.resolve('vendor/ffmpeg/ffmpeg.exe') : '/usr/bin/ffmpeg');
test('native export validates ranges and lossless format', () => {
  assert.throws(()=>buildArgs('a','b',{format:'exe'}));
  assert.throws(()=>buildArgs('a','b',{format:'mp4',start:4,end:2}));
  assert.throws(()=>buildArgs('a','b',{format:'mp4',copy:true}));
  assert.ok(buildArgs('a','b',{format:'mp4',start:1,end:3}).includes('libx264'));
});
test('native engine converts formats, preserves source and names, applies audio and cancels', {timeout:90000}, async t => {
  try { await fs.access(binary); } catch { t.skip('native FFmpeg unavailable'); return; }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'recorder-native-'));
  const input = path.join(dir,'測試 原始.webm');
  const fixture = spawnSync(binary,['-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc2=size=320x180:rate=30','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','4','-c:v','libvpx','-c:a','libopus',input],{windowsHide:true});
  assert.equal(fixture.status,0,fixture.stderr?.toString());
  const original = await fs.readFile(input), engine = createNativeMedia(binary);
  try {
    for (const [format,codec] of [['mp4','auto'],['mkv','auto'],['webm','auto'],['mp4','h265'],['mkv','h265']]) {
      const result = await engine.export(input,path.join(dir,'成品.'+format),{format,codec,start:1,end:3,volume:[{time:0,gain:0},{time:2,gain:0},{time:2.05,gain:100},{time:4,gain:100}]});
      assert.ok(result.bytesWritten > 1000);
      if (codec === 'h265') {
        const info = spawnSync(binary,['-hide_banner','-i',result.filePath],{windowsHide:true});
        assert.match(info.stderr.toString(),/Video: hevc/);
      }
      const audio = spawnSync(binary,['-v','error','-i',result.filePath,'-f','f32le','-ac','1','-ar','48000','-'],{windowsHide:true,maxBuffer:2000000});
      assert.equal(audio.status,0,audio.stderr?.toString());
      const rms = (start,end) => {
        let sum=0,n=0;for(let i=Math.round(start*48000);i<Math.min(audio.stdout.length/4,Math.round(end*48000));i++){sum+=audio.stdout.readFloatLE(i*4)**2;n++}return Math.sqrt(sum/n);
      };
      assert.ok(rms(.2,.7)<.002,format+' first half silent');
      assert.ok(rms(1.3,1.8)>.02,format+' second half audible');
      const seconds = audio.stdout.length/4/48000;
      assert.ok(seconds>1.8&&seconds<2.2,format+' duration '+seconds);
    }
    const second = await engine.export(input,path.join(dir,'成品.mp4'),{format:'mp4',end:1});
    assert.match(second.filePath,/\(2\)\.mp4$/);
    const copy = await engine.export(input,path.join(dir,'無損.mkv'),{format:'mkv',copy:true});
    assert.ok(copy.bytesWritten>1000);
    const canceled = engine.export(input,path.join(dir,'取消.mp4'),{format:'mp4'});
    engine.cancel();
    await assert.rejects(canceled,/取消/);
    assert.deepEqual(await fs.readFile(input),original);
    assert.equal((await fs.readdir(dir)).some(f=>f.includes('取消')||f.endsWith('.partial')),false);
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test('full conversion and trimmed exports bake in 165%, 50% and mute gains', {timeout:90000}, async t => {
  try { await fs.access(binary); } catch { t.skip('native FFmpeg unavailable'); return; }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'recorder-volume-'));
  const input = path.join(dir,'source.mp4');
  const fixture = spawnSync(binary,['-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc2=size=160x90:rate=15','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','4','-c:v','libx264','-c:a','aac',input],{windowsHide:true});
  assert.equal(fixture.status,0,fixture.stderr?.toString());
  const engine = createNativeMedia(binary);
  const readAudio = file => {
    const audio = spawnSync(binary,['-v','error','-i',file,'-f','f32le','-ac','1','-ar','48000','-'],{windowsHide:true,maxBuffer:2000000});
    assert.equal(audio.status,0,audio.stderr?.toString());
    return audio.stdout;
  };
  const level = (audio,start,end) => {
    let sum=0,n=0;
    for(let i=Math.round(start*48000);i<Math.min(audio.length/4,Math.round(end*48000));i++){sum+=audio.readFloatLE(i*4)**2;n++}
    return Math.sqrt(sum/n);
  };
  try {
    const original = readAudio(input);
    const originalLevel = level(original,.3,1);
    for (const [format, gain] of [['mp4',165],['mkv',50],['webm',0],['webm',300],['mkv',400]]) {
      // Full conversion omits end so it never truncates the source. The final
      // volume node intentionally precedes EOF to verify the gain is held.
      const envelope = [{time:0,gain},{time:3,gain}];
      for (const range of [{}, {start:1,end:3}]) {
        const result = await engine.export(input,path.join(dir,`gain-${gain}.${format}`),{format,...range,volume:envelope});
        if (gain === 0) assert.ok(result.volumeReport?.muted);
        else assert.ok(Math.abs(result.volumeReport?.changeDb - 20*Math.log10(gain/100)) < .15, 'measured gain before encoding');
        const audio = readAudio(result.filePath);
        const duration = audio.length/4/48000;
        const expectedDuration = range.end ? 2 : 4;
        assert.ok(Math.abs(duration-expectedDuration)<.15,`${format} duration: ${duration}`);
        const samples = level(audio,duration-.7,duration-.3);
        assert.ok(Math.abs(samples/originalLevel-gain/100)<.06,`${format} expected ${gain}%, actual ${samples/originalLevel*100}%`);
      }
    }
    // Varying gain: a cut at source second 1 starts at the interpolated
    // source gain (50%), and the full file holds the last node through EOF.
    const ramp = [{time:0,gain:0},{time:2,gain:100},{time:3,gain:150}];
    const full = await engine.export(input,path.join(dir,'ramp-full.mp4'),{format:'mp4',volume:ramp});
    const cut = await engine.export(input,path.join(dir,'ramp-cut.mp4'),{format:'mp4',start:1,end:3,volume:ramp});
    const fullAudio = readAudio(full.filePath), cutAudio = readAudio(cut.filePath);
    assert.ok(Math.abs(level(fullAudio,3.2,3.7)/originalLevel-1.5)<.08);
    assert.ok(Math.abs(level(cutAudio,.1,.3)/originalLevel-.6)<.08);
    assert.ok(Math.abs(level(cutAudio,1.7,1.9)/originalLevel-1.4)<.08);
    assert.throws(()=>buildArgs(input,'unused.mkv',{format:'mkv',copy:true,volume:ramp}),/不支援音量調整/);
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});
