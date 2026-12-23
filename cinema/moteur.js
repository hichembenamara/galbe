function plateauGL(canvas,sources,recettes){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true});
  if(!gl)throw Error('WebGL 2 indisponible. Active l’accélération graphique et rouvre Cinéma.');
  function programme(v,f){
    const p=gl.createProgram();
    function compiler(type,code){
      const o=gl.createShader(type);
      gl.shaderSource(o,'#version 300 es\nprecision highp float;\nprecision highp int;\n#define ECH 16\n'+code);
      gl.compileShader(o);
      if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o));
      gl.attachShader(p,o);gl.deleteShader(o);
    }
    compiler(gl.VERTEX_SHADER,sources[v+'.vert']);
    compiler(gl.FRAGMENT_SHADER,sources['commun.glsl']+sources[f+'.frag']);
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    const variables=[];
    for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
      const {name,type}=gl.getActiveUniform(p,i);
      const send=({[gl.INT]:'uniform1i',[gl.SAMPLER_2D]:'uniform1i',[gl.FLOAT]:'uniform1f',
        [gl.FLOAT_VEC2]:'uniform2fv',[gl.FLOAT_VEC3]:'uniform3fv',[gl.FLOAT_VEC4]:'uniform4fv'})[type];
      variables.push([name,gl.getUniformLocation(p,name),send]);
    }
    return vals=>{
      gl.useProgram(p);
      for(const [name,loc,send] of variables)gl[send](loc,vals[name]);
    };
  }
  const geo=programme('scene','scene'),reflets=programme('ecran','eau'),photo=programme('ecran','fin');
  const T=gl.TEXTURE_2D,FB=gl.FRAMEBUFFER,A=gl.ARRAY_BUFFER;
  const hdr=!!gl.getExtension('EXT_color_buffer_float');
  function cible(w,h,shadow,depth){
    const f=gl.createFramebuffer();gl.bindFramebuffer(FB,f);
    const tex=gl.createTexture();gl.bindTexture(T,tex);
    gl.texStorage2D(T,1,shadow?gl.DEPTH_COMPONENT24:hdr?gl.RGBA16F:gl.RGBA8,w,h);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(T,k,gl.CLAMP_TO_EDGE);
    for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(T,k,shadow?gl.NEAREST:gl.LINEAR);
    gl.framebufferTexture2D(FB,shadow?gl.DEPTH_ATTACHMENT:gl.COLOR_ATTACHMENT0,T,tex,0);
    if(shadow){gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE)}
    let rb;
    if(depth){
      rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);
      gl.framebufferRenderbuffer(FB,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb);
    }
    if(gl.checkFramebufferStatus(FB)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Tampon graphique incomplet');
    return {f,tex,w,h,liberer(){gl.deleteTexture(tex);gl.deleteFramebuffer(f);if(rb)gl.deleteRenderbuffer(rb)}};
  }
  const soleil=cible(2048,2048,true,false),pieces={};
  let sol,eau;
  function lier(n,v){
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);
    const mesh=gl.createBuffer();gl.bindBuffer(A,mesh);gl.bufferData(A,v,gl.STATIC_DRAW);
    for(let i=0;i<4;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,48,12*i)}
    const poses=gl.createBuffer();gl.bindBuffer(A,poses);
    for(let i=4;i<8;i++){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,64,(i-4)*16);
      gl.vertexAttribDivisor(i,1);
    }
    if(pieces[n])pieces[n].liberer();
    pieces[n]={vao,poses,nombre:v.length/12,liberer(){gl.deleteVertexArray(vao);gl.deleteBuffer(mesh);gl.deleteBuffer(poses)}};
  }
  for(const [n,v] of Object.entries(collection(recettes)))lier(n,v);
  let objetActif=null;
  function peindre(t,p){
    if(gl.isContextLost())throw Error('Le contexte graphique a été perdu. Rouvre le fichier.');
    if(objetActif!==p.objet){
      if(p.objet)lier('modele',collection({},p.objet).modele);
      objetActif=p.objet;
    }
    const {lots,cam,verre,incl}=sequence(t,p),w=canvas.width,h=canvas.height;
    if(!sol||sol.w!==w){
      sol?.liberer();eau?.liberer();
      sol=cible(w,h,false,true);eau=cible(w,h,false,false);
    }
    const vals={...cam,temps:t,verre,incl,jitter:[0,0],pixel:[1/w,1/h],poids:1,profondeurSoleil:1,opaque:0,imageScene:0};
    const actifs=[];
    let triangles=0;
    for(const [n,v] of Object.entries(lots)){
      const b=pieces[n];if(!b)continue;
      gl.bindBuffer(A,b.poses);gl.bufferData(A,new Float32Array(v),gl.DYNAMIC_DRAW);
      actifs.push([b,v.length/16]);triangles+=v.length/16*b.nombre/3;
    }
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(T,null);
    gl.enable(gl.DEPTH_TEST);
    for(const [target,ombre] of [[soleil,1],[sol,0]]){
      gl.bindFramebuffer(FB,target.f);gl.viewport(0,0,target.w,target.h);
      gl.clearColor(.54,.62,.7,.98);gl.clear(gl.DEPTH_BUFFER_BIT|gl.COLOR_BUFFER_BIT);
      if(!ombre)gl.bindTexture(T,soleil.tex);
      geo({...vals,ombre});
      for(const [b,n] of actifs){
        gl.bindVertexArray(b.vao);gl.drawArraysInstanced(gl.TRIANGLES,0,b.nombre,n);
      }
    }
    gl.disable(gl.DEPTH_TEST);gl.activeTexture(gl.TEXTURE0);gl.bindVertexArray(null);
    for(const [input,target,shader] of [[sol,eau.f,reflets],[eau,null,photo]]){
      gl.bindFramebuffer(FB,target);gl.bindTexture(T,input.tex);shader(vals);gl.drawArrays(gl.TRIANGLES,0,3);
    }
    return triangles;
  }
  return peindre;
}
