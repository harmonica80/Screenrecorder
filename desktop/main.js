const { app, BrowserWindow, desktopCapturer, dialog, ipcMain, session, shell, nativeImage, globalShortcut } = require('electron');
const { createShortcuts } = require('./shortcuts');
const advancedEdition = require('../package.json').edition === 'advanced';
const { createNativeMedia } = require('./native-media');
const { createLiveRecording } = require('./live-recording');
const { resolveCamera, validateRustOptions, listRustSources, createRustRecording } = require('./rust-recorder');
function pathForRustBinary() {
  const p = require('node:path');
  return p.join(app.isPackaged ? process.resourcesPath : p.join(__dirname, '..', 'vendor'), 'native', process.platform==='darwin'?'screenrecorder-native':'screenrecorder-native.exe');
}
const nativeMedia = advancedEdition ? createNativeMedia(pathForNativeBinary()) : null;
function pathForNativeBinary() {
  const p = require('node:path');
  return p.join(app.isPackaged ? process.resourcesPath : p.join(__dirname, '..', 'vendor'), 'ffmpeg', process.platform === 'darwin' ? 'ffmpeg' : 'ffmpeg.exe');
}
const { createRecordingIndicator } = require('./recording-indicator');
const { checkForUpdates, releasesUrl } = require('./updates');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createUniqueRecording, readSettings, writeSettings, serveRecording } = require('./recording-files');
const playableRecordings = new Map();
function playbackToken(filePath){
  for(const [key,value] of playableRecordings)if(value===filePath)playableRecordings.delete(key);
  while(playableRecordings.size>=128)playableRecordings.delete(playableRecordings.keys().next().value);
  const key=randomUUID();
  playableRecordings.set(key,filePath);
  return key;
}
let saveSettings = {};
const locale = advancedEdition ? require('../assets/desktop-language.js') : null;
function systemLanguage() {
  return app.getPreferredSystemLanguages()[0] || app.getSystemLocale() || 'en';
}
function ui(text) {
  if (!advancedEdition) return text;
  const saved = saveSettings.language;
  return locale.translate(text, Object.hasOwn(locale.languages, saved) ? saved : locale.detect(systemLanguage()));
}
const settingsPath = () => path.join(app.getPath('userData'), 'recording-settings.json');
let settingsQueue = Promise.resolve();
function updateSettings(patch) {
  const operation = settingsQueue.then(async () => {
    const next = { ...saveSettings, ...patch };
    await writeSettings(settingsPath(), next);
    saveSettings = next;
  });
  settingsQueue = operation.catch(() => {});
  return operation;
}

let mainWindow;
const shortcuts = createShortcuts(globalShortcut, key => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!activeRecording) { mainWindow.restore(); mainWindow.show(); mainWindow.focus(); }
  mainWindow.webContents.send('recording:shortcut', key);
});
const recordingIndicator = createRecordingIndicator({ getWindow: () => mainWindow, nativeImage });
let activeRecording = null;
let selectedCapture = null;
const macAdvanced=advancedEdition && process.platform==='darwin';
const macPicker=macAdvanced && require('./mac-sources').macSources({
  getSources:opts=>desktopCapturer.getSources(opts),
  permission:()=>require('electron').systemPreferences.getMediaAccessStatus('screen'),
  nativeList:type=>listRustSources(pathForRustBinary(),type)
});
function listMacSources(kind,rust){
  selectedCapture=null;
  installDisplayHandler(false);
  return macPicker.list(kind,rust);
}
let localServer = null;
let localAppOrigin = '';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm'
};

