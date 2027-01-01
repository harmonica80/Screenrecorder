// Shared by the browser and both advanced desktop builds.
(() => {
  const byId = id => document.getElementById(id);
  const panel = byId('editorPanel');
  panel.before(byId('videoArea'));
  const actions = byId('previewEditBtn').parentElement;
  actions.className = 'editor-actions';
  byId('editorStatus').before(actions);
  for (const pair of [['previewEditBtn','exportTrimBtn'],['splitAtPlayheadBtn','splitVideoBtn'],['exportVolumeBtn','advancedConvertBtn']]) {
    if (!byId(pair[1])) {
      byId('exportVolumeBtn').hidden = true;
      byId('exportTrimBtn').textContent = '輸出選取區段（含音量調整）';
      continue;
    }
    const group = document.createElement('div');
    group.append(...pair.map(byId));
    actions.append(group);
  }
  const toolbar = byId('statusBadge').parentElement.parentElement;
  toolbar.classList.add('record-toolbar');
  byId('editorStatus').setAttribute('role','status');
  byId('statusBadge').setAttribute('role','status');
  const notice = document.createElement('div');
  notice.id = 'captureNotice';
  notice.setAttribute('role','status');
  toolbar.after(notice);
  document.querySelectorAll('input[type=checkbox]').forEach(input=>{
    if (!input.labels.length && !input.hasAttribute('aria-label')) {
      const label=input.closest('div')?.querySelector('span');
      if(label?.textContent.trim())input.setAttribute('aria-label',label.textContent.trim());
    }
  });
  window.recorderTools = {
    notice(message){notice.textContent=message},
    seek(video,time,signal) {
      return new Promise((resolve,reject)=>{
        if(signal.aborted)return reject(new DOMException('已切換影片','AbortError'));
        if(Math.abs(video.currentTime-time)<0.02 && video.readyState>=2 && !video.seeking)return resolve();
        const timer=setTimeout(fail,8000);
        function done(error){
          clearTimeout(timer);
          video.removeEventListener('seeked',ok);
          video.removeEventListener('error',fail);
          video.removeEventListener('emptied',fail);
          signal.removeEventListener('abort',fail);
          if(error)reject(error);else resolve();
        }
        function ok(){done()}
        function fail(){done(new Error('影片定位失敗，請重新載入影片。'))}
        video.addEventListener('seeked',ok);
        video.addEventListener('error',fail);
        video.addEventListener('emptied',fail);
        signal.addEventListener('abort',fail);
        try { video.currentTime=time } catch(error){done(error)}
      });
    }
  };
})();
