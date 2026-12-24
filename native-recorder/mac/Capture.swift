import Foundation
import AppKit
import AVFoundation
import ScreenCaptureKit
import VideoToolbox

func now() -> Double { CMClockGetTime(CMClockGetHostTimeClock()).seconds }
func send(_ event:String,_ data:[String:Any] = [:]) {
    var body = data
    body["event"] = event
    var line = try! JSONSerialization.data(withJSONObject:body)
    line.append(10)
    FileHandle.standardOutput.write(line)
}
func fail(_ message:String) -> Never { send("error",["message":message]);exit(1) }
struct Options:Decodable {
    let source,output,ffmpeg,format,codec,quality:String
    let fps:Int
    let mbps:Int?
    let microphone,systemAudio:Bool
}
final class Capture:NSObject,SCStreamOutput,SCStreamDelegate,AVCaptureAudioDataOutputSampleBufferDelegate {
    let q=DispatchQueue(label:"tw.shuwen.capture")
    let o:Options
    let dir:URL
    var base:String {dir.appendingPathComponent("capture").path}
    var stream:SCStream?
    var mic:AVCaptureSession?
    var writer:AVAssetWriter!
    var input:AVAssetWriterInput!
    var pixels:AVAssetWriterInputPixelBufferAdaptor!
    var clock:UnsafeMutableRawPointer!
    var last:CVPixelBuffer?
    var lastPTS = -1.0
    var stopping=false
    var width=0,height=0,rate=0
    var timer:DispatchSourceTimer?
    var videoName:String {o.codec=="h265" ? "HEVC" : "H.264"}
    init(_ options:Options){
        o=options
        dir=URL(fileURLWithPath:o.output).deletingLastPathComponent().appendingPathComponent(".rec-"+UUID().uuidString)
        super.init()
    }
    func setup(_ w:Int,_ h:Int) throws {
        let scale=min(1.0,4096.0/Double(max(w,h)))
        width=max(2,Int(Double(w)*scale)/2*2)
        height=max(2,Int(Double(h)*scale)/2*2)
        rate=o.mbps ?? min(50,max(2,Int(Double(width*height*o.fps)*(o.quality=="high" ? 0.24 : o.quality=="small" ? 0.07 : 0.14)/1000000)))
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        writer=try AVAssetWriter(outputURL:URL(fileURLWithPath:base+".mov"),fileType:.mov)
        let codec:AVVideoCodecType=o.codec=="h265" ? .hevc : .h264
        let settings:[String:Any]=[AVVideoCodecKey:codec,AVVideoWidthKey:width,AVVideoHeightKey:height,
            AVVideoEncoderSpecificationKey:[kVTVideoEncoderSpecification_EnableHardwareAcceleratedVideoEncoder as String:true],
            AVVideoCompressionPropertiesKey:[AVVideoAverageBitRateKey:rate*1000000,AVVideoExpectedSourceFrameRateKey:o.fps,
            AVVideoMaxKeyFrameIntervalDurationKey:2,AVVideoAllowFrameReorderingKey:false]]
        input=AVAssetWriterInput(mediaType:.video,outputSettings:settings)
        input.expectsMediaDataInRealTime=true
        pixels=AVAssetWriterInputPixelBufferAdaptor(assetWriterInput:input,sourcePixelBufferAttributes:nil)
        guard writer.canAdd(input) else {fail("此 Mac 無法使用所選編碼，請改用 H.264 或相容模式。")}
        writer.add(input)
        guard writer.startWriting() else {fail(writer.error?.localizedDescription ?? "無法初始化影像編碼。")}
        writer.startSession(atSourceTime:.zero)
    }
    func start() async throws {
        let content=try await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:true)
        let filter:SCContentFilter
        if let d=content.displays.first(where:{"monitor:"+String($0.displayID)==o.source}) {
            filter=SCContentFilter(display:d,excludingWindows:[])
        } else if let w=content.windows.first(where:{"window:"+String($0.windowID)==o.source}) {
            filter=SCContentFilter(desktopIndependentWindow:w)
        } else {fail("選擇的螢幕或視窗已不存在，請重新選擇。")}
        let factor=CGFloat(filter.pointPixelScale)
        try setup(Int(filter.contentRect.width*factor),Int(filter.contentRect.height*factor))
        let cfg=SCStreamConfiguration()
        cfg.width=width;cfg.height=height;cfg.showsCursor=true
        cfg.pixelFormat=kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
        cfg.minimumFrameInterval=CMTime(value:1,timescale:Int32(o.fps))
        cfg.queueDepth=5
        cfg.capturesAudio=o.systemAudio;cfg.sampleRate=48000;cfg.channelCount=2
        let sc=SCStream(filter:filter,configuration:cfg,delegate:self)
        stream=sc
        try sc.addStreamOutput(self,type:.screen,sampleHandlerQueue:q)
        if o.systemAudio {try sc.addStreamOutput(self,type:.audio,sampleHandlerQueue:q)}
        if o.microphone {
            guard let device=AVCaptureDevice.default(for:.audio) else {fail("找不到預設麥克風。")}
            let session=AVCaptureSession()
            let source=try AVCaptureDeviceInput(device:device)
            let sink=AVCaptureAudioDataOutput()
            guard session.canAddInput(source) else {fail("麥克風輸入無法使用。")}
            session.addInput(source)
            guard session.canAddOutput(sink) else {fail("無法接收麥克風音訊。")}
            session.addOutput(sink)
            sink.audioSettings=[AVFormatIDKey:kAudioFormatLinearPCM,AVSampleRateKey:48000,AVNumberOfChannelsKey:1,
                AVLinearPCMBitDepthKey:32,AVLinearPCMIsFloatKey:true,AVLinearPCMIsBigEndianKey:false,AVLinearPCMIsNonInterleaved:false]
            sink.setSampleBufferDelegate(self,queue:q)
            mic=session
            session.startRunning()
        }
        try await sc.startCapture()
        q.async {
            let t=DispatchSource.makeTimerSource(queue:self.q)
            t.schedule(deadline:.now()+1,repeating:1)
            t.setEventHandler {
                if self.stopping {return}
                if self.clock != nil {send("progress",["seconds":tick(self.clock,now(),3)])}
            }
            self.timer=t;t.resume()
            self.q.asyncAfter(deadline:.now()+12){if self.clock==nil {fail("未收到有效畫面，請檢查螢幕錄製權限。")}}
        }
    }
    func stream(_ stream:SCStream,didStopWithError error:Error){
        q.async {if !self.stopping {send("warning",["message":error.localizedDescription]);self.stop()}}
    }
    func stream(_ stream:SCStream,didOutputSampleBuffer b:CMSampleBuffer,of type:SCStreamOutputType){
        guard !stopping,b.isValid else {return}
        let t=b.presentationTimeStamp.seconds
        if type == .audio {audio(b,0,t);return}
        guard type == .screen,let image=b.imageBuffer,t.isFinite else {return}
        if let info=CMSampleBufferGetSampleAttachmentsArray(b,createIfNecessary:false) as? [[SCStreamFrameInfo:Any]],
           let status=info.first?[.status] as? Int,status != SCFrameStatus.complete.rawValue {return}
        video(image,t)
    }
    func video(_ image:CVPixelBuffer,_ t:Double){
        let first=clock==nil
        if first {
            clock=begin_core(base,(o.systemAudio ? 1:0)+(o.microphone ? 2:0),t)
            if clock==nil {fail("無法建立音訊暫存檔。")}
        }
        let pts=tick(clock,t,0)
        if writer.status == .failed {fail(writer.error?.localizedDescription ?? "影像編碼失敗。")}
        guard pts>lastPTS,pts>=0 else {return}
        if !input.isReadyForMoreMediaData && !first {return}
        guard pixels.append(image,withPresentationTime:CMTime(seconds:pts,preferredTimescale:1000000)) else {
            fail(writer.error?.localizedDescription ?? "無法寫入畫面。")
        }
        last=image;lastPTS=pts
        if first {send("ready",["width":width,"height":height,"fps":o.fps,"mbps":rate,"encoder":"VideoToolbox "+videoName])}
    }
    func captureOutput(_ output:AVCaptureOutput,didOutput b:CMSampleBuffer,from connection:AVCaptureConnection){
        guard let sync=mic?.masterClock else {return}
        audio(b,1,CMSyncConvertTime(b.presentationTimeStamp,from:sync,to:CMClockGetHostTimeClock()).seconds)
    }
    func audio(_ b:CMSampleBuffer,_ id:Int32,_ t:Double){
        guard !stopping,clock != nil,b.isValid else {return}
        guard let desc=b.formatDescription,let fmt=CMAudioFormatDescriptionGetStreamBasicDescription(desc)?.pointee,
              fmt.mSampleRate==48000,fmt.mBitsPerChannel==32,fmt.mFormatFlags & kAudioFormatFlagIsFloat != 0,
              (1...2).contains(fmt.mChannelsPerFrame) else {fail("音訊格式不相容，請改用相容模式。")}
        let list=AudioBufferList.allocate(maximumBuffers:2)
        defer {free(list.unsafeMutablePointer)}
        var block:CMBlockBuffer?
        let code=CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(b,bufferListSizeNeededOut:nil,bufferListOut:list.unsafeMutablePointer,
            bufferListSize:AudioBufferList.sizeInBytes(maximumBuffers:2),blockBufferAllocator:nil,blockBufferMemoryAllocator:nil,flags:0,blockBufferOut:&block)
        let n=b.numSamples
        guard code==0,list.count>0,n>0 else {return}
        let stride=Int32(list[0].mNumberChannels)
        guard list.allSatisfy({$0.mData != nil && Int($0.mDataByteSize)>=n*Int(stride)*4}) else {return}
        let left=list[0].mData!.assumingMemoryBound(to:Float.self)
        let right=list.count==2 ? list[1].mData!.assumingMemoryBound(to:Float.self) : left.advanced(by:Int(stride)-1)
        let result=withExtendedLifetime(block){sound(clock,id,t,left,right,stride,Int32(n))}
        if result != 0 {fail("無法寫入音訊，請檢查磁碟空間與音訊裝置。")}
    }
    func command(_ name:String){
        if stopping {return}
        if name=="stop" {stop();return}
        guard clock != nil else {return}
        if name=="pause" || name=="resume" {
            _=tick(clock,now(),name=="pause" ? 1:2)
            send(name=="pause" ? "paused":"resumed")
        }
    }
    func stop(_ forced:Double?=nil){
        guard !stopping else {return}
        stopping=true;timer?.cancel()
        guard clock != nil else {fail("尚未收到螢幕畫面。")}
        send("finalizing")
        let end=max(forced ?? tick(clock,now(),3),lastPTS+1/Double(o.fps))
        let duration=CMTime(seconds:end,preferredTimescale:1000000)
        stream?.stopCapture(completionHandler:{_ in })
        if let session=mic {DispatchQueue.global().async {session.stopRunning()}}
        if let image=last,end-lastPTS>0.1,input.isReadyForMoreMediaData {
            _=pixels.append(image,withPresentationTime:CMTime(seconds:end-1/Double(o.fps),preferredTimescale:1000000))
        }
        writer.endSession(atSourceTime:duration)
        input.markAsFinished()
        writer.finishWriting {
            guard self.writer.status == .completed else {fail(self.writer.error?.localizedDescription ?? "無法儲存影片。")}
            let missing=finish_core(self.clock,self.o.ffmpeg,self.o.output,end,self.o.format=="mkv" ? 1:0)
            if missing<0 {fail("封裝失敗，已保留暫存資料於 "+self.dir.path)}
            if missing>0 {send("warning",["message":"部分音源沒有傳入資料，請確認麥克風與系統音訊權限。"])}
            try? FileManager.default.removeItem(at:self.dir)
            send("finished",["seconds":end])
            exit(0)
        }
    }
    // Exercise the actual encoder, Rust timebase and final mux without TCC access.
    func fixture() throws {
        try setup(320,180)
        var buffer:CVPixelBuffer?
        guard CVPixelBufferCreate(nil,320,180,kCVPixelFormatType_32BGRA,nil,&buffer)==0,let b=buffer else {fail("fixture")}
        CVPixelBufferLockBaseAddress(b,[])
        memset(CVPixelBufferGetBaseAddress(b),120,CVPixelBufferGetDataSize(b))
        CVPixelBufferUnlockBaseAddress(b,[])
        let silence=[Float](repeating:0,count:480)
        for i in 0..<100 {
            if i==50 {_=tick(clock,10.5,1);_=tick(clock,12.5,2)}
            let t=10+Double(i)/100+(i>=50 ? 2:0)
            if i%5==0 {
                while !input.isReadyForMoreMediaData && writer.status == .writing {usleep(2000)}
                video(b,t)
            }
            for id:Int32 in [0,1] {
                if sound(clock,id,t,silence,silence,1,480) != 0 {fail("test audio")}
            }
        }
        stop(1)
    }
}
// Use the same identifiers and filters as Capture.start when Chromium cannot enumerate.
func nativeSources(_ kind:String) async throws {
    let content=try await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:true)
    var rows=[[String:String]]()
    let deadline=now()+6
    func add(_ id:String,_ name:String,_ filter:SCContentFilter) async {
        var row=["id":id,"name":name,"thumbnail":""]
        let size=filter.contentRect.size
        if size.width>0 && size.height>0 && now()<deadline {
            let cfg=SCStreamConfiguration()
            let scale=min(400/size.width,250/size.height)
            cfg.width=max(2,Int(size.width*scale))
            cfg.height=max(2,Int(size.height*scale))
            cfg.showsCursor=false
            if let image=try? await SCScreenshotManager.captureImage(contentFilter:filter,configuration:cfg),
               let jpeg=NSBitmapImageRep(cgImage:image).representation(using:.jpeg,properties:[.compressionFactor:0.72]){
                row["thumbnail"]="data:image/jpeg;base64,"+jpeg.base64EncodedString()
            }
        }
        rows.append(row)
    }
    if kind=="screen" {
        for d in content.displays {
            await add("monitor:\(d.displayID)","螢幕 \(d.displayID) · \(d.width) × \(d.height)",SCContentFilter(display:d,excludingWindows:[]))
        }
    } else {
        for w in content.windows where w.windowLayer==0 && w.frame.width>1 && w.frame.height>1 {
            let title=[w.owningApplication?.applicationName,w.title].compactMap{$0}.filter{!$0.isEmpty}.joined(separator:" · ")
            await add("window:\(w.windowID)",title.isEmpty ? "視窗 \(w.windowID)" : title,SCContentFilter(desktopIndependentWindow:w))
        }
    }
    send("sources",["sources":rows])
}
@main struct Recorder {
    static func main() async {
        if CommandLine.arguments.count==3 && CommandLine.arguments[1]=="--sources" {
            do {try await nativeSources(CommandLine.arguments[2]);return}
            catch {fail(error.localizedDescription)}
        }
        guard let line=readLine() else {exit(1)}
        do {
            let capture=Capture(try JSONDecoder().decode(Options.self,from:Data(line.utf8)))
            if CommandLine.arguments.contains("--self-test") {try capture.fixture()}
            else {
                try await capture.start()
                DispatchQueue.global().async {
                    while let s=readLine(){
                        guard let obj=try? JSONDecoder().decode([String:String].self,from:Data(s.utf8)),let cmd=obj["command"] else {continue}
                        capture.q.async {capture.command(cmd)}
                    }
                    capture.q.async {capture.stop()}
                }
            }
            while true {try await Task.sleep(nanoseconds:1_000_000_000)}
        } catch {fail(error.localizedDescription)}
    }
}