function startLocalAppServer() {
  const appRoot = path.resolve(__dirname, '..');
  localServer = http.createServer(async (request, response) => {
    try {
      if (!['GET', 'HEAD'].includes(request.method)) {
        response.writeHead(405).end('Method Not Allowed');
        return;
      }
      if(request.headers.host!==new URL(localAppOrigin).host || (request.headers.origin && request.headers.origin!==localAppOrigin)){
        response.writeHead(403).end();return;
      }
      const url = new URL(request.url, localAppOrigin);
      if (url.pathname.startsWith('/recordings/')) {
        const recordingPath = playableRecordings.get(url.pathname.slice('/recordings/'.length));
        if (!recordingPath) { response.writeHead(404).end(); return; }
        await serveRecording(request, response, recordingPath);
        return;
      }
      const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      if(pathname!=='/index.html'&&!pathname.startsWith('/assets/')){response.writeHead(404).end();return}
      const filePath = path.resolve(appRoot, `.${pathname}`);
      if (filePath !== appRoot && !filePath.startsWith(`${appRoot}${path.sep}`)) {
        response.writeHead(403).end('Forbidden');
        return;
      }
      if(pathname!=='/index.html' && !filePath.startsWith(path.join(appRoot,'assets')+path.sep)){response.writeHead(403).end();return}
      if(!app.isPackaged && !(await fs.realpath(filePath)).startsWith((await fs.realpath(appRoot))+path.sep)){response.writeHead(403).end();return}
      const data = await fs.readFile(filePath);
      response.writeHead(200, {
        'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'credentialless'
      });
      response.end(request.method === 'HEAD' ? undefined : data);
    } catch (error) {
      response.writeHead(error?.code === 'ENOENT' ? 404 : 500).end('Not Found');
    }
  });

  return new Promise((resolve, reject) => {
    localServer.once('error', reject);
    localServer.listen(0, '127.0.0.1', () => {
      const address = localServer.address();
      localAppOrigin = `http://127.0.0.1:${address.port}`;
      resolve(localAppOrigin);
    });
  });
}

function safeSuggestedName(value, format = 'webm') {
  const name = path.basename(String(value || 'screen-recording.webm'))
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');
  return name.toLowerCase().endsWith(`.${format}`) ? name : `${name}.${format}`;
}

const safety=require('./recording-safety');
const journal=()=>path.join(app.getPath('userData'),'pending-recordings');
const reserve=safety.exclusive();
function finishRecording(take,remove=false){
  if(take.finishing)return take.finishing;
  take.finishing=(async()=>{
    try {
      if(take.dir){
        if(!take.live||remove){
          if(take.live)await take.live.cancel();
          return;
        }
        const bytesWritten=await take.live.finalize();
        const filePath=await safety.publish(take);
        return {filePath,bytesWritten};
      }
      if(take.live){
        if(remove)await take.live.cancel();
        else return {filePath:take.filePath,bytesWritten:await take.live.finalize()};
      }else if(take.handle){await take.handle.sync();await take.handle.close()}
      if(remove)await fs.unlink(take.filePath);
      return {filePath:take.filePath,bytesWritten:take.bytesWritten};
    }finally{
      if(take.dir)await safety.discardEmpty(take);
      if(activeRecording===take)activeRecording=null;
    }
  })();
  return take.finishing;
}
async function closeActiveRecording({remove=false}={}){
  if(activeRecording)await finishRecording(activeRecording,remove).catch(error=>console.error(error.message));
}

function trusted(event){
  const web=mainWindow?.webContents;
  return web && event.sender===web && event.senderFrame===web.mainFrame;
}
function registerRequest(channel,handler){
  ipcMain.handle(channel,(event,...args)=>{
    if(!trusted(event))throw Error('Invalid recorder window');
    const action=()=>handler(event,...args);
    return ['recording:prepare','media:export','capture:test-mic','mac:mic-test'].includes(channel)?reserve(action):action();
  });
}
function registerMessage(channel,handler){
  ipcMain.on(channel,(event,...args)=>{
    if(trusted(event))handler(event,...args);
    else event.returnValue=null;
  });
}


