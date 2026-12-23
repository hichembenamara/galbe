'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||path.join(__dirname,'../dist/galbe-agent.cjs'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-trajet-'));
const fichier=nom=>path.join(dir,nom+'.galbescene');
const construire=(...etapes)=>({action:'construire',etapes}),exporter=nom=>({action:'exporter',nom:nom+'.galbescene'});
const lire=nom=>JSON.parse(fs.readFileSync(fichier(nom),'utf8'));
function session(lignes){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({id,revision,requete})).join('\n')+'\n';
  const out=execFileSync(process.execPath,[agent,'--session','--dossier',dir],{input,encoding:'utf8',timeout:30000});
  const r=out.trim().split(/\r?\n/).map(JSON.parse);assert.equal(r.length,lignes.length);return r;
}
function base(nom){const s=lire(nom),b=s.objets[0].base;return s.bases?s.bases[b]:b}
const proche=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} ≠ ${b}`);
try{
  const init=construire({action:'ajouter',forme:'plan'},{action:'projeterUV',objet:1,mode:'xy'},
    {action:'champ',objet:1,nom:'Poids',source:{type:'plan',centre:[0,0,0],direction:[1,0,0]},plage:[-15,15]});
  const route={action:'trajet',objet:1,depart:1,arrivee:3,nom:'Route'};
  const vrille={action:'vriller',objet:1,centre:[0,0,0],axe:[1,0,0],angle:45,poids:'Poids'};
  const r=session([[0,init],[1,exporter('base')],[1,construire(route)],[2,exporter('route')],
    [2,construire({...route,nom:'Autre',mode:'sommets',attendu:3})],[3,construire(route)],
    [3,exporter('avant-refus')],[3,construire({...route,remplacer:true,attendu:1})],[3,construire({...route,arrivee:2,remplacer:true})],
    [4,exporter('remplace')],[4,{...construire(vrille),action:'simuler',operation:'construire'}],
    [4,exporter('simule')],[4,construire(vrille)],[5,exporter('final')],
    [5,construire({...vrille,limiteMm:0.00001})],[5,exporter('apres-limite')],
    [5,{action:'selectionner',objet:1,mode:'aretes',selection:'Route',attendu:1}]]);
  for(const [i,x] of r.entries())assert.equal(x.ok,![5,7,14].includes(i),x.erreur||String(i));
  assert.deepEqual(r.map(x=>x.revision),[1,1,2,2,3,3,3,3,4,4,4,4,5,5,5,5,5]);
  const rr=r[2].rapport.etapes[0];assert.deepEqual([rr.nom,rr.mode],['Route','aretes']);
  assert.deepEqual(rr.sommets,[1,0,3]);assert.deepEqual(rr.aretes,[0,4]);
  proche(rr.longueurMm,60);assert.equal(rr.selection,2);
  assert.match(r[5].erreur,/existe|pris|remplacer/i);assert.match(r[7].erreur,/effectif|attendu/i);
  assert.deepEqual(base('avant-refus').attributs.champs.slice(0,2),base('route').attributs.champs);
  assert.deepEqual(r[16].rapport.indices,[1]);
  assert.equal(r[4].rapport.etapes[0].mode,'sommets');
  const rb=base('route'),masque=rb.attributs.champs.find(c=>c.nom==='Route');
  assert.equal(masque.mode,'aretes');assert.equal(masque.type,'selection');
  assert.equal(masque.valeurs.reduce((a,b)=>a+b,0),rr.selection);
  assert.deepEqual(lire('simule'),lire('remplace'));
  assert.deepEqual(r[10].rapport.etapes,r[12].rapport.etapes);
  const before=base('remplace'),after=base('final');
  assert.equal(after.uv.length,12);assert.deepEqual(after.faces,before.faces);assert.deepEqual(after.uv,before.uv);
  assert(r[12].rapport.etapes[0].deplacementMaxMm>0);
  assert.equal(r[12].rapport.etapes[0].deplaces,2);
  for(let i=0;i<4;i++){
    const [x,y,z]=after.pos.slice(3*i,3*i+3),[a,b]=before.pos.slice(3*i,3*i+2);
    proche(x,a);proche(y,a<0?b:b/Math.SQRT2);proche(z,a<0?0:b/Math.SQRT2);
  }
  assert.deepEqual(lire('apres-limite'),lire('final'));
  console.log('Trajet : parcours, modes, masque persistant, refus atomiques, vrille pondérée, UV et simulation vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
