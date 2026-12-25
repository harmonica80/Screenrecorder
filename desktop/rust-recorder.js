const { spawn, execFile } = require('node:child_process');
const { createInterface } = require('node:readline');
const fs = require('node:fs/promises');
const { promisify } = require('node:util');
const exec = promisify(execFile);

function validateLayer(layer) {
  if (!layer || !Number.isInteger(layer.w) || !Number.isInteger(layer.h) ||
      layer.w < 1 || layer.w > 4096 || layer.h < 1 || layer.h > 2048 ||
      layer.w * layer.h > 2097152 || typeof layer.hex !== 'string' ||
      layer.hex.length !== layer.w * layer.h * 8 || /[^0-9a-f]/i.test(layer.hex)) throw new Error('圖層格式或大小無效。');
  return { w:layer.w, h:layer.h, hex:layer.hex };
}
function fraction(value, max = 1, min = 0) {
  if (!Number.isFinite(value) || value < min || value > max) throw new Error('圖層位置或比例無效。');
  return value;
}
function validateScene({fps = 30, mbps = null, camera, watermark}) {
  if (![15,24,30,60].includes(fps) || (mbps !== null && (!Number.isInteger(mbps) || mbps < 1 || mbps > 50)))
    throw new Error('請選擇支援的幀率及 1～50 Mbps 位元率。');
  const scene = {fps, mbps};
  if (camera) {
    if (camera.processed === true) scene.processedCamera = true;
    if (typeof camera.device !== 'string' || !camera.device.trim() || camera.device.length > 512 || /[:\r\n\0]/.test(camera.device)) throw new Error('請選擇有效的 Windows 攝影機。');
    scene.camera = { ...(scene.processedCamera ? {processed:true} : {}), device:camera.device, x:fraction(camera.x), y:fraction(camera.y),
      width:fraction(camera.width,1,0.001), aspect:fraction(camera.aspect,5,0.2),
      shape:['rounded','circle','square'].includes(camera.shape) ? camera.shape : 'square',
      decoration:camera.decoration ? validateLayer(camera.decoration) : null };
  }
  if (watermark) scene.watermark = {
    texture:validateLayer(watermark.texture), position:String(watermark.position).slice(0,30),
    width:fraction(watermark.width,1,0.001), mx:fraction(watermark.mx,0.3), my:fraction(watermark.my,0.3), clock:!!watermark.clock
  };
  return scene;
}

// Chromium appends a USB VID:PID to some labels. Never pick another camera
// silently if DirectShow cannot match the preview unambiguously.
function matchCamera(label, listing) {
  const norm = name => name.replace(/\s*\([a-f\d]{4}:[a-f\d]{4}\)$/i,'').trim().toLowerCase();
  const devices = [...listing.matchAll(/"([^"\r\n]+)"\s+\(video\)/g)].map(m=>m[1]);
  const matches = devices.filter(device=>norm(device)===norm(label));
  if (matches.length!==1) throw new Error('找不到唯一對應的 Windows 攝影機，請重新選擇裝置或選擇不同攝影機。');
  return matches[0];
}
async function resolveCamera(ffmpeg, label) {
  const args = ['-hide_banner','-list_devices','true','-f','dshow','-i','dummy'];
  const result = await exec(ffmpeg,args,{windowsHide:true,timeout:8000}).catch(err=>err);
  return matchCamera(label,result.stderr || '');
}