function registerRecordingHandlers() {
  if (advancedEdition) {
    registerMessage('language:get', event => {
      event.returnValue = {system:systemLanguage(), preference:saveSettings.language || 'auto'};
    });
    registerRequest('language:set', async (event, language) => {
      if (event.sender !== mainWindow?.webContents || typeof language !== 'string' ||
          (language !== 'auto' && !Object.hasOwn(locale.languages,language))) throw Error('Invalid language');
      await updateSettings({language});
    });
  }
  registerMessage('app:edition', event => { event.returnValue = advancedEdition ? 'advanced' : 'lite'; });
  registerRequest('media:import', async (_event, filePath) => {
    if (!advancedEdition || typeof filePath !== 'string' || !path.isAbsolute(filePath) || !/\.(webm|mp4|mkv|mov|m4v)$/i.test(filePath)) throw new Error('請選擇本機影片檔案。');
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) throw new Error('影片檔案無效。');
    const token=playbackToken(filePath);
    return { filePath, fileUrl: `${localAppOrigin}/recordings/${token}` };
  });
  registerRequest('media:cancel', () => { nativeMedia?.cancel(); });
  registerRequest('media:export', async (_event, options) => {
    if (!nativeMedia) throw new Error('此功能需要進階版。');
    if (activeRecording || nativeMedia.busy) throw new Error('請等候目前錄影或影片處理完成。');
    if (![...playableRecordings.values()].includes(options?.filePath)) throw new Error('請先載入影片。');
    const format = options.format;
    if (!['mp4','mkv','webm'].includes(format)) throw new Error('影片格式無效。');
    let target = path.join(saveSettings.recordingDirectory || path.dirname(options.filePath), path.parse(options.filePath).name + '_' + String(options.label || '轉檔').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0,40) + '.' + format);
    if (!saveSettings.recordingDirectory) {
      const result = await dialog.showSaveDialog(mainWindow,{title:ui('儲存處理後的影片'),defaultPath:target,filters:[{name:format.toUpperCase()+ ' ' + ui('影片'),extensions:[format]}]});
      if (result.canceled || !result.filePath) throw new Error('已取消影片處理。');
      target = result.filePath;
    }
    const result = await nativeMedia.export(options.filePath,target,{
      format, start: options.start || 0, end: options.end == null ? undefined : options.end,
      quality: options.quality, codec: options.codec, copy: !!options.copy,
      audioOnly:!!options.audioOnly,mbps:options.mbps,splitAt:options.splitAt,
      volume: Array.isArray(options.volume) ? options.volume.slice(0,500) : []
    }, progress => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('media:progress',progress); });
    const token=playbackToken(result.filePath);
    return {...result,fileUrl:`${localAppOrigin}/recordings/${token}`};
  });
  registerRequest('recording:configure-shortcuts', (_event, bindings) => shortcuts.configure(bindings));
  registerMessage('app:version', event => { event.returnValue = app.getVersion(); });
  registerRequest('app:check-updates', () => checkForUpdates(app.getVersion(),macAdvanced ? 'mac-'+process.arch : advancedEdition ? 'advanced' : 'lite'));
  registerRequest('app:open-releases', () => shell.openExternal(releasesUrl));
  registerMessage('settings:initial-preferences', event => { event.returnValue = saveSettings.preferences || {}; });
  registerRequest('settings:save-preferences', async (_event, preferences) => {
    if (!preferences || typeof preferences !== 'object' || JSON.stringify(preferences).length > 50000) throw new Error('設定資料無效');
    await updateSettings({ preferences });
  });
  registerRequest('recording:indicator', (_event, state) => {
    if (!['recording', 'paused', 'idle'].includes(state)) return false;
    if (advancedEdition && process.platform === 'darwin') app.dock.setBadge(state === 'idle' ? '' : state === 'paused' ? '暫停' : '錄影');
    else recordingIndicator.setState(state);
    return true;
  });
  registerRequest('settings:get-folder', () => saveSettings.recordingDirectory || '');
  registerRequest('settings:choose-folder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title:ui('選擇預設錄影影片儲存位置'),
      defaultPath: saveSettings.recordingDirectory || app.getPath('videos'),
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled) return saveSettings.recordingDirectory || '';
    const folder = result.filePaths[0];
    await fs.access(folder, require('node:fs').constants.W_OK);
    await updateSettings({ recordingDirectory: folder });
    return folder;
  });
  registerRequest('settings:clear-folder', async () => {
    await updateSettings({ recordingDirectory: '' });
    return '';
  });
  registerRequest('capture:rust-sources', async (_event, kind) => {
    if(macAdvanced)return listMacSources(kind,true);
    if (!advancedEdition || process.platform !== 'win32') throw new Error('原生核心需要 Windows 進階版。');
    const sources = await listRustSources(pathForRustBinary(), kind);
    if (kind === 'screen') {
      for (const source of sources) {
        const p = source.preview;
        delete source.preview;
        source.name = (p?.primary ? '主螢幕 · ' : '螢幕 · ') + source.name.replace(/^.*?(DISPLAY\d+)/i, '$1');
        if (p?.bgra && p.w>0 && p.h>0 && p.w<=480 && p.h<=300 && p.bgra.length===p.w*p.h*8) {
          const image = nativeImage.createFromBitmap(Buffer.from(p.bgra,'hex'),{width:p.w,height:p.h});
          if (!image.isEmpty()) source.thumbnail=image.toDataURL();
        }
      }
    } else {
      const thumbnails = await desktopCapturer.getSources({types:['window'],thumbnailSize:{width:480,height:300}});
      for (const source of sources) {
        const match = thumbnails.find(item => item.id.split(':')[1] === source.id.split(':')[1]);
        if (match && !match.thumbnail.isEmpty()) source.thumbnail = match.thumbnail.toDataURL();
      }
    }
    return sources;
  });
  registerRequest('recording:rust-start', async () => {
    if (!activeRecording?.rustOptions || activeRecording.live) throw new Error('原生錄影尚未準備完成。');
    const recording = activeRecording;
    recording.live = createRustRecording(pathForRustBinary(), pathForNativeBinary(), recording.filePath, recording.rustOptions, event => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('recording:rust-event',event);
    });
    try { return await recording.live.ready; }
    catch (error) { await closeActiveRecording(); throw error; }
  });
  registerRequest('recording:camera-frame', (event, bytes) => {
    if (event.sender !== mainWindow?.webContents || !activeRecording?.rustOptions?.processedCamera) return false;
    return activeRecording.live?.cameraFrame(bytes) ?? false;
  });
  registerRequest('recording:rust-pause', async (_event, value) => {
    if (!activeRecording?.rustOptions || !activeRecording.live) throw new Error('原生錄影尚未開始。');
    await activeRecording.live.pause(!!value);
  });
  registerRequest('capture:list-sources', async (_event, kind) => {
    if(macAdvanced)return listMacSources(kind,false);
    const types = kind === 'screen' ? ['screen'] : ['window'];
    const sources = await desktopCapturer.getSources({
      types,
      thumbnailSize: { width: 480, height: 300 },
      fetchWindowIcons: true
    });
    return sources.map(source => ({
      id: source.id,
      name: source.name,
      thumbnail: source.thumbnail.isEmpty() ? '' : source.thumbnail.toDataURL(),
      appIcon: source.appIcon?.toDataURL() || ''
    }));
  });

  if(macAdvanced){
    registerRequest('capture:settings',()=>shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'));
    registerRequest('capture:system-picker',()=>{
      if(parseInt(process.getSystemVersion(),10)<15)return false;
      macPicker.clear();
      selectedCapture=null;
      installDisplayHandler(true);
      return true;
    });
    registerRequest('capture:clear-picker',()=>{
      macPicker.clear();
      selectedCapture=null;
      installDisplayHandler(false);
    });
  }
  registerRequest('capture:select-source', async (_event, selection) => {
    const source=macAdvanced && !selection?.native ? macPicker.take(selection?.id) : null;
    selectedCapture = {
      id: String(selection?.id || ''),
      source, includeAudio: Boolean(selection?.includeAudio)
    };
    return Boolean(selectedCapture.id);
  });

  let testingMic=false;
  if(macAdvanced){
    const {query}=require('./mac-preflight');
    registerRequest('mac:microphones',async()=> (await query(pathForRustBinary(),'--mics')).devices);
    registerRequest('mac:mic-test',async({sender},id)=>{
      if(testingMic || activeRecording)throw Error('請先結束測試或錄影。');
      testingMic=true;
      try{
        if(!await require('electron').systemPreferences.askForMediaAccess('microphone'))throw Error('請在系統設定允許麥克風後重開程式。');
        await query(pathForRustBinary(),'--mic-test',{microphoneName:String(id||'').slice(0,512)},event=>{
          if(!sender.isDestroyed())sender.send('recording:rust-event',event);
        });
      }finally{testingMic=false}
    });
  }
  registerRequest('recording:prepare', async (_event, request) => {
    if(testingMic)throw Error('請等候麥克風測試完成。');
    if(macAdvanced && request?.engine!=='rust')throw Error('Mac 進階版只支援 Rust 原生錄影。');
    if (nativeMedia?.busy) throw new Error('影片處理中，請完成後再錄影。');
    if (activeRecording) throw new Error('上一段影片仍在儲存，請稍候。');
    const options = typeof request === 'string' ? { suggestedName:request } : request || {};
    const format = advancedEdition ? (options.format || 'webm') : 'webm';
    if (!['mp4','mkv','webm'].includes(format)) throw new Error('錄影格式無效。');
    if (format !== 'webm') await fs.access(pathForNativeBinary());
    let rustOptions = null;
    if (options.engine === 'rust') {
      if (!advancedEdition || !['darwin','win32'].includes(process.platform)) throw new Error('需要桌面進階版。');
      if(process.platform==='darwin'){
        if(options.camera && options.camera.processed!==true)throw Error('請先開啟攝影機預覽。');
        if(options.software)throw Error('請選擇自動或硬體編碼。');
        if(options.microphone && !await require('electron').systemPreferences.askForMediaAccess('microphone'))throw Error('請在系統設定中允許麥克風，或取消錄製麥克風。');
      }
      await fs.access(pathForRustBinary());
      if (options.camera?.processed === true) options.camera.device = 'processed';
      else if (options.camera) options.camera.device = await resolveCamera(pathForNativeBinary(), options.camera.device);
      rustOptions = validateRustOptions({...options,source:selectedCapture?.id});
      selectedCapture = null;
    }
    const name = safeSuggestedName(options.suggestedName, format);
    let created;
    let storage;
    const inspectFolder=folder=>require('./mac-preflight').recordingPlan(pathForRustBinary(),rustOptions,folder);
    if (saveSettings.recordingDirectory) {
      if(macAdvanced)storage=await inspectFolder(saveSettings.recordingDirectory);
      try { created = rustOptions ? await safety.stage(saveSettings.recordingDirectory,name,format,journal()) : await createUniqueRecording(saveSettings.recordingDirectory, name, format); }
      catch (error) { throw new Error('預設儲存資料夾無法寫入，請重新選擇資料夾：' + error.message); }
    } else {
      const result = await dialog.showSaveDialog(mainWindow, {
        title:ui('選擇錄影檔儲存位置'), defaultPath:path.join(app.getPath('videos'),name),
        filters:[{name:`${format.toUpperCase()} 影片`,extensions:[format]}],
        properties:['createDirectory']
      });
      if (result.canceled || !result.filePath) return {canceled:true};
      const filePath = result.filePath.toLowerCase().endsWith(`.${format}`) ? result.filePath : `${result.filePath}.${format}`;
      if(macAdvanced)storage=await inspectFolder(path.dirname(filePath));
      created = rustOptions ? await safety.stage(path.dirname(filePath),path.basename(filePath),format,journal()) : await createUniqueRecording(path.dirname(filePath),path.basename(filePath),format);
    }
    activeRecording = {...created,bytesWritten:0,format,rustOptions};
    if (rustOptions) {
      activeRecording.handle = null;
    } else if (format !== 'webm') {
      await created.handle.close();
      activeRecording.handle = null;
      activeRecording.live = createLiveRecording(pathForNativeBinary(),created.filePath,{format,quality:options.quality,codec:options.codec});
    }
    return {canceled:false,filePath:created.target || created.filePath,storage};
  });

  registerRequest('recording:append', async (_event, arrayBuffer) => {
    if (!activeRecording) throw new Error('錄影檔尚未建立。');
    if (activeRecording.rustOptions) throw new Error('原生模式不接受瀏覽器畫面資料。');
    if(!Number.isSafeInteger(arrayBuffer?.byteLength)||arrayBuffer.byteLength>32*1024*1024)throw Error('Invalid chunk');
    const buffer = Buffer.from(arrayBuffer);
    if (activeRecording.live) {
      activeRecording.bytesWritten = await activeRecording.live.append(buffer);
      return {bytesWritten:activeRecording.bytesWritten};
    }
    let offset = 0;
    while (offset < buffer.length) {
      const result = await activeRecording.handle.write(buffer, offset, buffer.length - offset, activeRecording.bytesWritten);
      if (!result.bytesWritten) throw new Error('硬碟寫入中斷');
      offset += result.bytesWritten;
      activeRecording.bytesWritten += result.bytesWritten;
    }
    return { bytesWritten: activeRecording.bytesWritten };
  });

  registerRequest('recording:finalize', async () => {
    if (!activeRecording) throw new Error('找不到正在寫入的錄影檔。');
    const { live, format } = activeRecording;
    const {filePath,bytesWritten}=await finishRecording(activeRecording);
    const token=playbackToken(filePath);
    return { filePath, fileUrl: `${localAppOrigin}/recordings/${token}`, bytesWritten, format, seconds:live?.result?.seconds };
  });

  registerRequest('recording:cancel', async () => {
    await closeActiveRecording({ remove: true });
    return true;
  });

  registerRequest('recording:show-in-folder', async (_event, filePath) => {
    if (!filePath || !path.isAbsolute(filePath)) return false;
    shell.showItemInFolder(filePath);
    return true;
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    icon: path.join(__dirname, '../assets/app-icon.ico'),
    width: advancedEdition ? 1100 : 1440,
    height: advancedEdition ? 720 : 960,
    minWidth: 1100,
    minHeight: 720,
    title: advancedEdition ? ui('螢幕錄影工具 Pro 進階版') : '螢幕錄影工具 Pro－輕量版',
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });

  mainWindow.removeMenu();
  const openExternalLink = url => {
    try {
      const parsed = new URL(url);
      if (['https:', 'http:'].includes(parsed.protocol)) {
        shell.openExternal(parsed.href).catch(error => console.error('無法開啟外部連結', error));
      }
    } catch (_) { /* Ignore invalid links. */ }
  };
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalLink(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url!==localAppOrigin+'/index.html') {
      event.preventDefault();
      openExternalLink(url);
    }
  });
  mainWindow.webContents.on('render-process-gone', () => { recordingIndicator.dispose(); shortcuts.clear(); closeActiveRecording().catch(console.error); });
  mainWindow.webContents.once('did-finish-load',()=>{
    if(advancedEdition)safety.offerRecovery(journal(),mainWindow,dialog,shell,pathForNativeBinary(),ui).catch(console.error);
  });
  mainWindow.loadURL(`${localAppOrigin}/index.html`);
  mainWindow.on('closed', () => { if (advancedEdition && process.platform === 'darwin') app.dock.setBadge(''); recordingIndicator.dispose(); shortcuts.clear(); mainWindow = null; });
}

