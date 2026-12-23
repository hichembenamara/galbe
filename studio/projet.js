// Un projet contient des données uniquement. Tout valider avant de remplacer la pièce courante.
function lireProjet(texte) {
  function exiger(ok,champ) {
    if(!ok) throw Error('Projet Galbe invalide — '+champ);
  }
  const nombre=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  const vec=(v,n,min,max)=>Array.isArray(v)&&v.length===n&&v.every(x=>nombre(x,min,max));
  function pose(p) {
    exiger(p&&nombre(p.az,-1e6,1e6)&&nombre(p.el,-Math.PI/2,Math.PI/2)
      &&nombre(p.zoom,.05,20)&&vec(p.pan,2,-1e8,1e8)&&vec(p.rot,3,-200,200)
      &&vec(p.pos,3,-1e6,1e6)&&nombre(p.scale,.05,10),'pose');
    return {az:p.az,el:p.el,pan:p.pan,zoom:p.zoom,rot:p.rot,pos:p.pos,scale:p.scale};
  }
  function geometrie(raw) {
    const p=raw?.pos, f=raw?.faces;
    exiger(Array.isArray(p)&&p.length>=9&&p.length<=900000&&p.length%3===0
      &&p.every(v=>nombre(v,-1e6,1e6)),'sommets');
    exiger(Array.isArray(f)&&f.length>=3&&f.length<=600000&&f.length%3===0
      &&f.every(i=>Number.isInteger(i)&&i>=0&&i<p.length/3),'triangles');
    return preparer(new Float64Array(p),new Uint32Array(f),true);
  }
  let s;
  try{s=JSON.parse(texte);}catch{throw Error('Fichier de projet illisible.');}
  exiger(s?.galbe===1&&typeof s.name==='string'&&s.name.length<=60,'format ou nom');
  exiger(typeof s.source?.t==='string'&&new TextEncoder().encode(s.source.t).length<=16384&&
    Number.isInteger(s.source.d)&&nombre(s.source.d,12,96),'recette');
  exiger(s.external===null||typeof s.external==='string'&&s.external.length>0&&s.external.length<=512,'origine');
  exiger(vec(s.factors,3,.25,2)&&vec(s.camera?.mid,3,-1e6,1e6)&&nombre(s.camera.diam,1e-8,1e8),'cadrage');
  const a=s.animation;
  exiger(a&&Number.isInteger(a.duration)&&nombre(a.duration,1,8)&&nombre(a.time,0,a.duration)
    &&['linear','smooth','step'].includes(a.easing)&&typeof a.loop==='boolean'
    &&Array.isArray(a.keys)&&a.keys.length<=128,'piste');
  const keys=a.keys.map((k,i)=>{
    exiger(nombre(k?.t,0,a.duration)&&(!i||a.keys[i-1].t<k.t),'temps des clés');
    return {t:k.t,...pose(k)};
  });
  const mat=s.material;
  exiger(mat&&vec(mat.rgb,3,0,255)&&mat.rgb.every(Number.isInteger)&&nombre(mat.metal,0,1)
    &&nombre(mat.rough,.05,1)&&nombre(mat.exposure,-2,2)&&nombre(mat.soft,0,1)
    &&nombre(mat.light,-Math.PI,Math.PI)&&['light','studio','dark','transparent'].includes(mat.background),'matière');
  const out=s.output;
  exiger(out&&[1,16/9,.8].includes(out.ratio)&&[512,960,1600].includes(out.width)
    &&[1,4,12].includes(out.samples)&&[8,12,24].includes(out.fps)
    &&[320,480,720].includes(out.movieWidth)&&['fast','ray'].includes(out.quality),'sortie');
  exiger(['model','sculpt','anim','render'].includes(s.mode),'espace');
  const active=pose(s.pose);
  let base;
  if(s.external) base=geometrie(s.base);
  else {
    const raw=fabriquer(s.source.t,s.source.d);
    base=preparer(raw.pos,raw.faces);
  }
  return {...s,pose:active,base,mesh:s.sculpt===null?base:geometrie(s.sculpt),keys};
}
