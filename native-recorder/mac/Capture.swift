import Foundation
import AppKit
import AVFoundation
import ScreenCaptureKit
import VideoToolbox
import CoreImage
import Metal

func now() -> Double { CMClockGetTime(CMClockGetHostTimeClock()).seconds }
func send(_ event:String,_ data:[String:Any] = [:]) {
    var body = data
    body["event"] = event
    var line = try! JSONSerialization.data(withJSONObject:body)
    line.append(10)
    FileHandle.standardOutput.write(line)
}
func fail(_ message:String) -> Never { send("error",["message":message]);exit(1) }
struct Camera:Decodable {
    let x,y,width,aspect:Double
}
struct Crop:Decodable {
    let x,y,width,height:Double
    func rect(_ size:CGSize)->CGRect {
        CGRect(x:x*size.width,y:y*size.height,width:width*size.width,height:height*size.height)
            .intersection(CGRect(origin:.zero,size:size))
    }
}
struct Stamp:Decodable {
    struct Texture:Decodable {let w,h:Int;let hex:String}
    let texture:Texture
    let clock:Bool
    let width,mx,my:Double
    let position:String
}
struct Options:Decodable {
    let crop:Crop?
    let maxEdge:Int?
    let requireHardware:Bool?
    let watermark:Stamp?
    let camera:Camera?
    let source,output,ffmpeg,format,codec,quality:String
    let fps:Int
    let mbps:Int?
    let microphone,systemAudio:Bool
    let microphoneName:String?
}
// A desktop-independent window may straddle displays with different Retina
// scales. Use its on-screen frame and the display covering the largest area.
// Never substitute a display capture for a missing window.
func windowDisplay(_ frame:CGRect, _ displays:[CGRect]) -> Int? {
    var best: Int?
    var largest: CGFloat = 0
    for (index,display) in displays.enumerated() {
        let overlap=display.intersection(frame)
        if overlap.isNull || overlap.isEmpty {continue}
        let area=overlap.width*overlap.height
        if area>largest {largest=area;best=index}
    }
    return best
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
    var screen:CVPixelBuffer?
    var overlay:CIImage?
    var cameraTimer:DispatchSourceTimer?
    var cameraRect=CGRect.zero
    var packetWidth=0,packetHeight=0
    var cameraTime=0.0
    var cameraLost=false
    var needsRender=true
    var renderedSecond = -1
    var hasLayers:Bool {o.camera != nil || o.watermark != nil}
    var stampAtlas:CIImage?
    var stampImage:CIImage?
    var stampSecond = -1
    var storageChecks=0
    var freeGB:Double?
    var remainingSeconds:Int?
    lazy var stampDate:DateFormatter={
        let f=DateFormatter()
        f.locale=Locale(identifier:"en_US_POSIX")
        f.dateFormat="yyyy-MM-dd HH:mm:ss"
        return f
    }()
    lazy var context:CIContext={
        let opts:[CIContextOption:Any]=[.cacheIntermediates:false]
        if let device=MTLCreateSystemDefaultDevice(){return CIContext(mtlDevice:device,options:opts)}
        return CIContext(options:opts)
    }()
    func prepareStamp(_ s:Stamp){
        let tex=s.texture
        guard tex.w>0,tex.h>0,tex.w<=4096,tex.h<=2048,tex.w*tex.h<=2097152,tex.hex.utf8.count==tex.w*tex.h*8 else {fail("浮水印大小不正確。")}
        var data=Data(capacity:tex.w*tex.h*4)
        var high:UInt8?
        for code in tex.hex.utf8 {
            let digit:UInt8
            switch code {
            case 48...57: digit=code-48
            case 97...102: digit=code-87
            case 65...70: digit=code-55
            default: fail("浮水印資料不正確。")
            }
            if let a=high {data.append(a*16+digit);high=nil} else {high=digit}
        }
        stampAtlas=CIImage(bitmapData:data,bytesPerRow:tex.w*4,size:CGSize(width:tex.w,height:tex.h),format:.RGBA8,colorSpace:rgb).premultiplyingAlpha()
    }
    func watermarkLayer(_ s:Stamp)->CIImage {
        let date=Date(),second=Int(date.timeIntervalSince1970)
        if let cached=stampImage,!s.clock || stampSecond==second {return cached}
        var layer=stampAtlas!
        if s.clock {
            let atlas=layer
            let bounds=CGRect(x:0,y:0,width:608,height:72)
            layer=CIImage(color:.clear).cropped(to:bounds)
            let digits=Array("0123456789-: ")
            for (i,c) in stampDate.string(from:date).enumerated(){
                guard let j=digits.firstIndex(of:c),c != " " else {continue}
                let tile=atlas.cropped(to:CGRect(x:j*32,y:0,width:32,height:72))
                    .transformed(by:CGAffineTransform(translationX:CGFloat((i-j)*32),y:0))
                layer=tile.composited(over:layer)
            }
        }
        let w=CGFloat(width),h=CGFloat(height)
        let scale=min(w*s.width/layer.extent.width,h/layer.extent.height)
        let dx=w-layer.extent.width*scale,dy=h-layer.extent.height*scale
        let x=s.position.contains("left") ? w*s.mx : s.position.contains("right") ? dx-w*s.mx : dx/2
        let y=s.position.hasPrefix("top") ? dy-h*s.my : s.position.hasPrefix("bottom") ? h*s.my : dy/2
        let placed=layer.transformed(by:CGAffineTransform(scaleX:scale,y:scale))
          .transformed(by:CGAffineTransform(translationX:min(dx,max(0,x)).rounded(),y:min(dy,max(0,y)).rounded()))
        stampImage=placed;stampSecond=second
        return placed
    }
    func checkStorage(){
        guard let attrs=try? FileManager.default.attributesOfFileSystem(forPath:dir.path),
              let available=(attrs[.systemFreeSize] as? NSNumber)?.int64Value else {return}
        freeGB=Double(available/100000000)/10
        // The final remux needs a second copy of the video plus AAC and a reserve.
        let attrsMovie=try? FileManager.default.attributesOfItem(atPath:base+".mov")
        let bytes=(attrsMovie?[.size] as? NSNumber)?.int64Value ?? 0
        let duration=clock==nil ? 0:tick(clock,now(),3)
        let reserve=Int64(536870912)+bytes+Int64(duration*24000)
        let tracks=(o.systemAudio ? 1 : 0)+(o.microphone ? 1 : 0)
        let video=max(Double(rate)*125000.0,duration>=5 ? Double(bytes)/duration : 0.0)
        let working=2.0*video+Double(tracks)*192000.0+(tracks>0 ? 20000.0 : 0.0)
        remainingSeconds=max(0,Int(Double(available-reserve)/(working*1.1)))
        if available<reserve {
            if clock==nil {fail("磁碟可用空間不足，請更換錄影資料夾。")}
            send("warning",["message":"剩餘磁碟空間不足，正在提前結束錄影以保留封裝空間。"])
            stop()
        }
    }
    let rgb=CGColorSpace(name:CGColorSpace.sRGB)!
    func configureCamera(_ c:Camera){
        let w=min(Double(width)*c.width,Double(height)*c.aspect)
        let h=w/c.aspect
        cameraRect=CGRect(x:min(Double(width)-w,c.x*Double(width)).rounded(),
                          y:max(0,Double(height)*(1-c.y)-h).rounded(),width:w,height:h)
        let factor=min(1,960/max(w,h))
        packetWidth=max(2,Int((w*factor).rounded()))
        packetHeight=max(2,Int((h*factor).rounded()))
        send("cameraSize",["width":packetWidth,"height":packetHeight])
    }
    func acceptFrame(_ data:Data){
        guard !stopping,packetWidth>0,data.count==packetWidth*packetHeight*4 else {return}
        let raw=CIImage(bitmapData:data,bytesPerRow:packetWidth*4,size:CGSize(width:packetWidth,height:packetHeight),format:.RGBA8,colorSpace:rgb)
        overlay=raw.premultiplyingAlpha()
            .transformed(by:CGAffineTransform(scaleX:cameraRect.width/CGFloat(packetWidth),y:cameraRect.height/CGFloat(packetHeight)))
            .transformed(by:CGAffineTransform(translationX:cameraRect.minX,y:cameraRect.minY))
        needsRender=true
        cameraTime=now()
        cameraLost=false
    }
    func composite(_ image:CVPixelBuffer)->CVPixelBuffer {
        guard let pool=pixels.pixelBufferPool else {fail("攝影機合成未就緒。")}
        var target:CVPixelBuffer?
        guard CVPixelBufferPoolCreatePixelBuffer(nil,pool,&target)==kCVReturnSuccess,let target=target else {fail("攝影機合成緩衝區不足。")}
        var frame=CIImage(cvPixelBuffer:image)
        if let overlay=overlay {frame=overlay.composited(over:frame)}
        if let s=o.watermark {frame=watermarkLayer(s).composited(over:frame)}
        context.render(frame,to:target,bounds:CGRect(x:0,y:0,width:width,height:height),colorSpace:rgb)
        return target
    }
    // ScreenCaptureKit can stop delivering complete frames on a static slide.
    // Keep only the latest screen and camera; never queue stale webcam frames.
    func scheduleCamera(){
        let t=DispatchSource.makeTimerSource(queue:q)
        t.schedule(deadline:.now(),repeating:.nanoseconds(1_000_000_000/o.fps),leeway:.milliseconds(1))
        t.setEventHandler { [weak self] in
            guard let self, !self.stopping,let image=self.screen,(self.o.camera==nil || self.overlay != nil) else {return}
            let time=now()
            if self.o.camera != nil && time-self.cameraTime>3 && !self.cameraLost && self.clock != nil && tick(self.clock,time,0)>=0 {
                self.cameraLost=true
                send("warning",["message":"攝影機畫面暫停更新，請確認攝影機連線及背景特效。"])
            }
            let second=Int(Date().timeIntervalSince1970)
            guard self.needsRender || (self.o.watermark?.clock==true && second != self.renderedSecond) else {return}
            autoreleasepool {self.video(image,time)}
        }
        cameraTimer=t;t.resume()
    }
    func readPacket()->Data?{
        let size=packetWidth*packetHeight*4
        guard size>0 else {return nil}
        var data=Data(count:size)
        let count=data.withUnsafeMutableBytes { bytes in fread(bytes.baseAddress!,1,size,stdin) }
        return count==size ? data : nil
    }
    func readCommands(){
        while let line=readLine(){
            if line=="frame" {
                guard let data=readPacket() else {break}
                q.sync {self.acceptFrame(data)}
            } else if let obj=try? JSONDecoder().decode([String:String].self,from:Data(line.utf8)),let cmd=obj["command"] {
                q.async {self.command(cmd)}
                if cmd=="stop" {return}
            }
        }
        q.async {self.stop()}
    }
    var stopping=false
    var width=0,height=0,rate=0,originalWidth=0,originalHeight=0
    var timer:DispatchSourceTimer?
    var videoName:String {o.codec=="h265" ? "HEVC" : "H.264"}
    init(_ options:Options){
        o=options
        dir=URL(fileURLWithPath:o.output).deletingLastPathComponent().appendingPathComponent(".rec-"+UUID().uuidString)
        super.init()
    }
    func dimensions(_ w:Int,_ h:Int) {
        let scale=min(1.0,Double(o.maxEdge ?? 4096)/Double(max(w,h)))
        width=max(2,Int(Double(w)*scale)/2*2)
        height=max(2,Int(Double(h)*scale)/2*2)
        rate=o.mbps ?? (o.quality=="high" ? 8 : o.quality=="small" ? 2 : 4)
    }
    func setup(_ w:Int,_ h:Int) throws {
        dimensions(w,h)
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        checkStorage()
        if let s=o.watermark {prepareStamp(s)}
        writer=try AVAssetWriter(outputURL:URL(fileURLWithPath:base+".mov"),fileType:.mov)
        let codec:AVVideoCodecType=o.codec=="h265" ? .hevc : .h264
        let settings:[String:Any]=[AVVideoCodecKey:codec,AVVideoWidthKey:width,AVVideoHeightKey:height,
            AVVideoEncoderSpecificationKey:[kVTVideoEncoderSpecification_EnableHardwareAcceleratedVideoEncoder as String:true,
                kVTVideoEncoderSpecification_RequireHardwareAcceleratedVideoEncoder as String:o.requireHardware ?? false],
            AVVideoCompressionPropertiesKey:[AVVideoAverageBitRateKey:rate*1000000,AVVideoExpectedSourceFrameRateKey:o.fps,
            AVVideoMaxKeyFrameIntervalDurationKey:2,AVVideoAllowFrameReorderingKey:false]]
        input=AVAssetWriterInput(mediaType:.video,outputSettings:settings)
        input.expectsMediaDataInRealTime=true
        let attrs:[String:Any]=[kCVPixelBufferPixelFormatTypeKey as String:kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String:width,kCVPixelBufferHeightKey as String:height,
            kCVPixelBufferIOSurfacePropertiesKey as String:[String:Any]()]
        pixels=AVAssetWriterInputPixelBufferAdaptor(assetWriterInput:input,sourcePixelBufferAttributes:hasLayers ? attrs : nil)
        guard writer.canAdd(input) else {fail("此 Mac 無法使用所選編碼，請改用 H.264 或自動編碼。")}
        writer.add(input)
        guard writer.startWriting() else {fail(writer.error?.localizedDescription ?? "無法初始化影像編碼。")}
        writer.startSession(atSourceTime:.zero)
        if let c=o.camera {configureCamera(c)}
    }
    var testing=false
    var meterTime=0.0
    var receivedAudio=Set<Int32>()
    var warnedAudio=Set<Int32>()
    func warnAudio(_ id:Int32){
        if warnedAudio.insert(id).inserted {
            send("warning",["message":id==0 ? "系統音訊未收到資料。":"麥克風未收到資料。"])
        }
    }
    var peak:Float=0
    func startMic() throws {
            let id=o.microphoneName ?? ""
            guard let device=id.isEmpty ? AVCaptureDevice.default(for:.audio) : AVCaptureDevice.devices(for:.audio).first(where:{$0.uniqueID==id})
            else {fail("找不到指定的麥克風，請重新整理裝置並選擇。")}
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
            if !session.isRunning {fail("麥克風啟動失敗。")}
    }
    func start(inspect:Bool=false) async throws {
        let content=try await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:true)
        let filter:SCContentFilter
        let size:CGSize
        let factor:CGFloat
        if let d=content.displays.first(where:{"monitor:"+String($0.displayID)==o.source}) {
            filter=SCContentFilter(display:d,excludingWindows:[])
            size=filter.contentRect.size
            factor=CGFloat(filter.pointPixelScale)
        } else if o.source.hasPrefix("window:") {
            guard let w=content.windows.first(where:{"window:"+String($0.windowID)==o.source}),
                  let index=windowDisplay(w.frame,content.displays.map{$0.frame})
            else {fail("選取的視窗已關閉或不在畫面上。請顯示視窗後重新選擇。")}
            size=w.frame.size
            let display=SCContentFilter(display:content.displays[index],excludingWindows:[])
            factor=CGFloat(display.pointPixelScale)
            filter=SCContentFilter(desktopIndependentWindow:w)
        } else {fail("選擇的螢幕或視窗已不存在，請重新選擇。")}
        let cfg=SCStreamConfiguration()
        let area=o.crop?.rect(size) ?? CGRect(origin:.zero,size:size)
        guard [size.width,size.height,area.width,area.height].allSatisfy({
            let pixels=$0*factor
            return pixels.isFinite && pixels>0 && pixels<CGFloat(Int32.max)
        }) else {fail("視窗尺寸無效。請顯示視窗後重新選擇。")}
        originalWidth=Int(size.width*factor)
        originalHeight=Int(size.height*factor)
        let w=Int(area.width*factor),h=Int(area.height*factor)
        guard w>=16,h>=16 else {fail("錄影範圍太小，請重新框選。")}
        if o.crop != nil {cfg.sourceRect=area}
        if inspect {
            dimensions(w,h)
            send("plan",["originalWidth":originalWidth,"originalHeight":originalHeight,
                "areaWidth":w,"areaHeight":h,"width":width,"height":height,"rate":rate])
            return
        }
        try setup(w,h)
        cfg.width=width;cfg.height=height;cfg.showsCursor=true
        cfg.pixelFormat=kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
        cfg.minimumFrameInterval=CMTime(value:1,timescale:Int32(o.fps))
        cfg.queueDepth=width*height>4000000 ? 3 : 4
        cfg.capturesAudio=o.systemAudio;cfg.sampleRate=48000;cfg.channelCount=2
        let sc=SCStream(filter:filter,configuration:cfg,delegate:self)
        stream=sc
        try sc.addStreamOutput(self,type:.screen,sampleHandlerQueue:q)
        if o.systemAudio {try sc.addStreamOutput(self,type:.audio,sampleHandlerQueue:q)}
        if o.microphone {try startMic()}
        try await sc.startCapture()
        q.async {
            if self.hasLayers {self.scheduleCamera()}
            let t=DispatchSource.makeTimerSource(queue:self.q)
            t.schedule(deadline:.now()+1,repeating:1)
            t.setEventHandler {
                if self.stopping {return}
                if self.clock != nil {
                    self.storageChecks+=1
                    if self.storageChecks%5==0 {self.checkStorage()}
                    if self.stopping {return}
                    let seconds=tick(self.clock,now(),3)
                if seconds >= 5 {
                    if self.o.systemAudio && !self.receivedAudio.contains(0) {self.warnAudio(0)}
                    if self.o.microphone && !self.receivedAudio.contains(1) {self.warnAudio(1)}
                }
                var progress:[String:Any]=["seconds":seconds]
                    if let gb=self.freeGB {progress["freeGB"]=gb}
                    if let remaining=self.remainingSeconds {progress["remainingSeconds"]=remaining}
                    send("progress",progress)
                }
            }
            self.timer=t;t.resume()
            self.q.asyncAfter(deadline:.now()+12){if self.clock==nil && self.o.camera != nil && self.overlay==nil {fail("尚未收到攝影機畫面，請確認預覽與相機權限。")}
                if self.clock==nil {fail("未收到有效畫面，請檢查螢幕錄製權限。")}}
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
        if hasLayers {screen=image;needsRender=true;return}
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
        let output=hasLayers ? composite(image) : image
        guard pixels.append(output,withPresentationTime:CMTime(seconds:pts,preferredTimescale:1000000)) else {
            fail(writer.error?.localizedDescription ?? "無法寫入畫面。")
        }
        last=output;lastPTS=pts;needsRender=false;renderedSecond=stampSecond
        if first {send("ready",["originalWidth":originalWidth,"originalHeight":originalHeight,"width":width,"height":height,"fps":o.fps,"mbps":rate,"encoder":"VideoToolbox "+videoName,"camera":o.camera != nil,"watermark":o.watermark != nil])}
    }
    func captureOutput(_ output:AVCaptureOutput,didOutput b:CMSampleBuffer,from connection:AVCaptureConnection){
        if testing {audio(b,1,0);return}
        guard let sync=mic?.masterClock else {return}
        audio(b,1,CMSyncConvertTime(b.presentationTimeStamp,from:sync,to:CMClockGetHostTimeClock()).seconds)
    }
    func audio(_ b:CMSampleBuffer,_ id:Int32,_ t:Double){
        guard !stopping,(testing || clock != nil),b.isValid else {return}
        guard let desc=b.formatDescription,let fmt=CMAudioFormatDescriptionGetStreamBasicDescription(desc)?.pointee,
              fmt.mSampleRate==48000,fmt.mBitsPerChannel==32,fmt.mFormatFlags & kAudioFormatFlagIsFloat != 0,
              (1...2).contains(fmt.mChannelsPerFrame) else {
            if testing {fail("音訊格式不相容，請檢查 Mac 音訊裝置。")}
            warnAudio(id)
            return
        }
        let list=AudioBufferList.allocate(maximumBuffers:2)
        defer {free(list.unsafeMutablePointer)}
        var block:CMBlockBuffer?
        let code=CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(b,bufferListSizeNeededOut:nil,bufferListOut:list.unsafeMutablePointer,
            bufferListSize:AudioBufferList.sizeInBytes(maximumBuffers:2),blockBufferAllocator:nil,blockBufferMemoryAllocator:nil,flags:0,blockBufferOut:&block)
        let n=b.numSamples
        guard code==0,list.count>0,n>0 else {return}
        let stride=Int32(list[0].mNumberChannels)
        guard list.allSatisfy({$0.mData != nil && Int($0.mDataByteSize)>=n*Int(stride)*4}) else {return}
        receivedAudio.insert(id)
        let left=list[0].mData!.assumingMemoryBound(to:Float.self)
        let right=list.count==2 ? list[1].mData!.assumingMemoryBound(to:Float.self) : left.advanced(by:Int(stride)-1)
        if id==1 {
            withExtendedLifetime(block){
                for i in 0..<n {peak=max(peak,abs(left[i*Int(stride)]))}
            }
            let time=now()
            if time-meterTime>=0.1 {
                send("micLevel",["peak":min(1,peak),"test":testing])
                peak=0;meterTime=time
            }
            if testing {return}
        }
        let result=withExtendedLifetime(block){sound(clock,id,t,left,right,stride,Int32(n))}
        if result != 0 {fail("無法寫入音訊，請檢查磁碟空間與音訊裝置。")}
    }
    func command(_ name:String){
        if stopping {return}
        if name=="stop" {stop();return}
        guard clock != nil else {return}
        if name=="pause" || name=="resume" {
            needsRender=true
            _=tick(clock,now(),name=="pause" ? 1:2)
            send(name=="pause" ? "paused":"resumed")
        }
    }
    func stop(_ forced:Double?=nil){
        guard !stopping else {return}
        stopping=true;timer?.cancel();cameraTimer?.cancel()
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
        let displays=[CGRect(x:-1200,y:0,width:1200,height:900),CGRect(x:0,y:0,width:1440,height:900)]
        precondition(windowDisplay(CGRect(x:-700,y:0,width:800,height:600),displays)==0)
        precondition(windowDisplay(CGRect(x:-100,y:0,width:800,height:600),displays)==1)
        precondition(windowDisplay(CGRect(x:1600,y:0,width:200,height:100),displays)==nil)
        dimensions(1537,845)
        precondition(width==1536 && height==844)
        let probe=Crop(x:0.25,y:0.25,width:0.5,height:0.5).rect(CGSize(width:1920,height:1080))
        precondition(probe==CGRect(x:480,y:270,width:960,height:540))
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
            if o.camera != nil && (i==0 || i==50) {
                guard readLine()=="frame",let frame=readPacket() else {fail("camera packet")}
                acceptFrame(frame)
            }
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
    func add(_ id:String,_ name:String,_ filter:SCContentFilter,windowSize:CGSize?=nil) async {
        var row=["id":id,"name":name,"thumbnail":""]
        let size=windowSize ?? filter.contentRect.size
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
            await add("window:\(w.windowID)",title.isEmpty ? "視窗 \(w.windowID)" : title,SCContentFilter(desktopIndependentWindow:w),windowSize:w.frame.size)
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
        if CommandLine.arguments.contains("--mics") {
            send("devices",["devices":AVCaptureDevice.devices(for:.audio).map{["id":$0.uniqueID,"name":$0.localizedName]}])
            return
        }
        guard let line=readLine() else {exit(1)}
        do {
            let capture=Capture(try JSONDecoder().decode(Options.self,from:Data(line.utf8)))
            if CommandLine.arguments.contains("--inspect") {try await capture.start(inspect:true);return}
            if CommandLine.arguments.contains("--mic-test") {
                capture.testing=true
                try capture.startMic()
                try await Task.sleep(nanoseconds:5_000_000_000)
                capture.mic?.stopRunning()
                return
            }
            if CommandLine.arguments.contains("--self-test") {try capture.fixture()}
            else {
                try await capture.start()
                DispatchQueue.global().async {capture.readCommands()}
            }
            while true {try await Task.sleep(nanoseconds:1_000_000_000)}
        } catch {fail(error.localizedDescription)}
    }
}