function installDisplayHandler(useSystemPicker){
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      if (!selectedCapture?.id) return callback(null);
      const sources = macAdvanced ? [selectedCapture.source].filter(Boolean) : await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } });
      const source = sources.find(item => item.id === selectedCapture.id);
      if (!source) return callback(null);
      const response = { video: source };
      if ((process.platform === 'win32' || (advancedEdition && process.platform === 'darwin')) && selectedCapture.includeAudio && request.audioRequested) {
        response.audio = 'loopback';
      }
      selectedCapture = null;
      callback(response);
    } catch (error) {
      console.error('選擇擷取來源失敗：', error);
      selectedCapture = null;
      callback(null);
    }
  }, macAdvanced ? {useSystemPicker} : {});
}

app.whenReady().then(async () => {
  if (process.platform === 'win32') app.setAppUserModelId(advancedEdition ? 'tw.shuwen.screenrecorder.advanced' : 'tw.shuwen.screenrecorder.lite');
  saveSettings = await readSettings(settingsPath()).catch(() => ({}));
  registerRecordingHandlers();
  await startLocalAppServer();
  session.defaultSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    return ['media', 'display-capture'].includes(permission) && String(requestingOrigin || '').startsWith(localAppOrigin);
  });
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const isLocalApp = webContents.getURL().startsWith(localAppOrigin);
    callback(isLocalApp && ['media', 'display-capture'].includes(permission));
  });
  installDisplayHandler(false);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', event => {
  nativeMedia?.cancel();
  shortcuts.clear();
  if (!activeRecording) return;
  event.preventDefault();
  closeActiveRecording().finally(() => app.quit());
});

app.on('window-all-closed', () => {
  if (advancedEdition && process.platform === 'darwin') return; // Dock activation reuses the same origin.
  if (localServer) {
    localServer.close();
    localServer = null;
  }
  if (process.platform !== 'darwin') app.quit();
});
