const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const m of ['scene','mouvement','ossements','squelette','pistes-glb','prises'])
  vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+m+'.js','utf8'),{filename:m+'.js'});
const os=(nom,parent,x)=>({nom,parent,tete:[x,0,0],queue:[x+1,0,0],rayon:1,cles:[]});
const source={squelette:{os:[os('Bras',-1,0),os('Main',0,1)],ik:[],exposant:6}};
const options={nom:'Salut',temps:.25,fin:1.55,cadence:4};
source.squelette.os[0].cles=[{t:0,r:[0,0,120]},{t:2,r:[0,0,360]}];
source.squelette.os[1].copier={os:0,force:1};
const avant=JSON.stringify(source),prise=capturerPrise(source,options);
assert.equal(prise.duree,1.3);
assert.equal(verifierPrise(JSON.parse(JSON.stringify(prise))),14);
for(const b of prise.os){
  assert.equal(b.cles.length,7);
  for(const [i,c] of b.cles.entries()){
    const t=i*1.3/6;
    assert(Math.abs(c.t-t)<1e-14);
    assert(Math.abs(c.r[2]-(120+120*(.25+t)))<1e-10);
  }
}
const pose=capturerPrise(source,{nom:'Arrêt',temps:.5});
assert.equal(pose.duree,0);
for(const b of pose.os){
  assert.equal(b.cles.length,1);assert.equal(b.cles[0].t,0);
  assert(Math.abs(Math.abs(b.cles[0].r[2])-180)<1e-10);
}
pose.os[0].tete[0]=42;pose.os[1].queue[0]=43;pose.os[1].cles[0].r[2]=44;
assert.equal(JSON.stringify(source),avant);

const ik={squelette:{exposant:1,os:[os('Épaule',-1,0),os('Coude',0,1),os('Copie',1,2)],
  ik:[{chaine:[0,1],force:1,pole:[0,1,1],cibles:[{t:0,p:[1,.8,0]},{t:1,p:[.3,1,.7]}]}]}};
ik.squelette.os[2].copier={os:1,force:1};
const fige=capturerPrise(ik,{nom:'IK',fin:1});
const relu={squelette:{os:fige.os,ik:[]}};
assert.equal(fige.os[0].cles.length,31);
for(const {t} of fige.os[0].cles){
  const original=poseOs(ik,t),capture=poseOs(relu,t);
  assert(original.erreurs[0].ecartMm<1e-8);
  for(const [i,p] of capture.poses.entries()){
    const q=original.poses[i];
    assert(Math.abs(1-Math.abs(p.q.reduce((s,v,j)=>s+v*q.q[j],0)))<1e-12);
    assert(Math.hypot(...p.queue.map((v,j)=>v-q.queue[j]))<1e-9);
  }
}
const repos={squelette:{os:[os('Repos',-1,0)],ik:[]}};
const pilote={...repos,cles:[],p:[12,0,0],r:[0,0,0],s:[1,1,1],mouvement:{actions:[],bandes:[],
  pilotes:[{source:'p.x',canal:'os.0.y',facteur:3}]}};
assert(Math.abs(capturerPrise(pilote,{nom:'Pilotée'}).os[0].cles[0].r[1]-36)<1e-10);
const constant=capturerPrise(repos,{nom:'Tenue',fin:10});
assert.equal(constant.os[0].cles.length,301);
assert(constant.os[0].cles.every(c=>c.r.every(v=>v===0)));
assert.equal(capturerPrise(repos,{nom:'Pose'}).os[0].cles.length,1);
for(const options of [{},{nom:' '},{nom:'a'.repeat(65)},{nom:'A',temps:-1},{nom:'A',temps:1,fin:0},
  {nom:'A',fin:11},{nom:'A',fin:NaN},{nom:'A',cadence:2.5},{nom:'A',cadence:31}]){
  assert.throws(()=>capturerPrise(repos,options));
}
assert.throws(()=>capturerPrise({},options),/Squelette/);
assert.throws(()=>capturerPrise({squelette:{os:Array(64).fill(null)}},{nom:'Trop',fin:10}),/4 096/);
for(const changer of [p=>p.galbePrise=2,p=>p.nom=' ',p=>p.duree=Infinity,p=>delete p.nom,p=>p.temps=0,
  p=>p.os=[],p=>p.os[0].rayon=1,p=>p.os[1].parent=1,p=>p.os[1].nom=p.os[0].nom,p=>p.os[0].queue=p.os[0].tete,
  p=>p.os[1].cles.pop(),p=>p.os[0].cles[0].t=.1,p=>p.os[0].cles.at(-1).t=.9,p=>p.os[0].cles[1].t=.15,
  p=>p.os.forEach(b=>b.cles[1].t=b.cles[0].t),p=>p.os[0].cles[0].mode='constant',p=>p.os[0].cles[0].r[1]=Infinity,
  p=>delete p.os[0].cles[0].r[1],p=>p.os[0].cles[0].r[1]=36001,p=>p.os=Array(65).fill(p.os[0])]){
  const faux=structuredClone(prise);changer(faux);assert.throws(()=>verifierPrise(faux));
}
assert.throws(()=>verifierPrise({...constant,os:Array(14).fill(constant.os[0])}),/clés/);
console.log('Prises : grille relative, rotations déroulées, IK et copies relues aux 31 instants, poses, budgets et refus vérifiés.');
