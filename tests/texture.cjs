// Les images d'une scène sont autonomes, partagées et strictement bornées.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {spawnSync}=require('node:child_process');
for(const nom of ['rendu','animation','modificateurs','uv','texture','scene','commande','glb','elements'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../studio',nom+'.js'),'utf8'),{filename:nom+'.js'});

const a=objetScene(1,'Plan',primitiveScene('plan')),b=objetScene(2,'Cube',primitiveScene('cube'));
const depart={galbeScene:1,actif:1,objets:[a,b]};
const image={largeur:2,hauteur:1,pixels:'/wAAAP8A'},ordre={objet:1,image};
const sim=commandeMaillage(depart,{...ordre,action:'simuler',operation:'texturer'});
assert.equal(sim.scene,depart);assert.equal(sim.rapport.applique,false);
const pose=commandeMaillage(depart,{...ordre,action:'texturer'});
assert.deepEqual(sim.apercu,pose.scene);assert(pose.rapport.carteCreee);
assert.deepEqual([...pose.scene.objets[0].base.uv],[0,0,1,0,1,1,0,0,1,1,0,1]);
assert.deepEqual([...pose.scene.objets[0].texture.pixels],[255,0,0,0,255,0]);
const partager={action:'texturer',objet:2,source:1};
const scene=commandeMaillage(pose.scene,partager).scene;
const json=ecrireScene(scene),s=JSON.parse(json),retour=lireScene(json);
assert.deepEqual(s.textures,[image]);assert.equal(s.galbeScene,4);
assert.equal(retour.objets[0].texture,retour.objets[1].texture);
assert.equal(ecrireScene(retour),json);
assert.deepEqual(commandeMaillage(retour,{action:'inspecter'}).rapport.objets[0].texture,{largeur:2,hauteur:1,damier:false});
assert.equal(a.texture,undefined);assert.equal(b.base.uv,undefined);
const ancien=commandeMaillage(pose.scene,{action:'texturer',objet:1,source:null}).scene;
assert.equal(ancien.galbeScene,2);assert.equal(ancien.objets[0].base,pose.scene.objets[0].base);
assert.equal(JSON.parse(ecrireScene(ancien)).textures,undefined);
for(const modif of [o=>o.textures.push(image),o=>delete o.textures,o=>o.textures=null,
    o=>o.textures[0].url='https://invalid.invalid',o=>o.textures[0].pixels='!wAAAP8A',
    o=>o.textures[0].pixels='/w==',o=>o.textures[0].largeur=1.5,o=>o.textures[0].hauteur=2049,
    o=>o.objets[0].texture='0',o=>o.objets[0].texture=-1,o=>o.objets[0].texture=1,
    o=>o.objets[0].base=a.base,o=>o.galbeScene=2]){
  const o=JSON.parse(json);modif(o);assert.throws(()=>lireScene(JSON.stringify(o)));
}
for(const err of [{source:2},{source:null},{source:0},{source:1,image},{image:{...image,hauteur:0}},
    {source:'1'},{image:null},{url:'file:///tmp/test'},{image,indices:[]},{}])
  assert.throws(()=>commandeMaillage(depart,{action:'texturer',objet:1,...err}));
const m={largeur:137,hauteur:97,pixels:Uint8Array.from({length:137*97*3},(_,i)=>i%251)};
const enc=encoderTextures({objets:[{texture:m}]}).textures[0];
assert.equal(enc.pixels,Buffer.from(m.pixels).toString('base64'));assert.deepEqual(lireTexture(enc),m);
const grand={largeur:2048,hauteur:2048,pixels:new Uint8Array(2048*2048*3)};
const avec=texture=>({...pose.scene,objets:[{...pose.scene.objets[0],texture}]});
const lourd={...scene,objets:scene.objets.map(o=>({...o,texture:{...grand}}))};
verifierScene(lourd);
assert.throws(()=>verifierScene({...lourd,objets:[...lourd.objets,{...pose.scene.objets[0],id:3}]}),/24 Mio/);
assert.throws(()=>verifierScene(avec({...grand,pixels:new Uint8Array(1)})),/pixels/);
const h=historiqueScene();
for(let i=0;i<8;i++)h.changer(avec({...grand,pixels:grand.pixels.slice()}));
let annulations=0;while(h.peutAnnuler){h.annuler();annulations++}
assert.equal(annulations,4);
const png=Buffer.from('89504e470d0a1a0a0000000d4948445200000040000000200802000000000000000000000049454e44ae426082','hex');
assert.deepEqual(enteteTexture(png),{type:'image/png',w:64,h:32});
png.writeUInt32BE(20000,16);assert.throws(()=>enteteTexture(png),/mégapixels/);
for(const b of [Buffer.alloc(0),Buffer.from('<svg></svg>'),Buffer.from('ffd8ffe00000ffd9','hex')])
  assert.throws(()=>enteteTexture(b),/PNG/);
if(process.env.EXPORT_DIR){
  const dossier=process.env.EXPORT_DIR;
  for(const moteur of ['chromium','webkit']){
    const pre=path.join(dossier,moteur+'-texture.'),texte=fs.readFileSync(pre+'galbescene','utf8');
    const lu=lireScene(texte);assert.equal(ecrireScene(lu),texte);
    const outil=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
    const cli=spawnSync(process.execPath,[outil,pre+'galbescene'],{input:'',encoding:'utf8'});
    assert.equal(cli.status,0,cli.stdout+cli.stderr);
    assert.deepEqual(JSON.parse(cli.stdout).objets[0].texture,{largeur:64,hauteur:32,damier:false});

  }
}
console.log('Textures de scène, limites, versions, identité, historique et commandes OK');
