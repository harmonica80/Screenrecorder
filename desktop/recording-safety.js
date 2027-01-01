const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {execFile} = require('node:child_process');
const exec = require('node:util').promisify(execFile);

// Each take owns its directory. No existing destination is opened for writing.
async function stage(folder, name, format, journal) {
  const id=randomUUID();
  const dir=path.join(folder,'Screenrecorder-'+id);
  await fs.mkdir(journal,{recursive:true});
  await fs.mkdir(dir,{mode:0o700});
  const record={dir, filePath:path.join(dir,'take.'+format),target:path.join(folder,path.basename(name)),marker:path.join(journal,id+'.json'),pid:process.pid};
  try {
    await fs.writeFile(record.marker,JSON.stringify(record),{flag:'wx',mode:0o600});
    return record;
  } catch(error) {
    await fs.rmdir(dir).catch(()=>{});
    throw error;
  }
}
async function discardEmpty(take) {
  if(!take.dir)return;
  try {
    if((await fs.stat(take.filePath).catch(()=>null))?.size===0)await fs.unlink(take.filePath);
    await fs.rmdir(take.dir); // Never recursively remove native recovery data.
    await fs.unlink(take.marker);
  } catch {}
}
async function publish(take) {
  const info=await fs.lstat(take.filePath);
  if(!info.isFile()||!info.size)throw Error('尚未產生有效影片。');
  const {dir,name,ext}=path.parse(take.target);
  for(let i=0;i<100000;i++){
    const target=path.join(dir,name+(i?' ('+i+')':'')+ext);
    try {
      try { await fs.link(take.filePath,target); }
      catch(err) {
        if(!['ENOTSUP','EOPNOTSUPP','EXDEV','EPERM','ENOSYS','EINVAL'].includes(err.code))throw err;
        await fs.copyFile(take.filePath,target,fs.constants.COPYFILE_EXCL);
      }
    } catch(err) {
      if(err.code==='EEXIST')continue;
      throw Error('未能移出暫存影片，請保留 '+take.filePath+'。'+err.message);
    }
    await fs.unlink(take.filePath).catch(()=>{});
    await discardEmpty(take);
    return target;
  }
  throw Error('同名檔案過多，影片保留在 '+take.filePath);
}
function exclusive(){
  let busy=false;
  return async action=>{
    if(busy)throw Error('錄影或匯出準備中，請稍候。');
    busy=true;
    try{return await action()}finally{busy=false}
  };
}
async function offerRecovery(journal,win,dialog,shell,ffmpeg,ui){
  const names=await fs.readdir(journal).catch(()=>[]);
  for(const name of names){
    if(!/^[a-f0-9-]{36}\.json$/.test(name))continue;
    const marker=path.join(journal,name);
    try {
      const take=JSON.parse(await fs.readFile(marker,'utf8'));
      if(path.basename(take.dir)!=='Screenrecorder-'+name.slice(0,-5)||take.marker!==marker||
         path.dirname(take.filePath)!==take.dir || path.dirname(take.target)!==path.dirname(take.dir))continue;
      if(take.pid!==process.pid){
        try {process.kill(take.pid,0);continue}catch(e){if(e.code!=='ESRCH')continue}
      }else continue;
      const entries=await fs.readdir(take.dir,{withFileTypes:true});
      if(!entries.length){await discardEmpty(take);continue}
      const choices=[take.filePath];
      for(const e of entries)if(e.isDirectory() && /^(take\.native-work-|\.rec-)/.test(e.name)){
        choices.push(path.join(take.dir,e.name,e.name.startsWith('.rec-')?'capture.mov':'video.mkv'));
      }
      const sources=[];
      for(const file of choices){
        const stat=await fs.lstat(file).catch(()=>null);
        if(stat?.isFile()&&stat.size)sources.push(file);
      }
      if(!sources.length)continue;
      const {response}=await dialog.showMessageBox(win,{type:'question',message:ui('發現未完成的錄影'),
        detail:take.target+'\n'+ui('復原會另存新檔，暫存影片可能沒有聲音。原始資料會保留。'),
        buttons:['嘗試復原','開啟資料夾','稍後處理','不再提醒此檔'].map(ui),defaultId:2,cancelId:2});
      if(response===1)await shell.openPath(take.dir);
      if(response===3)await fs.unlink(marker);
      if(response!==0)continue;
      const output=path.join(path.dirname(take.target),path.parse(take.target).name+'-recovered-'+randomUUID().slice(0,8)+'.mkv');
      let recovered=false;
      for(const input of sources){
        const part=path.join(take.dir,randomUUID()+'.mkv');
        try{
          await exec(ffmpeg,['-nostdin','-v','error','-n','-protocol_whitelist','file','-i',input,'-map','0:v:0','-map','0:a?','-c','copy',part],{windowsHide:true,timeout:600000});
          if(!(await fs.stat(part)).size)continue;
          await fs.copyFile(part,output,fs.constants.COPYFILE_EXCL);
          recovered=true;break;
        }catch{}finally{await fs.unlink(part).catch(()=>{})}
      }
      if(recovered){shell.showItemInFolder(output);await fs.unlink(marker)}
      else {await dialog.showMessageBox(win,{message:ui('無法自動復原，已保留原始資料。')});await shell.openPath(take.dir)}
    }catch(e){console.warn('Recovery unavailable',e.message)}
  }
}
module.exports={stage,publish,discardEmpty,exclusive,offerRecovery};