function nativeGeometry({maxEdge=4096,crop,source}){
  if(![4096,2560,1920,1280].includes(maxEdge))throw Error('不支援的解析度。');
  if(!crop)return {maxEdge};
  const {x,y,width,height,sourceWidth,sourceHeight}=crop;
  if(!source.startsWith('monitor:') || ![x,y,width,height,sourceWidth,sourceHeight].every(Number.isSafeInteger) ||
    x<0 || y<0 || width<32 || height<32 || width%2 || height%2 ||
    x+width>sourceWidth || y+height>sourceHeight || sourceWidth*sourceHeight>40000000)throw Error('請重新框選螢幕範圍。');
  return {maxEdge,crop:{x,y,width,height,sourceWidth,sourceHeight}};
}
function validateRustOptions(options) {
  if (!['mp4', 'mkv'].includes(options.format)) throw new Error('Rust 原生模式目前支援 MP4／MKV。');
  if (!['auto', 'h264', 'h265'].includes(options.codec || 'auto')) throw new Error('原生影片編碼無效。');
  if (!/^(monitor|window):[1-9]\d*$/.test(options.source || '')) throw new Error('請重新選擇原生錄影來源。');
  return {
    ...validateScene(options),...nativeGeometry(options),
    source: options.source, format: options.format, codec: options.codec || 'auto',
    quality: ['high', 'small'].includes(options.quality) ? options.quality : 'balanced',
    systemAudio: !!options.systemAudio, microphone: !!options.microphone,
    microphoneName: String(options.microphoneName || '').slice(0, 512), software: !!options.software
  };
}
async function listRustSources(binary, kind) {
  const { stdout } = await exec(binary, ['--sources', kind === 'screen' ? 'screen' : 'window'], { windowsHide:true, timeout:15000, maxBuffer:64*1024*1024 });
  return JSON.parse(stdout.trim()).sources;
}
function createRustRecording(binary, ffmpeg, filePath, options, onEvent = () => {}, spawnProcess = spawn) {
  const config = { ...validateRustOptions(options), output:filePath, ffmpeg };
  const child = spawnProcess(binary, [], { windowsHide:true, stdio:['pipe','pipe','pipe'] });
  let error = null, stderr = '', finished = null, ended = false, stopping = false, lastEvent = Date.now();
  let readyResolve, readyReject, pauseWaiter;
  const ready = new Promise((resolve, reject) => { readyResolve = resolve; readyReject = reject; });
  // Attach immediately, including when a user closes the window during startup.
  ready.catch(() => {});
  const recovery = () => `\n影片與復原暫存檔位置：${filePath}`;
  const terminate = () => {
    if (process.platform === 'win32' && child.pid) execFile('taskkill', ['/pid',String(child.pid),'/t','/f'], {windowsHide:true}, () => {});
    else child.kill();
  };
  let disk,seconds=0,diskTimer;
  function requestStop(){
    clearInterval(diskTimer);
    disk?.close();
    if(!ended&&!stopping){
      stopping=true;lastEvent=Date.now();
      child.stdin.end('{"command":"stop"}\n');
    }
  }
  const done = new Promise(resolve => {
    child.once('error', err => { error = err; readyReject(err); });
    child.once('close', code => {
      ended = true;
      clearInterval(watchdog);
      clearInterval(diskTimer);disk?.close();
      if (!finished || code !== 0) error ||= new Error(`原生錄影未正常完成（${code}）：${stderr.slice(-1500)}${recovery()}`);
      if (error) readyReject(error);
      if (pauseWaiter) { clearTimeout(pauseWaiter.timer); pauseWaiter.reject(error || new Error('錄影已停止')); pauseWaiter = null; }
      onEvent({event:'exit', error:error?.message, finished});
      resolve();
    });
  });
  child.stderr.on('data', data => { stderr = (stderr + data).slice(-4000); });
  child.stdin.on('error', err => { error ||= err; readyReject(err); });
  let frameBytes = 0, sending = false;
  const reader = createInterface({ input:child.stdout });
  reader.on('line', line => {
    let event;
    try { event = JSON.parse(line); } catch { return; }
    if(event.event!=='micLevel')lastEvent=Date.now();
    if(event.event==='progress')seconds=event.seconds;
    if(event.event==='ready' && child.pid && !disk && !stopping){
      disk=require('./windows-storage').monitor(config,filePath,child.pid,onEvent,requestStop);
      diskTimer=setInterval(()=>disk.check(seconds),3000);
    }
    if (event.event === 'cameraSize' && config.processedCamera) {
      const size = event.width * event.height * 4;
      if (Number.isSafeInteger(size) && size > 0 && size <= 8388608) frameBytes = size;
    }
    if (event.event === 'ready') readyResolve(event);
    if (event.event === 'error') { error = new Error(event.message + recovery()); readyReject(error); }
    if (event.event === 'finished') finished = event;
    if (event.event === 'finalizing') {stopping=true;clearInterval(diskTimer);disk?.close()}
    if (pauseWaiter && event.event === pauseWaiter.expected) {
      clearTimeout(pauseWaiter.timer); pauseWaiter.resolve(); pauseWaiter = null;
    }
    onEvent(event);
  });
  // Also covers a driver/pipe stall. Paused sessions send no progress, so pause
  // state has its own exemption. A hung final mux gets a generous 10-minute limit.
  let paused = false;
  const watchdog = setInterval(() => {
    if (ended || (paused && !stopping)) return;
    if (Date.now() - lastEvent > (stopping ? 600000 : 60000)) {
      error = new Error('原生錄影引擎逾時，已停止；請檢查顯示卡／音訊裝置。' + recovery());
      readyReject(error); terminate();
    }
  }, 1000);
  child.stdin.write(JSON.stringify(config) + '\n');
  return {
    ready,
    async cameraFrame(bytes) {
      if (ended || stopping || sending || !frameBytes || !(bytes instanceof Uint8Array) ||
          bytes.byteLength !== frameBytes || !child.stdin.writable) return false;
      sending = true;
      try {
        // One write keeps control commands outside the binary payload.
        const packet = Buffer.allocUnsafe(frameBytes + 6);
        packet.write('frame\n');
        packet.set(bytes, 6);
        return await new Promise(resolve => child.stdin.write(packet, err => resolve(!err)));
      } finally { sending = false; }
    },
    async pause(value) {
      if (ended || stopping || pauseWaiter) throw new Error('錄影狀態正在變更，請稍候。');
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pauseWaiter = null; reject(new Error('原生暫停／繼續未回應')); }, 5000);
        pauseWaiter = {resolve, reject, timer, expected:value ? 'paused' : 'resumed'};
        child.stdin.write(JSON.stringify({command:value ? 'pause' : 'resume'}) + '\n');
      });
      paused = value; lastEvent = Date.now();
    },
    async finalize() {
      requestStop();
      await done;
      if (error) throw error;
      const stat = await fs.stat(filePath);
      if (!stat.size) throw new Error('原生錄影沒有產生影片。');
      return stat.size;
    },
    async cancel() {
      if (!ended) terminate();
      await done;
    },
    get result() { return finished; }
  };
}
module.exports = { matchCamera, resolveCamera, validateRustOptions, listRustSources, createRustRecording };
