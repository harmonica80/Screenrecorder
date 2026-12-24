const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

function volumeFilter(points, start, duration = Infinity) {
  // 0–400% local envelope × 0–400% overall volume. Never silently drop
  // an edited node and fall back to unity when receiving an invalid gain.
  const nodes = points.map(p => {
    const time = Number(p.time), gain = Number(p.gain) / 100;
    if (!Number.isFinite(time) || time < 0 || !Number.isFinite(gain) || gain < 0 || gain > 16)
      throw new Error('音量節點超出範圍，請重新設定音量。');
    return {time, gain};
  }).sort((a, b) => a.time - b.time);
  if (!nodes.length) return 'volume=1';
  const at = time => {
    const right = nodes.findIndex(p => p.time >= time);
    if (right === 0) return nodes[0].gain;
    if (right < 0) return nodes.at(-1).gain;
    const a = nodes[right - 1], b = nodes[right];
    return a.gain + (b.gain - a.gain) * (time - a.time) / Math.max(.00001, b.time - a.time);
  };
  const end = start + duration;
  const selected = [{time:0,gain:at(start)}, ...nodes.filter(p => p.time > start && p.time < end).map(p => ({time:p.time-start,gain:p.gain}))];
  if (Number.isFinite(duration)) selected.push({time:duration,gain:at(end)});
  // A full transcode has no duration limit. Hold the final gain through EOF.
  const chain = [
    'aformat=sample_fmts=fltp',
    'astats@before=measure_perchannel=none:measure_overall=RMS_level'
  ];
  const finish = filter => {
    chain.push(filter + ':precision=double');
    if (selected.some(p => p.gain > 1)) {
      // A loud syllable must not suppress the whole next syllable. Limit
      // sustained overload first, then round only the highest samples.
      chain.push('astats@requested=measure_perchannel=none:measure_overall=RMS_level',
        'alimiter=limit=1:level_in=0.5:level_out=2:attack=1:release=12:level=0:latency=1',
        "aeval=exprs='sgn(val(ch))*if(lte(abs(val(ch)),0.56),abs(val(ch)),0.56+0.25*tanh((abs(val(ch))-0.56)/0.25))':c=same");
    }
    chain.push('astats@after=measure_perchannel=none:measure_overall=RMS_level');
    return chain.join(',');
  };
  if (selected.every(p => p.gain === selected[0].gain)) return finish(`volume=${selected[0].gain.toFixed(5)}`);
  let expression = selected.at(-1).gain.toFixed(5);
  for (let i = selected.length - 2; i >= 0; i--) {
    const a = selected[i], b = selected[i+1];
    expression = `if(lt(t,${b.time.toFixed(5)}),${a.gain.toFixed(5)}+(${b.gain.toFixed(5)}-${a.gain.toFixed(5)})*(t-${a.time.toFixed(5)})/${Math.max(.00001,b.time-a.time).toFixed(5)},${expression})`;
  }
  return finish(`asetpts=PTS-STARTPTS,volume='${expression}':eval=frame`);
}

function rmsReading(log, tag) {
  const lines = log.split('\n');
  // FFmpeg 6 logs [before @ ...], later versions log [astats@before @ ...].
  const line = lines.findLast(s => (s.includes('astats@' + tag) || s.includes('[' + tag + ' @')) && s.includes('RMS level dB:'));
  const value = line?.split('RMS level dB:').pop().trim();
  return value === '-inf' ? -Infinity : Number(value);
}

// Read back only the encoded audio, with no video decode or PCM buffering.
// Failure to meter a successfully written file must not lose the export.
function readEncodedLevel(binary, file, state) {
  return new Promise(resolve => {
    const args = ['-hide_banner','-nostdin','-nostats','-i',file,'-map','0:a:0',
      '-vn','-af','astats@encoded=measure_perchannel=none:measure_overall=RMS_level','-f','null','-'];
    const child = spawn(binary,args,{windowsHide:true,stdio:['ignore','ignore','pipe']});
    state.child = child;
    let log = '';
    child.stderr.on('data',chunk => { log = (log+chunk).slice(-6000); });
    child.once('error',()=>resolve(NaN));
    child.once('close',code=>resolve(code === 0 ? rmsReading(log,'encoded') : NaN));
  });
}

