'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=path.resolve(process.env.GALBE_AGENT||__dirname+'/../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'galbe-profil-svg-'));
const svg=(d,regle='nonzero')=>'<svg><path fill-rule="'+regle+'" d="'+d+'"/></svg>';
const rect='M0 0H30V20H0Z',trou=' M2 2h10v10h-10z',ilot=' M4 4h3v3h-3z';
const profil=(source,options)=>({action:'extruderSVG',nom:'Découpe',svg:source,hauteur:3,...options});
const construire=(...etapes)=>({action:'construire',etapes});
const requetes=[],mesure=objet=>({action:'mesurer',objet,ferme:true});
function ligne(revision,requete,controles=[]){
  requetes.push({id:requetes.length,revision,requete,controles});
  return requetes.length-1;
}
const simuler=etape=>ligne(0,{action:'simuler',operation:'construire',etapes:[etape]},[mesure(1)]);
const simple=simuler(profil('<svg><path d="'+rect+'"/></svg>'));
const imbrique=profil(svg(rect+trou+ilot,'evenodd')),parite=simuler(imbrique);
const plein=simuler(profil(svg(rect+trou+ilot)));
const inverse=simuler(profil(svg(rect+' M2 2v10h10v-10z'+ilot)));
const chemins=simuler(profil('<svg fill-rule="evenodd" viewBox="1 2 50 50"><path d="'+rect+trou+'"></path><path d="'+ilot+'"/></svg>'));
const quad=toleranceMm=>simuler(profil(svg('M0 0Q10 20 20 0L20 -10H0Z'),{toleranceMm}));
const grossier=quad(.5),fin=quad(.01);
const cubique=simuler(profil(svg('M0,0c0,12 20,12 20,0v-3h-20z'),{toleranceMm:.01}));
const invalides=[
  svg('M0 0h4v4'),svg('M0 0L3 3 0 3 3 0Z'),svg(rect+' M0 3h4v4h-4z'),
  svg(rect+' M-2 2h6v4h-6z'),svg('M0 0 Z'),svg('M0 0L1, Z'),svg('M0 0A2 3 0 1 1 4 5z'),
  svg('M0 0L1e99 1 1 3Z'),svg(rect,'inconnu'),'<svg><script/></svg>','<svg><path onclick="x" d="'+rect+'"/></svg>',
  '<svg><path transform="scale(2)" d="'+rect+'"/></svg>','<svg><path d="'+rect+'" d="'+rect+'"/></svg>',
  '<!DOCTYPE svg><svg><path d="'+rect+'"/></svg>',svg('M0 0'+' l1 1'.repeat(513)+'z')
].map(s=>profil(s));
invalides.push(profil(svg(rect),{hauteur:0}),profil(svg(rect),{toleranceMm:.00001}),profil(svg(rect),{url:'extérieur'}));
invalides.push({action:'fabriquer',recette:'@ ajour 3 1 evenodd 1 6 0 0 1 0'});
const refus=invalides.map(e=>ligne(0,construire(e)));
const exemple=require('../examples/Marquage.json'),demo=ligne(0,{...exemple,action:'simuler',operation:'construire'},[mesure(1),mesure(2)]);
const double=ligne(0,construire(imbrique,imbrique),[mesure(1),mesure(2)]);
ligne(1,{action:'exporter',nom:'double.galbescene'});
try{
  const input=requetes.map(q=>JSON.stringify(q)).join('\n')+'\n';
  const sorties=execFileSync(process.execPath,[agent,'--session','--dossier',dir],{input,encoding:'utf8'}).trim().split('\n').map(JSON.parse);
  assert.equal(sorties.length,requetes.length);
  sorties.forEach((v,i)=>{
    assert.equal(v.id,i);
    assert.equal(v.ok,!refus.includes(i),JSON.stringify(v));
    assert.equal(v.revision,i>=double?1:0);
  });
  const etape=i=>sorties[i].rapport.etapes[0],objet=i=>sorties[i].rapport.controles[0].objets[0];
  for(const [i,aire,euler] of [[simple,600,2],[parite,509,2],[plein,600,2],[inverse,509,2],[chemins,509,2]]){
    assert.equal(etape(i).aireMm2,aire);assert.equal(etape(i).volumeMm3,3*aire);
    assert.equal(objet(i).volumeSigneMm3,3*aire);assert.equal(objet(i).euler,euler);
    assert.equal(objet(i).bords+objet(i).conflits+objet(i).degeneres,0);
  }
  assert.deepEqual(objet(simple).bornes,{min:[0,-20,0],max:[30,0,3]});
  assert.deepEqual(objet(chemins).bornes,{min:[-1,-18,0],max:[29,2,3]});
  assert.equal(etape(chemins).chemins,2);
  assert(etape(fin).points>etape(grossier).points);
  const surface=200+400/3;
  assert(Math.abs(etape(fin).aireMm2-surface)<.2);
  assert(Math.abs(etape(fin).aireMm2-surface)<Math.abs(etape(grossier).aireMm2-surface));
  assert(Math.abs(objet(cubique).volumeSigneMm3-3*204)<1);
  assert.equal(objet(demo).euler,-12);
  // Les graduations en commandes relatives doivent survivre au stockage en mètres float32.
  const fichier=path.join(dir,'Marquage.glb');
  execFileSync(process.execPath,[agent,'--vide','--sortie',fichier],{input:JSON.stringify(exemple)});
  execFileSync(process.execPath,[agent,fichier,'--sortie',path.join(dir,'retour.galbescene')]);
  for(const c of sorties[demo].rapport.controles)assert.equal(c.objets[0].bords+c.objets[0].degeneres+c.objets[0].conflits,0);
  const copie=JSON.parse(fs.readFileSync(path.join(dir,'double.galbescene'),'utf8'));
  const base=o=>typeof o.base==='number'?copie.bases[o.base]:o.base;
  assert.deepEqual(base(copie.objets[0]),base(copie.objets[1]));
  assert.deepEqual(etape(parite),etape(double));
  console.log('Profil SVG — volumes, orientation, courbes de Bézier, remplissages, îlots, fermeture, refus atomiques et plaque 41 vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
