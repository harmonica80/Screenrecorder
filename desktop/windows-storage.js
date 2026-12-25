const fs=require('node:fs/promises');
const path=require('node:path');
const reserve=512*1024*1024;
function estimate(options,free,video=0,seconds=0){
  const tracks=Number(!!options.microphone)+Number(!!options.systemAudio);
  const rate=options.mbps??({high:8,small:2}[options.quality]||4);
  const final=(rate+(tracks?0.16:0))*125000;
  const bytesPerSecond=Math.max(rate*125000,seconds>=5?video/seconds:0);
  // Hold space for the final video copy, AAC, container overhead and buffered writes.
  const remaining=free-reserve-video*1.05-(tracks?seconds*24000:0);
  const working=(2*bytesPerSecond+tracks*192000+(tracks?24000:0))*1.1;
  return {rate,minute:(final*60/1e6).toFixed(1),hour:(final*3600/1e9).toFixed(2),
    seconds:Math.max(0,Math.floor(remaining/working)),freeGB:(free/1e9).toFixed(2)};
}
async function available(folder){
  const disk=await fs.statfs(folder);
  const free=disk.bavail*disk.bsize;
  if(!Number.isFinite(free)||free<0)throw Error('無法讀取可用磁碟空間。');
  return free;
}
async function confirmSpace(folder,options,show){
  const p=estimate(options,await available(folder));
  if(p.seconds<10)throw Error('可用空間不足以安全封裝影片，請選擇其他磁碟或釋放空間。');
  const duration=p.seconds<60?'不到 1 分鐘':Math.floor(p.seconds/3600)+' 小時 '+Math.floor(p.seconds/60)%60+' 分鐘';
  const result=await show({type:p.seconds<300?'warning':'info',message:p.seconds<300?'可錄時間少於 5 分鐘':'確認錄影容量',
    detail:[folder,'可用 '+p.freeGB+' GB，估計可錄 '+duration+'。',
      '以影像 '+p.rate+' Mbps 估算，成品約 '+p.minute+' MB／分鐘、'+p.hour+' GB／小時。',
      '已預留暫存音訊、影片副本及封裝空間。音源以 48 kHz 雙聲道估算，實際時間依畫面、音訊格式與編碼器而異。',
      '空間不足時會提前停止錄影並嘗試儲存。'].join('\n'),
    buttons:['繼續錄影','返回設定'],cancelId:1,defaultId:p.seconds<300?1:0});
  return result.response===0;
}
function monitor(options,file,pid,notify,stop,readFree=available,stat=fs.stat){
  const {dir,name}=path.parse(file);
  const temp=path.join(dir,name+'.native-work-'+pid,'video.mkv');
  let busy=false,closed=false,notified=false,unavailable=false;
  return {
    close(){closed=true},
    async check(seconds){
      if(closed||busy)return;
      busy=true;
      try{
        const [free,video]=await Promise.all([readFree(dir),stat(temp)]);
        if(closed)return;
        const p=estimate(options,free,video.size,seconds);
        const critical=p.seconds<10;
        const warn=p.seconds<300&&!notified;
        if(warn)notified=true;
        if(critical){closed=true;stop()}
        notify({event:'storage',...p,critical,warn});
      }catch{
        if(!closed&&!unavailable){unavailable=true;notify({event:'storage',unavailable:true})}
      }finally{busy=false}
    }
  };
}
module.exports={estimate,confirmSpace,monitor};
