// Classic worker: MediaPipe's WASM loader uses importScripts.
let segmenter,guideCtx;
self.onmessage=async ({data:{frame,fast}})=>{
  try {
    if(!segmenter){
      const base=new URL('./person-model/',self.location.href).href;
      const vision=await import(base+'vision_bundle.mjs');
      const files=await vision.FilesetResolver.forVisionTasks(base+'wasm');
      segmenter=await vision.ImageSegmenter.createFromOptions(files,{
        baseOptions:{modelAssetPath:base+(fast?'fast':'portrait')+'.tflite',delegate:'CPU'},
        runningMode:'VIDEO',outputConfidenceMasks:true,outputCategoryMask:false
      });
    }
    const result=segmenter.segmentForVideo(frame,performance.now());
    try{
      const masks=result.confidenceMasks;
      const {width,height}=masks[0];
      const values=masks[0].getAsFloat32Array().slice();
      if(!guideCtx || guideCtx.canvas.width!==width || guideCtx.canvas.height!==height)
        guideCtx=new OffscreenCanvas(width,height).getContext('2d',{willReadFrequently:true});
      guideCtx.drawImage(frame,0,0,width,height);
      const guide=guideCtx.getImageData(0,0,width,height).data;
      self.postMessage({width,height,values,guide,multi:masks.length>1},[values.buffer,guide.buffer]);
    }finally{result.close();}
  }catch(error){self.postMessage({error:String(error)});}
  finally{frame.close();}
};