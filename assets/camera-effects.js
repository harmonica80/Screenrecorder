// The GPU sees only the webcam. The desktop remains in the native capture process.
window.createCameraCompositor = function () {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {alpha:true, premultipliedAlpha:false, antialias:false,
    depth:false, failIfMajorPerformanceCaveat:true});
  if (!gl) return null;
  const program = gl.createProgram();
  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program,s);
    gl.deleteShader(s);
  }
  shader(gl.VERTEX_SHADER, `#version 300 es
    out vec2 uv;
    void main(){
      vec2 p=vec2(gl_VertexID==1?2.0:0.0,gl_VertexID==2?2.0:0.0);
      uv=vec2(p.x,1.0-p.y);
      gl_Position=vec4(2.0*p-1.0,0.0,1.0);
    }`);
  shader(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    uniform sampler2D foreground, matte, backdrop;
    uniform int mode;
    uniform vec2 crop, stepSize;
    in vec2 uv;
    out vec4 color;
    void main(){
      float a=texture(matte,uv).a;
      vec3 fg=texture(foreground,uv).rgb;
      if(mode==0){ color=vec4(fg,a); return; }
      vec3 bg=vec3(0.0);
      if(mode==1){
        if(a>=0.999){color=vec4(fg,1.0);return;}
        float total=0.0;
        for(int i=0;i<32;i++){
          float theta=float(i)*2.399963;
          vec2 offset=vec2(cos(theta),sin(theta))*sqrt((float(i)+0.5)/32.0);
          vec2 pos=uv+offset*stepSize;
          float weight=1.0-smoothstep(0.05,0.65,texture(matte,pos).a);
          bg+=texture(foreground,pos).rgb*weight;
          total+=weight;
        }
        bg=total>0.001?bg/total:fg;
      } else {
        bg=texture(backdrop,(uv-0.5)*crop+0.5).rgb;
      }
      color=vec4(mix(bg,fg,a),1.0);
    }`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const loc = key => gl.getUniformLocation(program,key);
  const textures = ['foreground','matte','backdrop'].map((name,i)=>{
    gl.uniform1i(loc(name),i);
    const t=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+i);
    gl.bindTexture(gl.TEXTURE_2D,t);
    for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
    for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
    return t;
  });
  let lastPhoto;
  return (ctx,fg,matte,bg,mode)=>{
    if(gl.isContextLost()) throw Error('WebGL context lost');
    const {width:w,height:h}=ctx.canvas;
    if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h;}
    gl.viewport(0,0,w,h);
    gl.uniform1i(loc('backdrop'),mode===2?2:0);
    [fg,matte,bg].forEach((src,i)=>{
      if(i===2 && (mode!==2 || src===lastPhoto))return;
      gl.activeTexture(gl.TEXTURE0+i);
      gl.bindTexture(gl.TEXTURE_2D,textures[i]);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);
    });
    lastPhoto=mode===2?bg:null;
    const ratio=w*(bg.videoHeight||bg.height)/(h*(bg.videoWidth||bg.width));
    gl.uniform2f(loc('crop'),Math.min(1,ratio),Math.min(1,1/ratio));
    gl.uniform2f(loc('stepSize'),32/w,32/h);
    gl.uniform1i(loc('mode'),mode);
    gl.drawArrays(gl.TRIANGLES,0,3);
    if(gl.getError()!==gl.NO_ERROR) throw Error('WebGL camera draw failed');
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(canvas,0,0);
  };
};