function measuredVolume(log, encoded) {
  const before = rmsReading(log,'before');
  const requested = rmsReading(log,'requested');
  const filtered = rmsReading(log,'after');
  const verified = !Number.isNaN(encoded);
  const after = verified ? encoded : filtered;
  if (Number.isNaN(before) || Number.isNaN(after)) return {unavailable:true};
  if (before === -Infinity) return {silentSource:true};
  if (after === -Infinity || filtered === -Infinity) return {muted:true,verified};
  return {
    changeDb:Math.round((after-before)*10)/10, verified,
    limited:Number.isFinite(requested) && requested - filtered > 0.5
  };
}

function buildArgs(input, output, options) {
  const { format = 'mp4', start = 0, end, quality = 'balanced', copy = false, volume = [], codec = 'auto' } = options;
  if (!['mp4','mkv','webm'].includes(format)) throw new Error('輸出格式無效。');
  if (!Number.isFinite(start) || start < 0 || (end != null && (!Number.isFinite(end) || end <= start))) throw new Error('影片時間範圍無效。');
  const {audioOnly=false,mbps,splitAt}=options;
  const original=({'.mp4':'mp4','.m4v':'mp4','.mov':'mp4','.webm':'webm','.mkv':'mkv'})[path.extname(input).toLowerCase()];
  if ((copy||audioOnly) && format!=='mkv' && format!==original) throw new Error('保留影像請使用來源格式或 MKV。');
  if (audioOnly && (copy || start || end!=null || !volume.length)) throw new Error('僅調音量需使用完整影片並設定音量。');
  if (mbps!=null && (copy||audioOnly||!Number.isInteger(mbps)||mbps<1||mbps>50)) throw new Error('自訂位元率請輸入 1～50 Mbps 的整數。');
  if (splitAt!=null && (!copy || start || end!=null || !Number.isFinite(splitAt) || splitAt<=0)) throw new Error('原畫質分割時間無效。');
  if (copy && volume.some(p => Number(p.gain) !== 100)) throw new Error('無損快速封裝不支援音量調整，請使用精準輸出。');
  if (!['auto','h264','h265'].includes(codec)) throw new Error('影片編碼無效。');
  if (format === 'webm' && codec === 'h265') throw new Error('H.265 請選 MP4 或 MKV。');
  const args = ['-hide_banner','-nostdin','-y'];
  if (start) args.push('-ss', String(start));
  args.push('-i',input);
  if (end != null) args.push('-t', String(end-start));
  args.push('-map','0:v:0','-map',audioOnly?'0:a:0':'0:a:0?');
  if (copy) args.push('-c','copy');
  else if(audioOnly) args.push('-c:v','copy','-c:a',format==='webm'?'libopus':'aac','-af',volumeFilter(volume,0),'-b:a','160k');
  else {
    const crf = {high:18,balanced:23,small:28}[quality] ?? 23;
    args.push('-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2');
    if (format === 'webm') args.push('-c:v','libvpx-vp9','-crf',String(crf+7),'-b:v','0','-deadline','good','-cpu-used','4','-c:a','libopus');
    else {
      args.push('-c:v',codec === 'h265' ? 'libx265' : 'libx264','-preset','veryfast','-crf',String(codec === 'h265' ? crf+5 : crf),'-pix_fmt','yuv420p','-c:a','aac');
      if (codec === 'h265') args.push('-x265-params','pools=2:frame-threads=2:log-level=error');
      if (codec === 'h265' && format === 'mp4') args.push('-tag:v','hvc1');
    }
    if(mbps!=null){
      args.splice(args.indexOf('-crf'),2);
      if(args.includes('-b:v'))args.splice(args.indexOf('-b:v'),2);
      args.push('-b:v',mbps+'M');
    }
    if (volume.length) {
      args.push('-af',volumeFilter(volume,start,end == null ? undefined : end-start));
    }
    args.push('-b:a','160k');
  }
  if(splitAt!=null){
    args.push('-progress','pipe:1','-nostats','-f','segment','-segment_format',format==='mkv'?'matroska':format,
      '-segment_times',String(splitAt),'-reset_timestamps','1',output);
    return args;
  }
  if (format === 'mp4') args.push('-movflags','+faststart');
  args.push('-progress','pipe:1','-nostats','-f',format === 'mkv' ? 'matroska' : format,output);
  return args;
}

