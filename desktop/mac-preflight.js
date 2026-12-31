const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const {statfs}=require('node:fs/promises');

function query(binary,mode,options={},onLevel=()=>{}){
  return new Promise((resolve,reject)=>{
    const child=spawn(binary,[mode],{stdio:['pipe','pipe','ignore']});
    let response,problem;
    const timer=setTimeout(()=>{problem='原生裝置回應逾時。';child.kill('SIGKILL')},18000);
    child.once('error',err=>{clearTimeout(timer);reject(err)});
    child.stdin.on('error',()=>{}); // close reports early exits
    createInterface({input:child.stdout}).on('line',line=>{
      let data;
      try{data=JSON.parse(line)}catch{return}
      if(data.event==='error')problem=data.message;
      else if(data.event==='micLevel')onLevel(data);
      else response=data;
    });
    child.once('close',(code,signal)=>{
      clearTimeout(timer);
      if(problem || code!==0 || (!response && mode!=='--mic-test'))reject(Error(problem||`Mac ${mode} 未傳回有效資料（${signal||code}）。`));
      else resolve(response);
    });
    const {camera,watermark,...settings}=options;
    child.stdin.end(mode==='--mics'?'':JSON.stringify({source:'',output:'/dev/null',ffmpeg:'',format:'mp4',codec:'auto',quality:'balanced',fps:30,microphone:true,systemAudio:false,...settings})+'\n');
  });
}
function estimate(rate,options,free){
  const tracks=Number(!!options.microphone)+Number(!!options.systemAudio);
  const final=(rate+(tracks?0.16:0))*125000;
  const working=final+rate*125000+tracks*48000*4;
  const seconds=Math.max(0,Math.floor((free-536870912)/(working*1.1)));
  return {minute:(final*60/1e6).toFixed(1),hour:(final*3600/1e9).toFixed(2),seconds};
}
async function recordingPlan(binary,options,folder){
  // Window dimensions can change during countdown. Only the configured
  // bitrate is needed for the disk check. Use the first frame for dimensions.
  const plan=/^window:[1-9]\d*$/.test(options.source)
    ? {window:true,rate:options.mbps ?? (options.quality==='high'?8:options.quality==='small'?2:4)}
    : query(binary,'--inspect',options);
  const [p,disk]=await Promise.all([plan,statfs(folder)]);
  const free=disk.bavail*disk.bsize;
  const {minute,hour,seconds}=estimate(p.rate,options,free);
  if(!Number.isFinite(seconds)||seconds<1)throw Error('可用磁碟空間不足，請更換錄影資料夾。');
  return {...p,minute,hour,seconds,folder,freeGB:(free/1e9).toFixed(2),warn:seconds<300,cropped:!!options.crop,fps:options.fps};
}
module.exports={query,estimate,recordingPlan};
