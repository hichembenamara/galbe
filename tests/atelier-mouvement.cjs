// Exerce les formes, le mouvement piloté et les deux exports GLB de Geste.json.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {pathToFileURL}=require("node:url");
const {env}=process,engine=process.argv[2]||"chromium";

async function main(){
  const navigateur=await require(env.PLAYWRIGHT||"playwright")[engine].launch({executablePath:env.BROWSER_PATH});
  try{
    const p=await navigateur.newPage({viewport:{width:1366,height:840}}),erreurs=[];
    p.on("dialog",d=>d.accept());p.on("pageerror",e=>erreurs.push(e.message));
    p.on("request",r=>{if(/^https?:/.test(r.url()))erreurs.push(r.url())});
    p.setDefaultTimeout(15000);
    const el=id=>p.locator("#"+id),clic=id=>el(id).click(),texte=id=>el(id).textContent();
    const sortie=async id=>{
      const [d]=await Promise.all([p.waitForEvent("download"),clic(id)]);
      return fs.readFileSync(await d.path());
    };
    const sauver=async()=>JSON.parse(await sortie("sauverScene"));
    const lireGLB=async id=>{
      const b=await sortie(id);
      assert.equal(b.toString("ascii",0,4),"glTF");
      return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
    };
    const ouvrir=async s=>{
      await el("fichierScene").setInputFiles({name:"Geste.galbescene",buffer:Buffer.from(JSON.stringify(s)),mimeType:"application/json"});
      await p.waitForFunction(()=>document.querySelector("#avertScene").textContent==="");
    };
    const exemple=JSON.parse(fs.readFileSync(path.join(__dirname,"../examples/Geste.json"),"utf8"));

    await p.goto(pathToFileURL(env.GALBE_HTML||path.resolve(__dirname,"../dist/galbe.html")).href);
    await p.waitForFunction(()=>document.querySelector("#stats").textContent.length);
    await clic("scene");await clic("supprScene");
    const vide=await sauver();assert.deepEqual(vide.objets,[]);
    await p.locator("summary").filter({hasText:"Construction JSON"}).click();
    await el("lotScene").fill(JSON.stringify({action:"simuler",operation:"construire",etapes:exemple.etapes}));
    await el("videScene").check();await clic("essaiLot");
    assert.match(await texte("bilanLot"),/^Simulation/);assert.deepEqual(await sauver(),vide);

    await el("lotScene").fill(JSON.stringify(exemple));await clic("validerLot");
    const scene=await sauver(),objet=scene.objets[0];
    assert.equal(scene.galbeScene,10);assert.equal(scene.objets.length,1);
    assert.equal(objet.formes.length,1);assert.equal(objet.formes[0].nom,"Éminence thénar");
    assert.equal(objet.mouvement.actions.length,2);assert.equal(objet.mouvement.pilotes.length,5);
    assert.equal(objet.squelette.os.length,21);
    await el("axeTemps").evaluate(n=>{n.value="1";n.dispatchEvent(new Event("input",{bubbles:true}))});
    assert.equal(+await el("axeTemps").inputValue(),1);
    const pose=await lireGLB("glbScene"),anime=await lireGLB("glbAnime");
    assert.equal(pose.asset.version,"2.0");assert.equal(pose.animations,undefined);assert.equal(pose.skins,undefined);
    assert.equal(pose.meshes[0].primitives[0].targets,undefined);
    assert.equal(anime.asset.version,"2.0");assert.equal(anime.skins.length,1);
    assert.equal(anime.skins[0].joints.length,21);
    assert.equal(anime.meshes[0].primitives[0].targets.length,1);
    assert(anime.animations[0].channels.some(c=>c.target.path==="weights"));
    assert(anime.animations[0].channels.some(c=>c.target.path==="rotation"));

    await ouvrir(scene);
    const recharge=await sauver();assert.equal(recharge.galbeScene,10);
    assert.deepEqual(recharge.objets[0].formes,objet.formes);
    assert.deepEqual(recharge.objets[0].mouvement,objet.mouvement);
    await el("videScene").uncheck();
    const avantRefus=await sauver(),cycle=structuredClone(objet.mouvement);
    cycle.pilotes[0]={source:"os.20.x",canal:"os.19.x",facteur:0.56};
    cycle.pilotes[1]={source:"os.19.x",canal:"os.20.x",facteur:0.56};
    await el("lotScene").fill(JSON.stringify({action:"construire",etapes:[{action:"mixer",objet:1,...cycle}]}));
    await clic("validerLot");assert.match(await texte("avertScene"),/cycle de pilotes/i);
    assert.deepEqual(await sauver(),avantRefus);
    assert.deepEqual(erreurs,[]);console.log(engine,"Geste.json, simulation, V10, pose GLB, mouvements/forme animés et refus atomique OK");
  }finally{await navigateur.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