function createNativeMedia(binary) {
  let job = null;
  return {
    get busy() { return !!job; },
    cancel() { if (job) { job.canceled = true; job.child?.kill(); } },
    async export(input, target, options, progress = () => {}) {
      if (job) throw new Error('另一項影片處理尚未完成。');
      const state = { child: null, canceled: false }; job = state;
      let output, partial, segmentDir, second;
      try {
        await fs.access(binary);
        const parsed = path.parse(target);
        for (let i = 0; i < 10000; i++) {
          const candidate = path.join(parsed.dir, `${parsed.name}${i ? ` (${i})` : ''}.${options.format}`);
          try { const handle = await fs.open(candidate,'wx'); await handle.close(); output = candidate; break; }
          catch (error) { if (error.code !== 'EEXIST') throw error; }
        }
        if (!output) throw new Error('無法建立輸出檔案。');
        partial = output + '.partial';
        if(options.splitAt!=null){
          segmentDir=await fs.mkdtemp(path.join(parsed.dir,'.screenrec-split-'));
          partial=path.join(segmentDir.replaceAll('%','%%'),'part%d.'+options.format);
          const stem=parsed.name.endsWith('_第1段')?parsed.name.slice(0,-4):parsed.name;
          for(let i=0;i<10000;i++){
            const candidate=path.join(parsed.dir,stem+'_第2段'+(i?' ('+i+')':'')+'.'+options.format);
            try{const handle=await fs.open(candidate,'wx');await handle.close();second=candidate;break;}
            catch(error){if(error.code!=='EEXIST')throw error;}
          }
          if(!second)throw Error('無法建立第二段影片。');
        }
        const args = buildArgs(input,partial,options);
        if (state.canceled) throw new Error('已取消影片處理，原始影片仍保留。');
        let errors = '';
        await new Promise((resolve,reject) => {
          const child = spawn(binary,args,{windowsHide:true,stdio:['ignore','pipe','pipe']}); state.child = child;
          let pending = '';
          child.stdout.on('data', chunk => {
            pending += chunk;
            const lines = pending.split('\n'); pending = lines.pop();
            for (const line of lines) if (line.startsWith('out_time_us=')) {
              const seconds = Number(line.split('=')[1]) / 1000000;
              progress({seconds, percent: options.end == null ? null : Math.min(99,Math.floor(seconds/(options.end-(options.start||0))*100))});
            }
          });
          child.stderr.on('data', chunk => { errors = (errors + chunk).slice(-6000); });
          child.once('error',reject);
          child.once('close', code => state.canceled ? reject(new Error('已取消影片處理，原始影片仍保留。')) : code === 0 ? resolve() : reject(new Error(`影片處理失敗（${code}）：${errors.slice(-1200)}`)));
        });
        if(second){
          const firstPart=path.join(segmentDir,'part0.'+options.format);
          const nextPart=path.join(segmentDir,'part1.'+options.format);
          const a=await fs.stat(firstPart), b=await fs.stat(nextPart).catch(()=>null);
          if(!a.size || !b?.size)throw Error('切點之後找不到可分割的關鍵影格，請改用精準輸出或提前切點。');
          await fs.rename(firstPart,output);
          await fs.rename(nextPart,second);
          progress({percent:100});
          return {filePath:output,bytesWritten:a.size,second:{filePath:second,bytesWritten:b.size}};
        }
        const stat = await fs.stat(partial);
        if (!stat.size) throw new Error('未產生有效影片。');
        let volumeReport = null;
        if (options.volume?.length && !options.copy) {
          let encoded = NaN;
          if (!Number.isNaN(rmsReading(errors,'before'))) {
            progress({stage:'meter'});
            if (!state.canceled) encoded = await readEncodedLevel(binary, partial, state);
          }
          volumeReport = measuredVolume(errors, encoded);
        }
        if (state.canceled) throw new Error('已取消影片處理，原始影片仍保留。');
        await fs.rename(partial,output);
        progress({percent:100});
        return {filePath:output,bytesWritten:stat.size,volumeReport};
      } catch (error) {
        if (second) await fs.unlink(second).catch(()=>{});
        if (partial && !segmentDir) await fs.unlink(partial).catch(()=>{});
        if (output) await fs.unlink(output).catch(()=>{});
        throw error;
      } finally {
        if(segmentDir){
          for(const n of [0,1])await fs.unlink(path.join(segmentDir,'part'+n+'.'+options.format)).catch(()=>{});
          await fs.rmdir(segmentDir).catch(()=>{});
        }
        job = null;
      }
    }
  };
}
module.exports = {buildArgs,volumeFilter,createNativeMedia};
