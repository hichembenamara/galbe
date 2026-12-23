// Commandes du kit autonome, coins UV à la frontière et au centre de quatre texels.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const agent=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'estampe-'));
const image={largeur:2,hauteur:2,pixels:Buffer.from([255,0,0, 0,0,64, 64,0,255, 128,0,255]).toString('base64')};
const texture={action:'texturer',objet:1,image};
const uv={action:'projeterUV',objet:1,mode:'xy'};
const source={type:'texture',canal:'couleur',composante:'rouge',neutre:.5};
const hauteur={action:'champ',objet:1,nom:'Gravure',source,plage:[0,1],amplitude:8};
const creer={action:'fabriquer',recette:'@ grille 5 5 4 4'};
const lot=(...etapes)=>({action:'construire',etapes});
const sauver=nom=>({action:'exporter',nom:nom+'.galbescene'});
function session(lignes){
  const input=lignes.map(([revision,requete],id)=>JSON.stringify({revision,requete,id})).join('\n')+'\n';
  const reponses=execFileSync(process.execPath,[agent,'--session','--dossier','.'],{cwd:dir,input,encoding:'utf8',timeout:30000}).trim().split('\n').map(l=>JSON.parse(l));
  assert.equal(reponses.length,lignes.length);
  return reponses;
}
function lire(nom){return fs.readFileSync(path.join(dir,nom+'.galbescene'),'utf8')}
function base(nom){
  const s=JSON.parse(lire(nom)),b=s.objets[0].base;
  return s.bases?s.bases[b]:b;
}
try{
  const masque={action:'champ',objet:1,nom:'Masque',source:{type:'plan',centre:[0,0,0],direction:[1,0,0]},plage:[-2,2]};
  const a=lot({...hauteur,masque:'Masque'});
  const refus=[{...source,canal:'metal'},{...source,neutre:1.01},{...source,neutre:null},{...source,composante:'alpha'},
    {...source,canal:'toString'},{...source,nom:'surnumeraire'}].map(s=>[1,lot({...hauteur,source:s})]);
  const r=session([[0,lot(creer,uv,texture,masque)],[1,sauver('avant')],...refus,
    [1,{...a,action:'simuler',operation:'construire'}],[1,sauver('apresSimulation')],[1,a],[2,sauver('signe')],
    [2,{action:'annuler'}],[3,sauver('annulation')],[3,lot({...hauteur,source:{type:'texture',canal:'couleur'}})],[4,sauver('luminance')]]);
  for(const [i,t] of r.entries()){
    if(i>=2&&i<2+refus.length){assert(!t.ok);assert.equal(t.revision,1)}
    else assert(t.ok,t.erreur);
  }
  assert.equal(lire('avant'),lire('apresSimulation'));assert.equal(lire('avant'),lire('annulation'));
  assert.deepEqual(r.at(-8).rapport.etapes,r.at(-6).rapport.etapes);
  const b=base('signe'),l=base('luminance');
  assert.deepEqual(b.uv,base('avant').uv);assert.deepEqual(b.faces,l.faces);
  const champ=b.attributs.champs.find(c=>c.nom==='Gravure').valeurs;
  const ts=[.5,0,.5,1,.5],bleuLineaire=(64/255+.055)/1.055;
  for(let i=0;i<25;i++){
    const [x,y,z]=b.pos.slice(3*i,3*i+3),u=ts[x+2],v=ts[2-y],m=(x+2)/4;
    const rouge=((1-v)*(1-u)*255+v*(64+64*u))/255;
    assert(Math.abs(z-8*(rouge-.5)*m)<1e-12);
    assert(Math.abs(champ[i]-m*rouge)<1e-12);
    if(x===1&&y===1)assert(Math.abs(l.pos[3*i+2]-8*.0722*bleuLineaire**2.4)<1e-12);
  }
  const decaler={action:'transformerUV',objet:1,faces:[0],du:.25};
  const erreurs=session([[0,lot(creer,uv,texture,decaler,hauteur)],[0,lot(creer,hauteur)]]);
  assert.match(erreurs[0].erreur,/Hauteurs UV incompatibles/);
  assert.match(erreurs[1].erreur,/UV actifs/);
  for(const e of erreurs)assert.equal(e.revision,0);
  const [ex,sortie]=session([[0,require('../examples/Estampe.json')],[1,sauver('estampe')]]);
  assert(ex.ok&&sortie.ok,ex.erreur||sortie.erreur);
  const bilan=ex.rapport.etapes.find(e=>e.texture);
  assert.equal(bilan.texture.composante,'vert');assert.equal(bilan.deplacementMaxMm,5);
  assert(bilan.texture.plusDeTexelsQueDeSommets);
  const p=base('estampe').pos.filter((_,k)=>k%3===2);
  assert(Math.min(...p)<-4.9&&Math.max(...p)>4.9);assert.equal(p[0],0);
  console.log('Estampe, altitude signée, masque, filtrage UV, luminance, couture, simulation et annulation vérifiés.');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
