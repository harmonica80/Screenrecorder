use crate::overlay::{Camera, Mark, Rect, Sprite, paint_camera};
use crate::timeline::Timeline;
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::Deserialize;
use serde_json::json;
use std::os::windows::process::CommandExt;
use std::{
    fs::{self, File},
    io::{self, BufRead, BufWriter, Read, Write},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex, mpsc},
    thread,
    time::{Duration, Instant},
};
use windows_capture::{
    capture::{Context, GraphicsCaptureApiHandler},
    frame::Frame,
    graphics_capture_api::InternalCaptureControl,
    monitor::Monitor,
    settings::*,
    window::Window,
};
type Error = Box<dyn std::error::Error + Send + Sync>;
type Result<T> = std::result::Result<T, Error>;
type Clock = Arc<Mutex<Timeline>>;
type Failure = Arc<Mutex<Option<String>>>;
fn default_fps() -> u64 {
    30
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Config {
    crop: Option<Crop>,
    max_edge: Option<u32>,
    #[serde(default = "default_fps")]
    fps: u64,
    #[serde(default)]
    mbps: Option<u32>,
    #[serde(default)]
    camera: Option<Camera>,
    #[serde(default)]
    processed_camera: bool,
    #[serde(default)]
    watermark: Option<Mark>,
    source: String,
    output: PathBuf,
    ffmpeg: PathBuf,
    format: String,
    codec: String,
    quality: String,
    #[serde(default)]
    system_audio: bool,
    #[serde(default)]
    microphone: bool,
    #[serde(default)]
    microphone_name: String,
    #[serde(default)]
    software: bool,
}
#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all="camelCase")]
struct Crop {
    x:u32, y:u32, width:u32, height:u32, source_width:u32, source_height:u32,
}
impl Crop {
    fn valid(self, w:u32, h:u32) -> bool {
        (self.source_width,self.source_height)==(w,h) && self.width>=32 && self.height>=32
            && self.width%2==0 && self.height%2==0
            && self.width<=w && self.height<=h && self.x<=w-self.width && self.y<=h-self.height
    }
    fn bounds(self)->(u32,u32,u32,u32){
        (self.x,self.y,self.x+self.width,self.y+self.height)
    }
}
fn dimensions(w:u32,h:u32,limit:u32)->(u32,u32){
    let longest=w.max(h);
    if longest<=limit {return (w,h)}
    let scale=|n:u32| ((n as u64*limit as u64/longest as u64) as u32 & !1).max(2);
    (scale(w),scale(h))
}
fn emit(value: serde_json::Value) {
    println!("{value}");
    let _ = io::stdout().flush();
}
fn command(config: &Config) -> Command {
    let mut c = Command::new(&config.ffmpeg);
    c.creation_flags(0x08000000)
        .args(["-hide_banner", "-loglevel", "error", "-y"]);
    c
}
fn fail(failure: &Failure, message: impl Into<String>) {
    let mut f = failure.lock().unwrap();
    if f.is_none() {
        *f = Some(message.into());
    }
}
#[derive(Clone)]
struct Pixels {
    width: u32,
    height: u32,
    bytes: Arc<Vec<u8>>,
}
#[derive(Clone)]
struct CaptureFlags {
    crop:Option<Crop>,
    interval: Duration,
    latest: Arc<Mutex<Option<Pixels>>>,
    clock: Clock,
    failure: Failure,
}
struct Capture {
    flags: CaptureFlags,
    last: Instant,
    // At most one frame in the writer, one published and one being populated.
    slots: [Arc<Vec<u8>>;3],
}
impl GraphicsCaptureApiHandler for Capture {
    type Flags = CaptureFlags;
    type Error = Error;
    fn new(ctx: Context<Self::Flags>) -> Result<Self> {
        Ok(Self {
            flags: ctx.flags,
            slots:Default::default(),
            last: Instant::now() - Duration::from_secs(1),
        })
    }
    fn on_frame_arrived(
        &mut self,
        frame: &mut Frame,
        control: InternalCaptureControl,
    ) -> Result<()> {
        let clock = self.flags.clock.lock().unwrap();
        if clock.stopped {
            control.stop();
            return Ok(());
        }
        if clock.paused() || self.last.elapsed() < self.flags.interval {
            return Ok(());
        }
        drop(clock);
        self.last = Instant::now();
        let (width, height) = (frame.width(), frame.height());
        let Some(slot)=self.slots.iter_mut().find(|s|Arc::strong_count(s)==1) else {return Ok(())};
        let Some(bytes)=Arc::get_mut(slot) else {return Ok(())};
        let buffer=if let Some(area)=self.flags.crop {
            if !area.valid(width,height){
                fail(&self.flags.failure,"螢幕尺寸已改變，請重新框選。");
                control.stop();
                return Ok(());
            }
            // D3D11 CopySubresourceRegion: only map pixels inside the selection.
            let (x,y,right,bottom)=area.bounds();
            frame.buffer_crop(x,y,right,bottom)?
        } else {frame.buffer()?};
        let (width,height)=(buffer.width(),buffer.height());
        let needed=width as usize*height as usize*4;
        if needed==0 || needed>160_000_000 {return Err("畫面尺寸不支援".into())}
        if buffer.has_padding(){
            // The capture library writes compact rows straight into our owned slot.
            bytes.truncate(needed);
            if buffer.as_nopadding_buffer(bytes).len()!=needed {return Err("畫面資料不完整".into())}
        } else {
            bytes.clear();
            let mut buffer=buffer;
            let raw=buffer.as_raw_buffer();
            if raw.len()!=needed {return Err("畫面資料不完整".into())}
            bytes.extend_from_slice(raw);
        }
        *self.flags.latest.lock().unwrap()=Some(Pixels{width,height,bytes:slot.clone()});
        Ok(())
    }
    fn on_closed(&mut self) -> Result<()> {
        fail(
            &self.flags.failure,
            "錄影來源已關閉；已停止擷取並保留可回復資料。",
        );
        Ok(())
    }
}
fn settings<T: TryInto<GraphicsCaptureItemType>>(
    item: T,
    flags: CaptureFlags,
) -> Settings<CaptureFlags, T> {
    Settings::new(
        item,
        CursorCaptureSettings::WithCursor,
        DrawBorderSettings::Default,
        SecondaryWindowSettings::Default,
        MinimumUpdateIntervalSettings::Default,
        DirtyRegionSettings::Default,
        ColorFormat::Bgra8,
        flags,
    )
}
fn sources(kind: &str) -> Result<()> {
    let values: Vec<_> = if kind == "screen" {
        Monitor::enumerate()?.into_iter().map(|m| Ok(json!({
            "id":format!("monitor:{}",m.as_raw_hmonitor() as usize),
            "preview":crate::thumbnail::snapshot(m.as_raw_hmonitor() as usize),
            "name":format!("{} · {} × {}",m.device_name()?,m.width()?,m.height()?), "thumbnail":""
        }))).collect::<Result<_>>()?
    } else {
        Window::enumerate()?.into_iter().filter(|w| w.is_valid()).filter_map(|w| {
            let title = w.title().ok()?;
            if title.is_empty() { return None; }
            Some(json!({"id":format!("window:{}",w.as_raw_hwnd() as usize),"name":title,"thumbnail":""}))
        }).collect()
    };
    emit(json!({"sources":values}));
    Ok(())
}

// Each audio source is written incrementally as PCM beside the video. The common
// monotonic timeline inserts silence for missing callbacks and removes pause time.
// Raw PCM avoids WAV's 4 GB size limit. Final mux copies video without re-encoding.
struct AudioFile {
    path: PathBuf,
    rate: u32,
    channels: u16,
}
struct AudioCapture {
    stream: cpal::Stream,
    writer: thread::JoinHandle<Result<AudioFile>>,
}
#[path = "audio_timing.rs"]
mod audio_timing;
use audio_timing::{Chunk, aligned};
use std::sync::atomic::{AtomicU32,Ordering};
type Meter = Arc<AtomicU32>;
fn sample_peak(samples:&[i16])->u32 {
    samples.iter().map(|v|v.unsigned_abs() as u32).max().unwrap_or(0)
}
fn level(meter:&Meter,test:bool) {
    let peak=meter.swap(0,Ordering::Relaxed);
    emit(json!({"event":"micLevel","test":test,"peak":peak as f64/32768.0}));
}
fn microphone(name:&str)->Result<cpal::Device>{
    let host=cpal::default_host();
    if name.is_empty(){return host.default_input_device().ok_or_else(||"找不到麥克風".into())}
    let mut matches=host.input_devices()?.filter(|d|d.name().ok().as_deref()==Some(name));
    let input=matches.next().ok_or("指定的麥克風不存在，請重新選擇或使用預設麥克風。")?;
    if matches.next().is_some(){return Err("有同名麥克風，請在 Windows 指定預設輸入裝置後選擇系統預設。".into())}
    Ok(input)
}
fn input_stream(device:cpal::Device,supported:cpal::SupportedStreamConfig,
    push:impl Fn(Vec<i16>,&cpal::InputCallbackInfo)+Send+'static,err_failure:Failure)->Result<cpal::Stream>{
    let config=supported.config();
    let on_error = move |err| fail(&err_failure, format!("音訊擷取失敗：{err}"));
    let stream = match supported.sample_format() {
        cpal::SampleFormat::F32 => device.build_input_stream(
            &config,
            move |data: &[f32], info| {
                push(
                    data.iter()
                        .map(|v| (v.clamp(-1.0, 1.0) * 32767.0) as i16)
                        .collect(),
                    info,
                )
            },
            on_error,
            None,
        )?,
        cpal::SampleFormat::I16 => device.build_input_stream(
            &config,
            move |data: &[i16], info| push(data.to_vec(), info),
            on_error,
            None,
        )?,
        cpal::SampleFormat::U16 => device.build_input_stream(
            &config,
            move |data: &[u16], info| {
                push(
                    data.iter().map(|v| (*v as i32 - 32768) as i16).collect(),
                    info,
                )
            },
            on_error,
            None,
        )?,
        format => return Err(format!("音訊格式 {format:?} 尚未支援，請變更 Windows 音訊裝置格式。").into()),
    };
    Ok(stream)
}
fn test_mic(name:&str)->Result<()> {
    let device=microphone(name)?;
    let supported=device.default_input_config()?;
    let failure:Failure=Arc::new(Mutex::new(None));
    let peak=Meter::default();
    let meter=peak.clone();
    let stream=input_stream(device,supported,move |data,_| {
        meter.fetch_max(sample_peak(&data),Ordering::Relaxed);
    },failure.clone())?;
    stream.play()?;
    let start=Instant::now();
    while start.elapsed()<Duration::from_secs(5) {
        thread::sleep(Duration::from_millis(100));
        if let Some(message)=failure.lock().unwrap().clone(){return Err(message.into())}
        level(&peak,true);
    }
    Ok(())
}
fn audio(
    device: cpal::Device,
    loopback: bool,
    path: PathBuf,
    clock: Clock,
    failure: Failure,
    meter:Option<Meter>,
) -> Result<AudioCapture> {
    let supported = if loopback {
        device.default_output_config()?
    } else {
        device.default_input_config()?
    };
    let config = supported.config();
    let (rate, channels) = (config.sample_rate.0, config.channels);
    let (tx, rx) = mpsc::sync_channel::<Chunk>(128);

    let stream_failure=failure.clone();
    let writer_clock = clock.clone();
    let push = move |samples: Vec<i16>, info: &cpal::InputCallbackInfo| {
        if let Some(m)=&meter {m.fetch_max(sample_peak(&samples),Ordering::Relaxed);}
        let now = Instant::now();
        let clock = clock.lock().unwrap();
        if clock.stopped || clock.paused() {
            return;
        }
        if let Some(elapsed) = clock.elapsed(now) {
            // CPAL's capture timestamp refers to the first sample in the buffer.
            let timestamp = info.timestamp();
            let latency = timestamp
                .callback
                .duration_since(&timestamp.capture)
                .unwrap_or_default();
            let start = (elapsed.saturating_sub(latency).as_secs_f64() * rate as f64).round() as u64;
            if tx.try_send(Chunk { start, samples }).is_err() {
                fail(&failure, "音訊磁碟寫入跟不上，已停止錄影以避免漏音。");
            }
        }
    };
    let stream = input_stream(device,supported,push,stream_failure)?;
    fs::write(
        path.with_extension("json"),
        serde_json::to_vec_pretty(&json!({"rate":rate,"channels":channels,"format":"s16le"}))?,
    )?;
    let file = File::create(&path)?;
    let writer = thread::spawn(move || {
        let mut output = BufWriter::new(file);
        let mut written = 0_u64;
        let zeros = [0_u8; 8192];
        for chunk in aligned(rx, rate, channels) {
            let start = chunk.start * channels as u64;
            let mut gap = start.saturating_sub(written) * 2;
            while gap > 0 {
                let n = gap.min(zeros.len() as u64) as usize;
                output.write_all(&zeros[..n])?;
                gap -= n as u64;
            }
            let skip = written
                .saturating_sub(start)
                .min(chunk.samples.len() as u64) as usize;
            for sample in &chunk.samples[skip..] {
                output.write_all(&sample.to_le_bytes())?;
            }
            written = written.max(start + chunk.samples.len() as u64);
        }
        // A silent loopback device may deliver no callbacks at all. Ensure a
        // valid audio input and preserve silence through the end of the session.
        let elapsed = writer_clock
            .lock()
            .unwrap()
            .elapsed(Instant::now())
            .unwrap_or_default();
        let end = (elapsed.as_secs_f64() * rate as f64).ceil() as u64 * channels as u64;
        let mut tail = end.saturating_sub(written) * 2;
        while tail > 0 {
            let n = tail.min(zeros.len() as u64) as usize;
            output.write_all(&zeros[..n])?;
            tail -= n as u64;
        }
        output.flush()?;
        Ok(AudioFile {
            path,
            rate,
            channels,
        })
    });
    Ok(AudioCapture { stream, writer })
}
fn hardware_rate(config:&Config)->String {
    let rate=config.mbps.unwrap_or(match config.quality.as_str(){"high"=>8,"small"=>2,_=>4});
    format!("{rate}M")
}
fn output_filter(cmd:&mut Command,input:(u32,u32),output:(u32,u32)){
    if input!=output {
        cmd.args(["-vf",&format!("scale={}:{}:flags=bicubic,setsar=1",output.0,output.1)]);
    }
}
fn profiles(name:&str)->[&'static str;2] {
    if name.ends_with("_nvenc"){["bgra","yuv420p"]}else{["nv12","yuv420p"]}
}
fn encoder(config:&Config,input:(u32,u32),output:(u32,u32))->(String,&'static str){
    let hevc=config.codec=="h265";
    if !config.software {
        let names=if hevc {["hevc_nvenc","hevc_qsv","hevc_amf"]}else{["h264_nvenc","h264_qsv","h264_amf"]};
        let source=format!("color=size={}x{}:rate={},format=bgra",input.0,input.1,config.fps);
        let rate=hardware_rate(config);
        for name in names {
            for pixel in profiles(name) {
                let mut probe=command(config);
                probe.args(["-f","lavfi","-i",&source,"-frames:v","2","-c:v",name]);
                // Probe the same input, resize, target rate and GOP as the recording.
                let filter=if input==output {format!("format={pixel}")}else{
                    format!("scale={}:{}:flags=bicubic,setsar=1,format={pixel}",output.0,output.1)
                };
                let result=probe.args(["-vf",&filter,"-b:v",&rate,"-pix_fmt",pixel,
                    "-g",&(config.fps*2).to_string(),"-f","null","-"])
                    .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn();
                if let Ok(mut child)=result {
                    let until=Instant::now()+Duration::from_secs(3);
                    loop {
                        match child.try_wait(){
                            Ok(Some(status))=>{if status.success(){return (name.into(),pixel)} break},
                            Ok(None) if Instant::now()<until=>thread::sleep(Duration::from_millis(40)),
                            _=>{let _=child.kill();let _=child.wait();break}
                        }
                    }
                }
            }
        }
    }
    ((if hevc {"libx265"}else{"libx264"}).into(),"yuv420p")
}
struct EncoderProcess(Child);
impl Drop for EncoderProcess {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}
// DirectShow runs in a dedicated process. Drain continuously, even while paused,
// and retain only the latest frame so stale camera frames cannot accumulate.
struct CameraFeed {
    _process: Option<EncoderProcess>,
    processed: bool,
    latest: Arc<Mutex<Option<(Instant, Arc<Vec<u8>>)>>>,
    rect: Rect,
    shape: String,
    decoration: Option<Sprite>,
}
impl CameraFeed {
    fn open(
        config: &Config,
        camera: Camera,
        width: usize,
        height: usize,
        work: &std::path::Path,
    ) -> Result<Self> {
        let rect = camera.rect(width, height);
        let decoration = camera.decoration.map(|t| t.sprite(rect)).transpose()?;
        let size = rect.w * rect.h * 4;
        let mut process=EncoderProcess(command(config)
            .args(["-f","dshow","-rtbufsize","32M","-i",&format!("video={}",camera.device),
                "-an","-vf",&format!("fps=30,scale={}:{}:force_original_aspect_ratio=increase,crop={}:{},format=bgra",rect.w,rect.h,rect.w,rect.h),
                "-threads","1","-f","rawvideo","pipe:1"])
            .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(File::create(work.join("camera.log"))?).spawn()?);
        let mut pipe = process.0.stdout.take().ok_or("無法開啟攝影機管線")?;
        let latest = Arc::new(Mutex::new(None));
        let slot = latest.clone();
        thread::spawn(move || {
            loop {
                let mut bytes = vec![0; size];
                if pipe.read_exact(&mut bytes).is_err() {
                    break;
                }
                *slot.lock().unwrap() = Some((Instant::now(), Arc::new(bytes)));
            }
        });
        let started = Instant::now();
        while latest.lock().unwrap().is_none() {
            if process.0.try_wait()?.is_some() || started.elapsed() > Duration::from_secs(10) {
                return Err(
                    "原生攝影機無法啟動，請確認裝置權限、關閉佔用攝影機的程式或重新選擇攝影機。"
                        .into(),
                );
            }
            thread::sleep(Duration::from_millis(20));
        }
        Ok(Self {
            _process: Some(process),
            processed: false,
            latest,
            rect,
            shape: camera.shape,
            decoration,
        })
    }
    fn paint(&self, output: &mut [u8], width: usize) -> bool {
        let Some((at, bytes)) = self.latest.lock().unwrap().clone() else {
            return false;
        };
        if at.elapsed() > Duration::from_secs(4) {
            return false;
        }
        if self.processed {
            crate::overlay::paint_rgba_camera(output, width, &bytes, self.rect, &self.shape);
        } else {
            paint_camera(output, width, &bytes, self.rect, &self.shape);
        }
        if let Some(sprite) = &self.decoration {
            sprite.paint(output, width);
        }
        true
    }
}
fn record(mut config: Config) -> Result<()> {
    let fps = config.fps;
    if ![15, 24, 30, 60].contains(&fps) || config.mbps.is_some_and(|r| !(1..=50).contains(&r)) {
        return Err("不支援的幀率或位元率".into());
    }
    if !["mp4", "mkv"].contains(&config.format.as_str())
        || !["auto", "h264", "h265"].contains(&config.codec.as_str())
    {
        return Err("原生模式支援 MP4／MKV 與 H.264／H.265。".into());
    }
    if !config.output.is_absolute() || !config.ffmpeg.is_file() {
        return Err("錄影路徑或 FFmpeg 不正確。".into());
    }
    // A unique work directory is deliberately retained on failure for recovery.
    let work = config
        .output
        .with_extension(format!("native-work-{}", std::process::id()));
    fs::create_dir(&work)?;
    fs::write(
        work.join("config.json"),
        serde_json::to_vec_pretty(&json!({"format":config.format,"codec":config.codec}))?,
    )?;
    let clock: Clock = Arc::new(Mutex::new(Timeline::default()));
    let failure: Failure = Arc::new(Mutex::new(None));
    let latest = Arc::new(Mutex::new(None));
    if config.crop.is_some() && !config.source.starts_with("monitor:") {return Err("請框選螢幕範圍。".into())}
    let flags = CaptureFlags {
        crop:config.crop,
        interval: Duration::from_secs_f64(0.8 / fps as f64),
        latest: latest.clone(),
        clock: clock.clone(),
        failure: failure.clone(),
    };
    let host = cpal::default_host();
    let meter=Meter::default();
    let mut audio_streams = Vec::new();
    if config.system_audio {
        audio_streams.push(audio(
            host.default_output_device().ok_or("找不到系統音訊裝置")?,
            true,
            work.join("system.pcm"),
            clock.clone(),
            failure.clone(),
            None,
        )?);
    }
    if config.microphone {
        let device = microphone(&config.microphone_name)?;
        audio_streams.push(audio(
            device,
            false,
            work.join("microphone.pcm"),
            clock.clone(),
            failure.clone(),
            Some(meter.clone()),
        )?);
    }
    let (kind, id) = config.source.split_once(':').ok_or("錄影來源無效")?;
    let id = id.parse::<usize>()?;
    // Validate against the current enumeration; never accept an arbitrary handle.
    let capture = if kind == "monitor" {
        let m = Monitor::enumerate()?
            .into_iter()
            .find(|m| m.as_raw_hmonitor() as usize == id)
            .ok_or("螢幕已不存在")?;
        Capture::start_free_threaded(settings(m, flags))?
    } else if kind == "window" {
        let w = Window::enumerate()?
            .into_iter()
            .find(|w| w.as_raw_hwnd() as usize == id && w.is_valid())
            .ok_or("視窗已不存在")?;
        Capture::start_free_threaded(settings(w, flags))?
    } else {
        return Err("錄影來源類型無效".into());
    };
    let start_wait = Instant::now();
    let first = loop {
        if let Some(p) = latest.lock().unwrap().clone() {
            break p;
        }
        if let Some(message)=failure.lock().unwrap().clone(){return Err(message.into())}
        if capture.is_finished() || start_wait.elapsed() > Duration::from_secs(10) {
            return Err("無法取得畫面，請確認視窗未最小化，或重新選擇螢幕。".into());
        }
        thread::sleep(Duration::from_millis(10));
    };
    let width = first.width + first.width % 2;
    let height = first.height + first.height % 2;
    drop(first);
    if width == 0 || height == 0 || u64::from(width) * u64::from(height) > 40_000_000 {
        return Err("畫面尺寸不支援".into());
    }
    let limit=config.max_edge.unwrap_or(4096);
    if ![1280,1920,2560,4096].contains(&limit){return Err("不支援的解析度".into())}
    let (out_w,out_h)=dimensions(width,height,limit);
    let (selected_encoder,pixel)=encoder(&config,(width,height),(out_w,out_h));
    let mut watermark = config
        .watermark
        .take()
        .map(|m| m.prepare(width as usize, height as usize))
        .transpose()?;
    // Only the camera travels over stdin. Screen pixels stay in the native core.
    // Start the command reader before waiting for the first processed frame.
    let slot = Arc::new(Mutex::new(None));
    let mut frame_len = 0;
    let camera = if let Some(c) = config.camera.take() {
        if config.processed_camera {
            let rect = c.rect(width as usize, height as usize);
            frame_len = rect.w * rect.h * 4;
            if frame_len > 4 * 2097152 {
                return Err("特效攝影機超過 209 萬像素，請縮小子母畫面。".into());
            }
            let decoration = c.decoration.map(|t| t.sprite(rect)).transpose()?;
            emit(json!({"event":"cameraSize","width":rect.w,"height":rect.h}));
            Some(CameraFeed { _process: None, processed: true, latest: slot.clone(),
                rect, shape: c.shape, decoration })
        } else {
            Some(CameraFeed::open(&config, c, width as usize, height as usize, &work)?)
        }
    } else { None };
    let (commands, received) = mpsc::channel();
    let incoming = slot.clone();
    thread::spawn(move || {
        let stdin = io::stdin();
        let mut input = stdin.lock();
        loop {
            let mut line = String::new();
            match input.read_line(&mut line) {
                Ok(0) | Err(_) => break,
                Ok(_) => {}
            }
            if frame_len > 0 && line == "frame\n" {
                let mut bytes = vec![0; frame_len];
                if input.read_exact(&mut bytes).is_err() { break; }
                *incoming.lock().unwrap() = Some((Instant::now(), Arc::new(bytes)));
            } else if commands.send(line).is_err() { break; }
        }
    });
    if frame_len > 0 {
        let started = Instant::now();
        while slot.lock().unwrap().is_none() {
            if started.elapsed() > Duration::from_secs(15) {
                return Err("未取得攝影機特效，請檢查模型載入與預覽，或改用原始背景。".into());
            }
            thread::sleep(Duration::from_millis(15));
        }
    }
    let mbps = config.mbps;
    let temp_video = work.join("video.mkv");
    let log = File::create(work.join("encoder.log"))?;
    let mut cmd = command(&config);
    cmd.args([
        "-f",
        "rawvideo",
        "-pixel_format",
        "bgra",
        "-video_size",
        &format!("{width}x{height}"),
        "-framerate",
        &fps.to_string(),
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        &selected_encoder,
    ]);
    output_filter(&mut cmd,(width,height),(out_w,out_h));
    let quality = match config.quality.as_str() {
        "high" => 18,
        "small" => 28,
        _ => 23,
    };
    if let Some(rate) = mbps {
        if selected_encoder.starts_with("libx") {
            cmd.args(["-preset", "veryfast"]);
        }
        cmd.args(["-b:v", &format!("{rate}M")]);
    } else if selected_encoder.starts_with("libx") {
        cmd.args([
            "-preset",
            "veryfast",
            "-crf",
            &(quality + if config.codec == "h265" { 5 } else { 0 }).to_string(),
        ]);
        if config.codec == "h265" {
            cmd.args(["-x265-params", "pools=2:frame-threads=2:log-level=error"]);
        }
    } else {
        cmd.args(["-b:v",&hardware_rate(&config)]);
    }
    let child = cmd
        .args([
            "-pix_fmt",
            pixel,
            "-g",
            &(fps * 2).to_string(),
            "-cluster_time_limit",
            "1000",
            "-f",
            "matroska",
        ])
        .arg(&temp_video)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(log)
        .spawn()?;
    let mut child = EncoderProcess(child);
    let mut stdin = child.0.stdin.take().ok_or("無法開啟編碼管線")?;
    for a in &audio_streams {
        a.stream.play()?;
    }
    clock.lock().unwrap().start(Instant::now());
    let writer_clock = clock.clone();
    let is_crop=config.crop.is_some();
    let writer_failure = failure.clone();
    let video_writer = thread::spawn(move || -> Result<u64> {
        let mut count = 0_u64;
        let mut output = Vec::new();
        loop {
            let state = writer_clock.lock().unwrap();
            let elapsed = state.elapsed(Instant::now()).unwrap_or_default();
            if state.stopped {
                break;
            }
            let paused = state.paused();
            drop(state);
            if writer_failure.lock().unwrap().is_some() {
                break;
            }
            let target = (elapsed.as_secs_f64() * fps as f64).floor() as u64;
            if paused || count > target {
                thread::sleep(Duration::from_millis(2));
                continue;
            }
            if target.saturating_sub(count) > fps * 2 {
                fail(
                    &writer_failure,
                    "編碼速度持續落後，已停止錄影。請降低解析度或選用硬體編碼。",
                );
                break;
            }
            let pixels = latest.lock().unwrap().clone();
            if let Some(p) = pixels {
                let direct = camera.is_none()
                    && watermark.is_none()
                    && p.width == width
                    && p.height == height;
                if !direct {
                    output.resize(width as usize * height as usize * 4,0u8);
                    if p.width < width || p.height < height {
                        output.fill(0);
                    }
                    let row = p.width.min(width) as usize * 4;
                    for y in 0..p.height.min(height) as usize {
                        output[y * width as usize * 4..y * width as usize * 4 + row]
                            .copy_from_slice(
                                &p.bytes[y * p.width as usize * 4..y * p.width as usize * 4 + row],
                            );
                    }
                    if camera
                        .as_ref()
                        .is_some_and(|c| !c.paint(&mut output, width as usize))
                    {
                        fail(&writer_failure, "攝影機停止傳送畫面，已停止錄影。");
                        break;
                    }
                    if let Some(mark) = &mut watermark {
                        mark.paint(&mut output, width as usize);
                    }
                }
                if let Err(e) = stdin.write_all(if direct { p.bytes.as_slice() } else { &output }) {
                    fail(&writer_failure, format!("影片編碼失敗：{e}"));
                    return Err(e.into());
                }
                count += 1;
                if count == 1 {
                    emit(
                        json!({"event":"ready","pixel":pixel,"gpuCrop":is_crop,"encoder":selected_encoder,"width":out_w,"height":out_h,"fps":fps,"mbps":mbps,"camera":camera.is_some(),"watermark":watermark.is_some()}),
                    );
                }
                if count % fps == 0 {
                    emit(json!({"event":"progress","seconds":count as f64/fps as f64}));
                }
            }
        }
        drop(stdin);
        Ok(count)
    });
    // Commands remain responsive even if the encoder is busy. EOF stops and saves.
    let command_clock = clock.clone();
    let mut last_level=Instant::now();
    loop {
        if failure.lock().unwrap().is_some() || capture.is_finished() {
            break;
        }
        if config.microphone && last_level.elapsed()>=Duration::from_millis(95) {
            level(&meter,false);
            last_level=Instant::now();
        }
        match received.recv_timeout(Duration::from_millis(100)) {
            Ok(line) => {
                let command: serde_json::Value = serde_json::from_str(&line)?;
                let mut state = command_clock.lock().unwrap();
                match command["command"].as_str() {
                    Some("pause") => {
                        state.pause(Instant::now());
                        emit(json!({"event":"paused"}));
                    }
                    Some("resume") => {
                        state.resume(Instant::now());
                        emit(json!({"event":"resumed"}));
                    }
                    Some("stop") => break,
                    _ => {}
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
            Err(mpsc::RecvTimeoutError::Timeout) => {}
        }
    }
    {
        let mut state = clock.lock().unwrap();
        state.pause(Instant::now());
        state.stopped = true;
    }
    let capture_result = capture.stop();
    let mut audio_files = Vec::new();
    for a in audio_streams {
        drop(a.stream);
        audio_files.push(a.writer.join().map_err(|_| "音訊執行緒失敗")??);
    }
    let frames = video_writer.join().map_err(|_| "影片執行緒失敗")??;
    let status = child.0.wait()?;
    if !status.success() || frames == 0 {
        return Err(format!("編碼失敗，記錄與暫存檔位於 {}", work.display()).into());
    }
    let duration = frames as f64 / fps as f64;
    emit(json!({"event":"finalizing"}));
    // Persist enough metadata to recover a recording after an interrupted mux.
    fs::write(
        work.join("audio.json"),
        serde_json::to_vec_pretty(
            &audio_files
                .iter()
                .map(|a| json!({"file":a.path.file_name(),"rate":a.rate,"channels":a.channels}))
                .collect::<Vec<_>>(),
        )?,
    )?;
    let mut mux = command(&config);
    mux.arg("-i").arg(&temp_video);
    for a in &audio_files {
        mux.args([
            "-f",
            "s16le",
            "-ar",
            &a.rate.to_string(),
            "-ac",
            &a.channels.to_string(),
            "-i",
        ])
        .arg(&a.path);
    }
    mux.args(["-map", "0:v:0", "-c:v", "copy"]);
    if !audio_files.is_empty() {
        let inputs: String = (1..=audio_files.len())
            .map(|i| format!("[{i}:a]"))
            .collect();
        mux.args([
            "-filter_complex",
            &format!(
                "{inputs}amix=inputs={}:duration=longest:normalize=0,alimiter=limit=0.95,apad[a]",
                audio_files.len()
            ),
            "-map",
            "[a]",
            "-c:a",
            "aac",
            "-b:a",
            "160k",
        ]);
    }
    if config.format == "mp4" {
        mux.args(["-movflags", "+faststart"]);
        if config.codec == "h265" {
            mux.args(["-tag:v", "hvc1"]);
        }
    }
    let result = mux
        .args([
            "-t",
            &duration.to_string(),
            "-f",
            if config.format == "mp4" {
                "mp4"
            } else {
                "matroska"
            },
        ])
        .arg(&config.output)
        .stdin(Stdio::null())
        .output()?;
    if !result.status.success() {
        return Err(format!(
            "封裝失敗：{}；原始資料保留於 {}",
            String::from_utf8_lossy(&result.stderr),
            work.display()
        )
        .into());
    }
    if let Err(error) = capture_result {
        emit(json!({"event":"warning","message":error.to_string()}));
    }
    if let Some(error) = failure.lock().unwrap().as_ref() {
        emit(json!({"event":"warning","message":error}));
    }
    if let Err(err)=fs::remove_dir_all(&work){eprintln!("Temporary files retained: {err}");}
    emit(
        json!({"event":"finished","seconds":duration,"bytesWritten":fs::metadata(&config.output)?.len()}),
    );
    Ok(())
}
pub fn run() -> Result<()> {
    let args: Vec<_> = std::env::args().collect();
    if args.get(1).map(String::as_str)==Some("--mic-test") {
        let mut line=String::new();
        io::stdin().read_line(&mut line)?;
        return test_mic(&serde_json::from_str::<String>(&line)?);
    }
    if args.get(1).map(String::as_str)==Some("--microphones") {
        let devices:Vec<_>=cpal::default_host().input_devices()?.filter_map(|d|d.name().ok()).collect();
        emit(json!({"devices":devices}));
        return Ok(());
    }
    if args.get(1).map(String::as_str) == Some("--sources") {
        return sources(args.get(2).map(String::as_str).unwrap_or("screen"));
    }
    if args.get(1).map(String::as_str) == Some("--version") {
        emit(json!({"version":env!("CARGO_PKG_VERSION")}));
        return Ok(());
    }
    // Read one line without a persistent BufReader, so the command reader owns
    // all subsequent stdin bytes and does not compete for a held stdin lock.
    let mut line = String::new();
    io::stdin().read_line(&mut line)?;
    let config: Config = serde_json::from_str(&line)?;
    let output = config.output.clone();
    record(config)
        .map_err(|error| format!("{error}\n復原資料位於影片旁：{}", output.display()).into())
}

#[cfg(test)]
mod geometry_tests {
    use super::*;
    #[test]
    fn peak_handles_both_polarities_and_silence(){
        assert_eq!(sample_peak(&[0,0]),0);
        assert_eq!(sample_peak(&[31,-1200,100]),1200);
        assert_eq!(sample_peak(&[i16::MIN,i16::MAX]),32768);
    }
    #[test]
    fn fit_preserves_aspect_and_never_enlarges(){
        assert_eq!(dimensions(3840,2160,1920),(1920,1080));
        assert_eq!(dimensions(2160,3840,1280),(720,1280));
        assert_eq!(dimensions(5120,2880,4096),(4096,2304));
        assert_eq!(dimensions(480,320,1280),(480,320));
    }
    #[test]
    fn prefer_gpu_input_with_compatible_fallback(){
        assert_eq!(profiles("h264_nvenc"),["bgra","yuv420p"]);
        assert_eq!(profiles("hevc_qsv"),["nv12","yuv420p"]);
        assert_eq!(profiles("h264_amf"),["nv12","yuv420p"]);
    }
    #[test]
    fn only_selected_pixels_reach_compositor(){
        let area=Crop{x:8,y:5,width:32,height:32,source_width:40,source_height:40};
        assert!(area.valid(40,40));
        assert!(!area.valid(41,40));
        assert_eq!(area.bounds(),(8,5,40,37));
        assert!(!Crop{x:9,..area}.valid(40,40));
    }
}
