'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{inflateSync}=require('node:zlib');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-nettete-'));
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const rendu=process.env.GALBE_RENDU||path.resolve(__dirname,'../dist/galbe-rendu.cjs');
const file=n=>path.join(tmp,n),read=n=>fs.readFileSync(file(n));
function cli(cmd,args,input=''){
  const r=spawnSync(process.execPath,[cmd,...args],{cwd:tmp,input,encoding:'utf8',timeout:20000});
  assert.ifError(r.error);assert.equal(r.status,0,r.stdout+'\n'+r.stderr);assert.equal(r.stderr,'');
  const q=JSON.parse(r.stdout);assert.equal(q.ok,true,r.stdout);return q;
}
function pixels(b){
  assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');
  const w=b.readUInt32BE(16),h=b.readUInt32BE(20);assert.deepEqual([...b.subarray(24,29)],[8,6,0,0,0]);
  const chunks=[];
  for(let i=8;i<b.length;){const n=b.readUInt32BE(i);assert(i+n+12<=b.length);
    if(b.toString('ascii',i+4,i+8)==='IDAT')chunks.push(b.subarray(i+8,i+8+n));i+=n+12;}
  const z=inflateSync(Buffer.concat(chunks)),stride=4*w,raw=Buffer.alloc(stride*h);
  assert.equal(z.length,(stride+1)*h);
  for(let y=0;y<h;y++){
    const filter=z[y*(stride+1)],src=y*(stride+1)+1,dst=y*stride;assert(filter<=4);
    for(let x=0;x<stride;x++){
      const a=x>=4?raw[dst+x-4]:0,up=y?raw[dst+x-stride]:0,ul=y&&x>=4?raw[dst+x-stride-4]:0;
      let p=0;if(filter===1)p=a;else if(filter===2)p=up;else if(filter===3)p=(a+up)>>1;else if(filter===4){const q=a+up-ul,pa=Math.abs(q-a),pb=Math.abs(q-up),pc=Math.abs(q-ul);p=pa<=pb&&pa<=pc?a:pb<=pc?up:ul;}
      raw[dst+x]=(z[src+x]+p)&255;
    }
  }
  return {w,h,at:(x,y)=>raw.subarray((y*w+x)*4,(y*w+x)*4+4)};
}
function mesure(img,pick){
  let visible=0,flou=0,minX=img.w,minY=img.h,maxX=-1,maxY=-1;
  for(let y=1;y<img.h-1;y++)for(let x=1;x<img.w-1;x++){
    const p=img.at(x,y);if(p[3]&&pick(p)){visible++;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);if(p[3]<250)flou++;}
  }
  assert(visible>30,'objet absent ou cadrage trop petit');
  return {visible,flou,bounds:[minX,minY,maxX,maxY]};
}
try{
  const req={action:'construire',etapes:[
    {action:'ajouter',forme:'cube',nom:'A'}, {action:'regler',objet:1,p:[-14,0,0],s:[.4,.4,.4],rgb:[255,20,10],rough:1},
    {action:'ajouter',forme:'cube',nom:'B'}, {action:'regler',objet:2,p:[14,30,0],s:[.4,.4,.4],rgb:[10,30,255],rough:1},
    {action:'plateau',plateau:{camera:{nom:'Test',position:[0,-100,0],cible:[0,15,0],focale:50,capteur:36,roulis:0},
      lumieres:[{type:'soleil',nom:'Clé',position:[0,-80,80],cible:[0,10,0],intensite:900,rgb:[255,255,255]}],
      environnement:{rgb:[255,255,255],intensite:1,sol:false}}}
  ]};
  cli(agent,['--vide','--sortie','scene.galbescene'],JSON.stringify(req));
  const scene=JSON.parse(read('scene.galbescene'));scene.vue={az:0,el:.4,zoom:.8,pan:[0,0],mid:[0,15,0],diam:60,t:0,soleil:-90,largeur:512,fond:'transparent'};
  fs.writeFileSync(file('scene.galbescene'),JSON.stringify(scene));
  function render(focus,name){cli(rendu,['scene.galbescene','--vue','camera','--largeur','160','--echantillons','12','--ouverture','1.4','--mise-au-point',String(focus),'--sortie',name+'.png']);return pixels(read(name+'.png'));}
  const a=render(100,'focus-a'),b=render(130,'focus-b'),repeat=render(100,'focus-a-repeat');
  const rouge=p=>p[0]>p[2]*1.4,bleu=p=>p[2]>p[0]*1.4;
  const a1=mesure(a,rouge),a2=mesure(a,bleu),b1=mesure(b,rouge),b2=mesure(b,bleu);
  assert.deepEqual(read('focus-a.png'),read('focus-a-repeat.png'),'rendu reproductible');
  assert(a1.bounds[2]<a2.bounds[0]||a2.bounds[2]<a1.bounds[0],'formes séparées en projection');
  for(const [x,y] of [[a1,b1],[a2,b2]])assert(Math.abs((x.bounds[0]+x.bounds[2]-y.bounds[0]-y.bounds[2])/2)<4&&Math.abs((x.bounds[1]+x.bounds[3]-y.bounds[1]-y.bounds[3])/2)<4,'cadrage cohérent');
  assert(a1.flou<b1.flou,'plan A plus net à 100 mm');assert(b2.flou<a2.flou,'plan B plus net à 130 mm');
  console.log('Netteté vérifiée sur deux profondeurs. Cadrage et répétabilité OK.');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
