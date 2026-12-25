//! All callbacks are serialized on the Mac capture queue. Times use host-clock seconds.
use std::{ffi::{CStr,c_char},io::{BufWriter,Write},fs::File,process::Command};
const RATE:f64=48000.;
#[derive(Default)]
struct Clock { start:f64, paused:f64, hold:Option<f64>, gate:f64 }
impl Clock {
    fn elapsed(&self,t:f64)->f64 { (self.hold.unwrap_or(t)-self.start-self.paused).max(0.) }
    fn flip(&mut self,t:f64,pause:bool){
        if pause {self.hold.get_or_insert(t);}
        else if let Some(h)=self.hold.take(){self.paused+=t-h;self.gate=t;}
    }
    fn pts(&self,t:f64)->f64 {
        if self.hold.is_some() || !t.is_finite() || t<self.gate {-1.} else {self.elapsed(t)}
    }
}
// Anchor packets to their PTS, ignore sub-block jitter, correct drift with
// a distributed resample. Preserve true gaps and discard duplicated samples.
fn align(cursor:i64,target:i64,n:usize)->(usize,usize,usize){
    let d=target-cursor;
    if d.abs()<=48 {(0,0,n)}
    else if d.abs()<480 {
        let step=(n as i64/200).max(1);
        (0,0,(n as i64+d.clamp(-step,step)) as usize)
    } else {
        let skip=((-d).max(0) as usize).min(n);
        (d.max(0) as usize,skip,n-skip)
    }
}
struct Track {file:BufWriter<File>, cursor:i64, scratch:Vec<u8>}
struct Core {clock:Clock,tracks:[Option<Track>;2],base:String}
#[no_mangle]
unsafe extern "C" fn begin_core(base:*const c_char,mask:i32,start:f64)->*mut Core{
    let base=CStr::from_ptr(base).to_string_lossy().into_owned();
    let mut tracks=[None,None];
    for i in 0..2 {
        if mask & (1<<i)!=0{
            let Ok(file)=File::create(format!("{base}.{i}")) else{return std::ptr::null_mut()};
            tracks[i]=Some(Track{file:BufWriter::new(file),cursor:0,scratch:Vec::with_capacity(8192)});
        }
    }
    Box::into_raw(Box::new(Core{clock:Clock{start,gate:start,..Default::default()},tracks,base}))
}
#[no_mangle]
extern "C" fn tick(c:&mut Core,t:f64,op:i32)->f64{
    if op==1 || op==2 {c.clock.flip(t,op==1);}
    if op==0 {c.clock.pts(t)} else {c.clock.elapsed(t)}
}
#[no_mangle]
unsafe extern "C" fn sound(c:&mut Core,id:i32,t:f64,l:*const f32,r:*const f32,stride:i32,n:i32)->i32{
    let pts=c.clock.pts(t);
    if pts<0. {return 0}
    let Some(Some(track))=c.tracks.get_mut(id as usize) else{return -1};
    if n<=0 || n>96000 || !(1..=2).contains(&stride) || l.is_null() || r.is_null(){return -1}
    let n=n as usize;
    let (gap,skip,len)=align(track.cursor,(pts*RATE).round() as i64,n);
    if gap>48000*60 {return -1}
    let data=&mut track.scratch;
    data.clear();
    if gap>0 {
        let zeros=[0u8;8192];
        let mut left=gap*4;
        while left>0{
            let len=left.min(zeros.len());
            if track.file.write_all(&zeros[..len]).is_err(){return -1}
            left-=len;
        }
    }
    for i in 0..len{
        let x=skip as f64+(i*(n-skip)) as f64/len as f64;
        let j=x as usize;
        let a=(x-j as f64) as f32;
        for ptr in [l,r]{
            let v=*ptr.add(j*stride as usize);
            let w=*ptr.add((j+1).min(n-1)*stride as usize);
            data.extend_from_slice(&(((v+(w-v)*a)*32767.) as i16).to_le_bytes());
        }
    }
    if track.file.write_all(data).is_err(){return -1}
    track.cursor+=(gap+len) as i64;
    0
}
#[no_mangle]
unsafe extern "C" fn finish_core(ptr:*mut Core,ff:*const c_char,out:*const c_char,seconds:f64,mkv:i32)->i32{
    let mut c=Box::from_raw(ptr);
    let mut cmd=Command::new(CStr::from_ptr(ff).to_string_lossy().as_ref());
    cmd.args(["-nostdin","-v","error","-y","-i",&format!("{}.mov",c.base)]);
    let mut count=0;
    for (i,track) in c.tracks.iter_mut().enumerate(){
        if let Some(tr)=track {
            if tr.file.flush().is_err(){return -1}
            if tr.cursor==0 {eprintln!("Audio source {i} supplied no samples");continue}
            cmd.args(["-f","s16le","-ar","48000","-ac","2","-i",&format!("{}.{i}",c.base)]);
            count+=1;
        }
    }
    cmd.args(["-map","0:v:0","-c:v","copy"]);
    if count==2 {
        cmd.args(["-filter_complex","[1:a][2:a]amix=inputs=2:normalize=0,alimiter=limit=0.97:latency=1,apad[a]","-map","[a]"]);
    } else if count==1 {cmd.args(["-map","1:a","-af","apad"]);}
    if count>0 {cmd.args(["-c:a","aac","-b:a","160k"]);}
    cmd.args(["-t",&format!("{seconds:.6}"),"-f",if mkv!=0 {"matroska"} else {"mp4"}]);
    cmd.arg(CStr::from_ptr(out).to_string_lossy().as_ref());
    if !cmd.status().is_ok_and(|s|s.success()){return -1}
    c.tracks.iter().flatten().count() as i32-count
}
#[test] fn pause_gate(){
    let mut c=Clock{start:10.,gate:10.,..Default::default()};
    for i in 0..100 {let t=11.+i as f64*3.;c.flip(t,true);assert_eq!(c.pts(t+1.),-1.);c.flip(t+2.,false);assert_eq!(c.pts(t+1.99),-1.);assert_eq!(c.pts(t+2.),i as f64+1.);}
}
#[test] fn two_hours(){
    for skew in [-0.0003,0.0003]{
        let mut cursor=0;
        for i in 0..720000 {
            let target=(i as f64*480.*(1.+skew)).round() as i64;
            let (gap,_,len)=align(cursor,target,480);
            assert_eq!(gap,0);
            assert!((cursor-target).abs()<60);
            cursor+=len as i64;
        }
    }
    assert_eq!(align(960,0,480),(0,480,0));
    assert_eq!(align(0,960,480),(960,0,480));
}
