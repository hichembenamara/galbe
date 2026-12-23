// Transfert par portique, contrôlé sur les maillages puis sur les pistes binaires du GLB.
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-pince-'));
const temps=Array.from({length:61},(_,i)=>i/15);
const contacts=[4,8].map(id=>({action:'mesurerContact',entre:[1,id],temps,sansPenetration:true}));
function session(source,lignes){
  const input=lignes.map(([requete,revision,controles],id)=>JSON.stringify({id,revision,requete,controles})).join('\n')+'\n';
  const s=execFileSync(process.execPath,[agent,'--session',...source?[source]:[],'--dossier','.'],{cwd:dir,input,encoding:'utf8'});
  const liste=s.trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(liste.length,lignes.length);return liste;
}
const lire=nom=>fs.readFileSync(path.join(dir,nom));
const exporter=nom=>[{action:'exporter',nom},1];
const lot=etape=>({action:'construire',etapes:[etape]});
const taux=t=>{const x=Math.max(0,Math.min(1,t));return x*x*(3-2*x)};
const ecart=t=>Math.max(0,Math.min(10,12-14*taux(Math.min(t,4-t)/.75)));
try{
  const recette=require('../examples/Pince.json');
  const commandes=[[recette,0,contacts],exporter('Pince.galbescene'),exporter('Pince.glb')];
  for(const etape of [
    {action:'contraindre',objet:4,canal:'p',axes:'x',source:3},
    {action:'dynamique',corps:[{objet:2,rayon:1}]},
    {action:'trajectoire',objet:2,points:[[0,0,0],[1,0,0],[2,1,1],[3,1,0]]}
  ])commandes.push([lot(etape),1]);
  commandes.push(exporter('apres.galbescene'));
  const r=session(null,commandes);
  for(const i of [0,1,2,6])assert.equal(r[i].ok,true,r[i].erreur);
  for(const i of [3,4,5]){assert.match(r[i].erreur,/retirer les pilotes/);assert.equal(r[i].revision,1)}
  assert.deepEqual(lire('apres.galbescene'),lire('Pince.galbescene'));
  assert.equal(r[0].rapport.trianglesEvalues,5364);
  const retour=session('Pince.glb',contacts.map(q=>[q]));
  const source=r[0].rapport.controles;
  let maxReprise=0;
  for(let i=0;i<2;i++){
    assert(retour[i].ok,retour[i].erreur);
    for(const [j,p] of source[i].poses.entries()){
      assert(Math.abs(p.distanceMm-ecart(temps[j]))<1e-8);
      const autre=retour[i].rapport.poses[j];
      if(p.distanceMm===0)assert.equal(autre.etat,'contact');
      maxReprise=Math.max(maxReprise,Math.abs(p.distanceMm-autre.distanceMm));
    }
  }
  assert(maxReprise<.005,String(maxReprise));
  const b=lire('Pince.glb'),fin=20+b.readUInt32LE(12),g=JSON.parse(b.subarray(20,fin));
  function valeurs(i){
    const a=g.accessors[i],v=g.bufferViews[a.bufferView];
    assert.equal(a.componentType,5126);
    return new Float32Array(b.buffer,b.byteOffset+fin+8+(v.byteOffset||0)+(a.byteOffset||0),a.count*(a.type==='VEC3'?3:1));
  }
  function position(id){
    const m=g.animations[0],c=m.channels.find(c=>c.target.node===id-1&&c.target.path==='translation');
    const s=m.samplers[c.sampler],ts=valeurs(s.input),p=valeurs(s.output);
    assert.equal(s.interpolation,'LINEAR');
    assert(ts.every((t,i)=>!i||t>ts[i-1]));
    return (t,j)=>{
      const i=ts.findIndex(v=>v>=t);
      if(i<=0)return p[i===0?j:p.length-3+j]*1000;
      const u=(t-ts[i-1])/(ts[i]-ts[i-1]);
      return 1000*((1-u)*p[3*(i-1)+j]+u*p[3*i+j]);
    };
  }
  const [piece,tete,gauche,droite]=[1,2,4,8].map(position);
  let max=0;
  for(let i=0;i<=4000;i++){
    const t=i/1000,d=ecart(t),x=70*taux(t-1.5)-35,z=16+22*taux((Math.min(t,4-t)-.8)/.7);
    max=Math.max(max,Math.abs(piece(t,0)-x),Math.abs(piece(t,1)-z),Math.abs(tete(t,0)-piece(t,0)),
      Math.abs(tete(t,1)-piece(t,1)-29),Math.abs(gauche(t,0)+10+d),Math.abs(droite(t,0)-10-d));
  }
  assert(max<.005,String(max));
  console.log('Pince OK, 2 × 61 contacts, 4001 poses GLB, erreur maximale',max,'mm, jeu après réimport',maxReprise,'mm.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
