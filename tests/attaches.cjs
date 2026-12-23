'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const lire=nom=>fs.readFileSync(path.resolve(__dirname,'..',nom));
const wasm=lire(process.env.GALBE_WASM||'dist/galbe.wasm');
vm.runInThisContext(lire('portable/moteur.js').toString().replace('/*WASM*/',wasm.toString('base64')));
for(const nom of ['ancrages','attaches'])vm.runInThisContext(lire('studio/'+nom+'.js').toString(),{filename:nom+'.js'});

const piece=id=>({id,parent:0,p:[30,5,7],r:[100,12,30],s:[2,3,4],pile:[],cles:[],visible:false,
  base:{pos:Float64Array.of(1,2,-1,4,0,2,1,-1,0,0,2,3),faces:Uint32Array.of(0,1,2,0,2,3)}});
const source=piece(1),cible={...piece(2),parent:3},parent=piece(3),enfant={...piece(4),parent:1};
const commande={action:'attacherFace',objet:1,cible:2,face:1,faceCible:0,duree:2};
const options={...commande,poids:[.5,.4,.1],poidsCible:[0,.1,.9],coin:1,coinCible:2,jeuMm:-2,torsion:17};
const creer=e=>creerAttache(source,cible,e);
const a=creer(options),s={...source,attache:a};
const verifier=(o=s,c=cible,p=parent,autres=[],actifs)=>verifierAttaches({objets:[enfant,c,p,o,...autres],actifs});
assert.deepEqual(a,JSON.parse(JSON.stringify(a)));
assert.deepEqual([a.triangle,a.triangleCible],[[2,0,2,3],[2,0,1,2]]);
assert.deepEqual([a.fps,a.toleranceMm],[30,.1]);
assert(!('objet' in a)&&!('action'in a));
assert.notEqual(a.poids,options.poids);
const defaut=creer(commande);
assert.deepEqual([defaut.coin,defaut.coinCible,defaut.jeuMm,defaut.torsion],[0,0,0,0]);
assert.deepEqual(defaut.poids,[1/3,1/3,1/3]);
verifier();
verifier(s,{...cible,formes:[],pilotes:[{source:3}],pile:[{actif:false,type:'miroir'},{actif:true,type:'courber'}]},
  {...parent,cles:[{t:0}]});
for(const changement of [{parent:3},{cles:[{}]},{mouvement:{}},{squelette:{}},{formes:[]},{pilotes:[{}]},
  {pile:[{actif:false,type:'lisser'}]},{generateur:{ids:[1]}}])assert.throws(()=>verifier({...s,...changement}));
assert.throws(()=>verifier(s,cible,parent,[{...piece(5),pilotes:[{source:1}]}]),/pilotes/);
assert.throws(()=>verifier(s,cible,parent,[{...piece(5),generateur:{ids:[2]}}]),/graphe/);
for(const id of [1,2])assert.throws(()=>verifier(s,cible,parent,[],[{liens:[{objet:id}]}]),/actif/);
for(const prop of [{parent:1},{parent:2},{parent:9},{attache:a},{pile:[{actif:true,type:'miroir'}]}])
  assert.throws(()=>verifier(s,{...cible,...prop}));
assert.throws(()=>verifier(s,cible,{...parent,attache:a}),/cycle|support/);
assert.throws(()=>verifier(s,cible,{...parent,parent:2}),/cycle/);
for(const contenu of [null,{...a,extra:1},{...a,cible:1},{...a,cible:9},{...a,triangle:null},{...a,triangleCible:[2,1,2,3]}])
  assert.throws(()=>verifier({...s,attache:contenu}));
const incomplet={...a};delete incomplet.coin;
assert.throws(()=>verifier({...s,attache:incomplet}));
for(const params of [{coin:.5},{coinCible:3},{face:-1},{faceCible:2},{fps:0},{duree:11},{toleranceMm:-1},
  {jeuMm:1000001},{torsion:-36001},{poids:[1,0,1]},{poidsCible:[.5,,.5]},{cible:1}])
  assert.throws(()=>creer({...commande,...params}));
const remanie={...cible.base,faces:Uint32Array.of(1,0,2,0,2,3)};
assert.throws(()=>verifier(s,{...cible,base:remanie}),/topologie/);
assert.throws(()=>poseAttache(s,remanie),/topologie/);
assert.throws(()=>verifier({...s,base:{...s.base,faces:Uint32Array.of(0,1,2,0,2,3,0,1,3)}}),/topologie/);

const avant=structuredClone([s,cible]);
for(const pos of [[7,9,1,10,8,2,9,12,5,8,9,4],[12,3,28,12,30,27,42,12,23,9,8,7]]){
  const support={...cible.base,pos:Float64Array.from(pos)};
  const pose=poseAttache(s,support),rotation=matriceEuler(pose.r);
  const local=i=>[0,1,2].map(k=>s.base.pos[3*i+k]*s.s[k]);
  const monde=i=>pos.slice(3*i,3*i+3);
  const m=alignerRattle([0,2,3].map(local),[0,1,2].map(monde),a.poids,a.poidsCible,a.coin,a.coinCible,a.jeuMm,a.torsion);
  for(let i=0;i<9;i++)assert(Math.abs(rotation[i]-m[i])<1e-12);
  assert.deepEqual(pose.p,Array.from(m.subarray(9)));
  assert.deepEqual(pose.s,s.s);
}
// Une rotation de 90° autour de Y donne un pôle d’Euler exact.
const plat={...source,s:[1,1,1],base:{pos:[0,0,0,1,0,0,0,1,0],faces:[0,1,2]}};
const vertical={...cible,base:{pos:[0,0,0,0,0,-1,0,-1,0],faces:[0,1,2]}};
const pole=creerAttache(plat,vertical,{...commande,face:0});
const rotationPole=matriceEuler(poseAttache({...plat,attache:pole},vertical.base).r);
assert(rotationPole.every((v,k)=>Math.abs(v-[0,0,1,0,1,0,-1,0,0][k])<1e-12));
assert.deepEqual([s,cible],avant);
assert.throws(()=>poseAttache(s,{...cible.base,pos:new Float64Array(12)}),/triangle/);
console.log('Attaches de face : format, topologie, cycles, restrictions et poses monde vérifiés.');
