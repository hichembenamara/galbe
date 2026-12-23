'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-separation-'));
const lire=nom=>fs.readFileSync(path.join(dir,nom));
const exporter=nom=>({action:'exporter',nom});
const construire=etape=>({action:'construire',etapes:[etape]});
const faces=Array.from({length:48},(_,i)=>i+88);
const separer={action:'separer',objet:2,faces,nom:'Capot détaché',attendu:48};
const base=(s,o)=>s.bases?.[o.base]??o.base;
// Le GLB réordonne les triangles par matière et peut faire de la première teinte la couleur de base.
function triangles(s,o){
  const b=base(s,o),liste=[];
  assert.deepEqual(o.r,[180,0,0]);assert.deepEqual(o.s,[1,1,1]);
  const cle=v=>Math.round(v*1e4);
  for(let i=0;i<b.faces.length;i+=3){
    const m=o.affectation?.[i/3]?o.matieres[o.affectation[i/3]-1]:o;
    const coins=[];
    for(let c=i;c<i+3;c++){
      const v=3*b.faces[c];
      coins.push([o.p[0]+b.pos[v],o.p[1]-b.pos[v+1],o.p[2]-b.pos[v+2],b.uv[2*c],b.uv[2*c+1]].map(cle));
    }
    liste.push(JSON.stringify([m.rgb,m.metal,m.rough,coins]));
  }
  return liste.sort();
}
function session(lignes,...args){
  const input=lignes.map(([revision,requete,controles=[]],id)=>JSON.stringify({id,revision,requete,controles})).join('\n')+'\n';
  const r=spawnSync(process.execPath,[agent,'--session',...args,'--dossier',dir],{cwd:dir,input,encoding:'utf8',maxBuffer:8e6});
  assert.ifError(r.error);assert.equal(r.status,0,r.stderr||r.stdout);
  const sorties=r.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(sorties.length,lignes.length);return sorties;
}
try{
  const lignes=[[0,JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/Capot.json'),'utf8'))],
    [1,exporter('avant.galbescene')],
    [1,{...construire(separer),action:'simuler',operation:'construire'}],[1,exporter('simulation.galbescene')],
    [1,construire({...separer,faces:faces.slice(0,47)})],
    [1,construire({...separer,faces:[...faces,88]})],
    [1,construire({...separer,faces:[...faces,136]})],
    [1,construire({...separer,faces:undefined,ids:[1,2],selection:'Ouverture'})],
    [1,construire({...separer,ids:[1,2]})],
    [1,construire({...separer,attendu:47})],
    [1,exporter('refus.galbescene')],
    [1,construire(separer)],[2,exporter('apres.galbescene')],
    [2,{action:'annuler'}],[3,exporter('annule.galbescene')],
    [3,{action:'retablir'}],[4,exporter('retabli.galbescene')],
    [4,{action:'construire',etapes:[{action:'regler',objet:3,nom:'Capot renommé'}]}],
    [5,{action:'construire',etapes:[{action:'deplacer',objet:3,mode:'sommets',indices:[0],attendu:1,delta:[0,0,1]}]}],
    [6,exporter('modifie.galbescene')],[6,exporter('deux-pieces.glb')]];
  const r=session(lignes);
  assert(r.every((v,i)=>v.id===i));
  assert(r.slice(0,4).every(v=>v.ok),JSON.stringify(r.slice(0,4)));
  assert(r.slice(4,10).every(v=>!v.ok&&v.revision===1),JSON.stringify(r.slice(4,10)));
  assert(r.slice(10).every(v=>v.ok),JSON.stringify(r.slice(10)));
  assert.deepEqual(lire('avant.galbescene'),lire('simulation.galbescene'));
  assert.deepEqual(lire('avant.galbescene'),lire('refus.galbescene'));
  assert.deepEqual(lire('avant.galbescene'),lire('annule.galbescene'));
  assert.deepEqual(lire('apres.galbescene'),lire('retabli.galbescene'));
  const bilan=r[11].rapport.etapes[0];
  assert.deepEqual([bilan.action,bilan.objet,bilan.source,bilan.faces,bilan.restantes,bilan.sommetsPartages],
    ['separer',3,2,48,88,20]);
  assert.equal(r[2].revision,1);assert.equal(r[11].revision,2);
  assert.deepEqual(r[2].rapport.etapes,r[11].rapport.etapes);
  const avant=JSON.parse(lire('avant.galbescene')),apres=JSON.parse(lire('apres.galbescene'));
  assert.equal(apres.objets.length,avant.objets.length+1);
  const source=apres.objets.find(o=>o.id===2),detache=apres.objets.find(o=>o.id===3);
  assert.equal(detache.nom,'Capot détaché');assert.equal(apres.actif,3);
  assert.equal(base(apres,source).faces.length/3,88);assert.equal(base(apres,detache).faces.length/3,48);
  assert.deepEqual([...triangles(apres,source),...triangles(apres,detache)].sort(),triangles(avant,avant.objets[1]));
  assert.deepEqual(r[11].rapport.etapes[0],{action:'separer',objet:3,source:2,faces:48,restantes:88,sommetsPartages:20});
  assert.deepEqual(detache.matieres,avant.objets.find(o=>o.id===2).matieres);
  const modifie=JSON.parse(lire('modifie.galbescene'));
  assert.equal(modifie.objets.find(o=>o.id===3).nom,'Capot renommé');
  assert.notDeepEqual(base(modifie,modifie.objets[2]).pos,base(apres,detache).pos);
  assert.deepEqual(base(modifie,modifie.objets[1]),base(apres,source));
  const reimport=session([[0,exporter('retour.galbescene')],[0,{action:'mesurer',temps:0}]],path.join(dir,'deux-pieces.glb'));
  assert(reimport[0].ok,JSON.stringify(reimport[0]));
  const retour=JSON.parse(lire('retour.galbescene'));
  assert.equal(retour.objets.length,3);
  assert.deepEqual(reimport[1].rapport.objets.map(o=>o.bords),[20,20,20]);
  for(const id of [2,3]){
    const origine=modifie.objets.find(o=>o.id===id),importe=retour.objets.find(o=>o.nom===origine.nom);
    assert(importe,origine.nom);
    assert.deepEqual(triangles(retour,importe),triangles(modifie,origine),origine.nom+' positions, UV et matières');
  }
  console.log('Séparation, simulation, refus atomiques, historique, renommage, déplacement indépendant et aller-retour GLB OK.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
