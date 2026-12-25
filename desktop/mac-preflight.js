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
    child.once('close',code=>{
      clearTimeout(timer);
      if(problem || code!==0 || (!response && mode!=='--mic-test'))reject(Error(problem||'無法讀取 Mac 裝置，請檢查系統權限。'));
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
async function confirmPlan(binary,options,folder,show){
  const [p,disk]=await Promise.all([query(binary,'--inspect',options),statfs(folder)]);
  const free=disk.bavail*disk.bsize;
  const {minute,hour,seconds}=estimate(p.rate,options,free);
  if(!Number.isFinite(seconds)||seconds<1)throw Error('可用磁碟空間不足，請更換錄影資料夾。');
  const duration=seconds<60?'不到 1 分鐘':Math.floor(seconds/3600)+' 小時 '+Math.floor(seconds/60)%60+' 分鐘';
  const detail=[
    '原始畫面 '+p.originalWidth+' × '+p.originalHeight,
    ...(options.crop?['框選範圍 '+p.areaWidth+' × '+p.areaHeight]:[]),
    '預計輸出 '+p.width+' × '+p.height+'　'+options.fps+' fps',
    '以 '+p.rate+' Mbps 估算，約 '+minute+' MB／分鐘、'+hour+' GB／小時。',
    '儲存位置 '+folder,
    '可用 '+(free/1e9).toFixed(2)+' GB，估計可錄 '+duration+'。',
    '已預留影音暫存與封裝空間。實際時間依畫面及磁碟使用情形而定。'
  ].join('\n');
  const result=await show({type:seconds<300?'warning':'info',message:'確認錄影設定',detail,buttons:['繼續錄影','返回設定'],defaultId:0,cancelId:1});
  return result.response===0;
}
module.exports={query,estimate,confirmPlan};
