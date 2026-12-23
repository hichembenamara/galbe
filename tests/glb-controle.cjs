const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');

const metre=1/1024,mm=1000*metre;

// Actif tiers fabriqué uniquement selon glTF 2.0, en mètres, Y vers le haut.
// Les cotes dyadiques restent exactes dans les accesseurs FLOAT, y compris au contact.
function pinceGLB(){
  const blocs=[],bufferViews=[],accessors=[],meshes=[];
  let longueur=0;
  function acces(lignes,indices=false,target){
    const type=lignes[0].length===3?'VEC3':'SCALAR';
    const valeurs=lignes.flat(),taille=indices?2:4;
    const octets=Buffer.alloc(Math.ceil(valeurs.length*taille/4)*4);
    valeurs.forEach((v,i)=>indices?octets.writeUInt16LE(v,i*taille):octets.writeFloatLE(v,i*taille));
    const bufferView=bufferViews.length;
    bufferViews.push({buffer:0,byteOffset:longueur,byteLength:valeurs.length*taille,target});
    blocs.push(octets);
    longueur+=octets.length;
    const min=lignes[0].map((_,k)=>Math.min(...lignes.map(v=>v[k])));
    const max=lignes[0].map((_,k)=>Math.max(...lignes.map(v=>v[k])));
    return accessors.push({bufferView,componentType:indices?5123:5126,count:lignes.length,type,min,max})-1;
  }
  function prisme(name,profil,demiProfondeur,material){
    const points=[-demiProfondeur,demiProfondeur].flatMap(z=>profil.map(([x,y])=>[x*metre,y*metre,z*metre]));
    const n=profil.length,faces=[];
    for(let i=1;i<n-1;i++)faces.push(0,i+1,i,n,n+i,n+i+1);
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      faces.push(i,j,n+j,i,n+j,n+i);
    }
    const POSITION=acces(points,false,34962),indices=acces(faces.map(i=>[i]),true,34963);
    return meshes.push({name,primitives:[{attributes:{POSITION},indices,material}]})-1;
  }
  const carter=prisme('Carter',[
    [-22,18],[22,18],[24,20],[24,29],[21,32],[-21,32],[-24,29],[-24,20]
  ],10,0);
  const doigt=prisme('Mors',[
    [-3,-12],[3,-12],[4,-10],[4,18],[-4,18],[-4,-10]
  ],5,1);
  const cube=prisme('Cube',[[-8,-8],[8,-8],[8,8],[-8,8]],8,2);
  const temps=acces([[0],[1],[2]]);
  const position=(s,x)=>[s*x*metre,0,0];
  const samplers=[-1,1].map(s=>({input:temps,output:acces([9,12,16].map(x=>position(s,x))),interpolation:'LINEAR'}));
  const channels=samplers.map((_,i)=>({sampler:i,target:{node:i+1,path:'translation'}}));
  const matiere=(name,rgb,metallicFactor)=>({name,pbrMetallicRoughness:{
    baseColorFactor:[...rgb,1],metallicFactor,roughnessFactor:.4
  }});
  const doc={asset:{version:'2.0',generator:'Pince de métrologie JS'},scene:0,scenes:[{nodes:[0,3]}],
    nodes:[{name:'Corps de pince',mesh:carter,children:[1,2]},
      {name:'Mors gauche',mesh:doigt,translation:position(-1,9)},
      {name:'Mors droit',mesh:doigt,translation:position(1,9)},{name:'Pièce cubique',mesh:cube}],
    materials:[matiere('Aluminium',[.3,.34,.38],.8),matiere('Acier',[.09,.12,.15],.9),
      matiere('Pièce orange',[.9,.26,.03],.15)],
    animations:[{name:'Ouverture des mors',channels,samplers}],meshes,accessors,bufferViews,buffers:[{byteLength:longueur}]};
  const json=Buffer.from(JSON.stringify(doc)),jsonLongueur=Math.ceil(json.length/4)*4;
  const entete=Buffer.alloc(20),enteteBin=Buffer.alloc(8);
  entete.write('glTF');entete.writeUInt32LE(2,4);entete.writeUInt32LE(28+jsonLongueur+longueur,8);
  entete.writeUInt32LE(jsonLongueur,12);entete.write('JSON',16);
  enteteBin.writeUInt32LE(longueur);enteteBin.write('BIN\0',4);
  return Buffer.concat([entete,json,Buffer.alloc(jsonLongueur-json.length,32),enteteBin,...blocs]);
}

