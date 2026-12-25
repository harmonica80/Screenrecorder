const path=require('node:path');
const {spawn}=require('node:child_process');
const pixels=256*256;
// One request in flight. Never queue camera frames across a model or device switch.
function createPortrait(folder,launch=spawn){
  let active=null;
  function close(reason='人像處理已停止'){
    const state=active;
    active=null;
    if(!state)return;
    clearTimeout(state.timer);
    state.pending?.reject(Error(reason));
    state.child.kill();
  }
  function start(){
    const child=launch(path.join(folder,'portrait.exe'),[],{cwd:folder,windowsHide:true,stdio:['pipe','pipe','ignore']});
    const state=active={child,ready:false};
    const fail=()=>{if(active===state)close('DirectML 無法使用')};
    child.once('error',fail);child.once('close',fail);child.stdin.on('error',fail);
    child.stdout.on('data',chunk=>{
      if(active!==state)return;
      const p=state.pending;
      if(!p || p.used+chunk.length>pixels){fail();return}
      p.bytes.set(chunk,p.used);
      p.used+=chunk.length;
      if(p.used===pixels){
        clearTimeout(state.timer);state.ready=true;state.pending=null;
        p.resolve(p.bytes);
        state.timer=setTimeout(()=>{if(active===state)close()},15000);
      }
    });
    return state;
  }
  async function infer(frame){
    if(!(frame instanceof Uint8Array)||frame.byteLength!==pixels*4)throw Error('無效的人像影格');
    const state=active||start();
    if(state.pending)throw Error('人像處理中');
    clearTimeout(state.timer);
    return new Promise((resolve,reject)=>{
      state.pending={resolve,reject,used:0,bytes:new Uint8Array(pixels)};
      state.timer=setTimeout(()=>{if(state===active)close('DirectML 處理逾時')},state.ready?320:6500);
      state.child.stdin.write(frame);
    });
  }
  return {infer,close};
}
module.exports={createPortrait};
