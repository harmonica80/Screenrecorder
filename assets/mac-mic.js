// Input 0 is always the selected microphone. Input 1 is optional system audio.
// The recording destination is never connected to the speakers.
class MacMic extends AudioWorkletProcessor {
  constructor(){super();this.peak=0;this.frames=0}
  process([mic,system],[out]){
    const frames=out[0].length;
    for(let i=0;i<frames;i++){
      const voice=mic[0]?.[i] || 0;
      this.peak=Math.max(this.peak,Math.abs(voice));
      for(let ch=0;ch<out.length;ch++){
        const mix=voice+((system[ch] || system[0])?.[i] || 0);
        out[ch][i]=Math.max(-1,Math.min(1,mix));
      }
    }
    if(mic.length && (this.frames+=frames)>=2400){
      this.port.postMessage(this.peak);
      this.peak=0;this.frames=0;
    }
    return true;
  }
}
registerProcessor('mac-mic',MacMic);