function verifier(dossier){
  const moteur=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
  function session(source,ordres){
    const input=ordres.map(([requete,revision,controles],id)=>JSON.stringify({id,requete,revision,controles})).join('\n')+'\n';
    const r=spawnSync(process.execPath,[moteur,'--session',source,'--dossier','.'],{cwd:dossier,input,encoding:'utf8',timeout:60000});
    assert.ifError(r.error);assert.equal(r.status,0,r.stderr||r.stdout);
    const reponses=r.stdout.trim().split('\n').map(l=>JSON.parse(l));
    assert.deepEqual(reponses.map(x=>x.id),ordres.map((_,i)=>i));
    return reponses;
  }
  const source='Pince.glb',corrige='Corrige.glb';
  fs.writeFileSync(path.join(dossier,source),pinceGLB());
  const temps=[0,1,1.5,2],doigts=[2,3],mesure=objet=>({action:'mesurerContact',entre:[objet,4],temps});
  const mesures=doigts.map(mesure),controles=mesures.map(q=>({...q,sansPenetration:true}));
  // La première correction laisse le mors droit en pénétration, après le déplacement valide du gauche.
  function correction(valide,simulation){
    const etapes=doigts.flatMap((objet,i)=>{
      const cles=[valide||i===0?12:10,12,16].map((x,t)=>({t,p:[(i?1:-1)*x*mm,0,0],s:[1,1,1],r:[0,0,0]}));
      return [{action:'retirerMouvement',objet},{action:'regler',objet,p:cles[0].p,cles}];
    });
    return simulation?{action:'simuler',operation:'construire',etapes}:{action:'construire',etapes};
  }
  function succes(reponse,revision){
    assert.equal(reponse.ok,true,JSON.stringify(reponse));assert.equal(reponse.revision,revision);
    return reponse.rapport;
  }
  function refus(reponse,revision){
    assert.equal(reponse.ok,false,JSON.stringify(reponse));assert.equal(reponse.revision,revision);
    assert(reponse.erreur);
  }
  function verifierMesure(rapport,i,valide){
    assert.equal(rapport.action,'mesurerContact');assert.deepEqual(rapport.entre,mesures[i].entre);
    assert.equal(rapport.inclusion,true);assert.equal(rapport.margeMm,0);
    assert.deepEqual(rapport.poses.map(p=>p.temps),temps);
    assert.deepEqual(rapport.poses.map(p=>p.etat),[valide?'contact':'croisement','contact','separe','separe']);
    for(const [j,p] of rapport.poses.entries()){
      const attendu=[0,0,2*mm,4*mm][j];
      assert(Math.abs(p.distanceMm-attendu)<1e-5,JSON.stringify(p));
      assert.equal(p.faces.length,2);
      p.faces.forEach((f,k)=>assert(Number.isInteger(f)&&f>=0&&f<(k?12:20),JSON.stringify(p)));
    }
  }
  const etat={action:'etat'},exporter={action:'exporter',nom:corrige};
  const commandes=mesures.map(q=>[q]);
  const reponses=session(source,[
    [etat],...commandes,[correction(false,true),0,controles],[correction(false,false),0,controles],[etat],...commandes,
    [correction(true,true),0,controles],...commandes,[correction(true,false),0,controles],...commandes,[exporter,1]
  ]);
  assert.equal(succes(reponses[0],0).objets,4);
  const avant=reponses.slice(1,3).map(r=>succes(r,0));
  avant.forEach((rapport,i)=>verifierMesure(rapport,i,false));
  for(const reponse of reponses.slice(3,5)){
    refus(reponse,0);assert.match(reponse.erreur,/croisement/);
  }
  assert.equal(succes(reponses[5],0).annuler,false);
  assert.deepEqual(reponses.slice(6,8).map(r=>succes(r,0)),avant);
  const simulation=succes(reponses[8],0).controles;
  assert.equal(simulation.length,2);
  simulation.forEach((rapport,i)=>verifierMesure(rapport,i,true));
  assert.deepEqual(reponses.slice(9,11).map(r=>succes(r,0)),avant);
  assert.deepEqual(succes(reponses[11],1).controles,simulation);
  const apres=reponses.slice(12,14).map(r=>succes(r,1));
  apres.forEach((rapport,i)=>verifierMesure(rapport,i,true));
  assert.equal(succes(reponses[14],1).octets,fs.statSync(path.join(dossier,corrige)).size);

  const ouvert={action:'construire',etapes:[{action:'supprimerFaces',objet:4,faces:[0]}]};
  const aDistance={...mesures[0],temps:2};
  const reprise=session(corrige,[...commandes,[ouvert,0],[aDistance],[{...aDistance,inclusion:false}]]);
  reprise.slice(0,2).forEach((r,i)=>verifierMesure(succes(r,0),i,true));
  succes(reprise[2],1);refus(reprise[3],1);
  const surface=succes(reprise[4],1);
  assert.equal(surface.inclusion,false);assert.equal(surface.poses[0].etat,'separe');
  assert(Math.abs(surface.poses[0].distanceMm-4*mm)<1e-5);
}

if(process.argv[2]){
  fs.writeFileSync(process.argv[2],pinceGLB(),{flag:'wx'});
}else{
  const dossier=fs.mkdtempSync(path.join(os.tmpdir(),'galbe-pince-'));
  try{verifier(dossier);console.log('Pince GLB externe, jeu des deux mors, correction atomique, réimport et surface ouverte OK.')}
  finally{fs.rmSync(dossier,{recursive:true,force:true})}
}
