// Keep Chromium's actual DesktopCapturerSource until the user selects a card.
// A second enumeration can fail independently (especially with mixed types).
function macSources({getSources, permission, nativeList}) {
  let generation=0, offered=new Map();
  function clear(){generation++;offered.clear()}
  async function list(kind,rust){
    clear();
    const token=generation;
    const type=kind==='screen'?'screen':'window';
    const before=permission();
    const denied=()=>['restricted','denied'].includes(permission());
    const explanation=()=>{
      const state=permission();
      if(state==='restricted')return '此 Mac 的螢幕錄製受管理設定限制，請洽管理員。';
      if(state==='denied')return 'macOS 尚未允許此程式錄製螢幕。';
      if(state==='not-determined')return '請回應 macOS 的螢幕錄製授權提示。';
      return '目前無法取得'+(type==='screen'?'螢幕':'視窗')+'清單。請確認目標仍開啟，並重新整理預覽。';
    };
    if(before==='restricted')throw Error(explanation());
    // The first enumeration also triggers the initial macOS consent dialog.
    for(const width of [480,0]){
      try{
        const raw=await getSources({types:[type],thumbnailSize:{width,height:width?300:0},fetchWindowIcons:false});
        if(token!==generation)return [];
        if(denied())break;
        const rows=[];
        for(const source of raw){
          let id=source.id;
          if(rust){
            const key=type==='screen'?source.display_id:id.split(':')[1];
            if(!/^[1-9]\d*$/.test(key))continue;
            id=(type==='screen'?'monitor:':'window:')+key;
          }
          let thumbnail='';
          try{if(width && !source.thumbnail.isEmpty())thumbnail=source.thumbnail.toDataURL()}catch{}
          rows.push({id,name:source.name,thumbnail});
          if(!rust)offered.set(id,source);
        }
        if(rows.length)return rows;
      }catch{
        if(token!==generation)return [];
        if(denied())break;
      }
    }
    if(rust && !denied()){
      try{
        const rows=await nativeList(type);
        if(token!==generation)return [];
        if(rows.length)return rows;
      }catch{}
    }
    throw Error(explanation());
  }
  function take(id){
    const source=offered.get(id);
    clear();
    if(!source)throw Error('畫面清單已更新，請重新選擇。');
    return source;
  }
  return {list,take,clear};
}
module.exports={macSources};
