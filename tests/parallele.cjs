'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const {join, resolve} = require('node:path');
const {tmpdir} = require('node:os');
const {spawnSync} = require('node:child_process');

const rendu = resolve(process.env.GALBE_RENDU || join(__dirname, '../dist/galbe-rendu.cjs'));
const dossier = fs.mkdtempSync(join(tmpdir(), 'galbe-parallele-'));
const manifeste = 'Film.galbemontage', source = 'Plateau.galbescene';
const fichier = nom => join(dossier, nom);
const camera = {nom:'Face', position:[0,-100,0], cible:[0,0,0], capteur:36, focale:40, roulis:0};
const cle = (t,x) => ({t, p:[x,0,0], r:[0,0,0], s:[1,1,1]});
const scene = {galbeScene:11, prochainObjet:2, actif:1,
  bases:[{pos:[-5,0,-5,5,0,-5,0,0,5], faces:[0,1,2]}],
  objets:[{id:1, nom:'Plaque', groupe:'Collection', parent:0, visible:true, p:[0,0,0], r:[0,0,0], s:[1,1,1],
    pile:[], cles:[cle(0,-12),cle(1,12)], base:0, rgb:[40,50,180], metal:0, rough:.65}],
  vue:{az:0, el:.4, zoom:.8, pan:[0,0], mid:[0,0,0], diam:60, t:0, soleil:-90, largeur:512, fond:'transparent'},
  plateau:{camera, lumieres:[], environnement:{rgb:[170,180,210], intensite:.55, sol:false}}};
const trait = {points:[{objet:1,sommet:0}], largeur:3, rgb:[255,0,0]};
const plan = {source, images:4, camera, obturateur:180, pasTemporels:2, traits:[trait]};
const projet = {largeur:32, fps:12, plans:[plan,
  {...plan, debut:.5, croise:2, traits:[{...trait,rgb:[0,0,255]}]}],
  pistes:[{debut:0, duree:.5, onde:'sinus', frequence:440, gain:.3}]};

function cli(args, succes = true, precharger = []) {
  const avant = fs.readdirSync(dossier).sort();
  const r = spawnSync(process.execPath, [...precharger,rendu,...args], {cwd:dossier, encoding:'utf8', timeout:60000});
  assert.ifError(r.error);
  assert.equal(r.status, succes ? 0 : 1, args.join(' ')+'\n'+(r.stderr || r.stdout));
  const rapport = JSON.parse(r.stdout);
  assert.equal(rapport.ok, succes);
  if (!succes) {
    assert.equal(typeof rapport.erreur, 'string');
    assert.deepEqual(fs.readdirSync(dossier).sort(), avant, 'Sortie ou temporaire après refus');
  }
  return rapport;
}

try {
  fs.writeFileSync(fichier(source), JSON.stringify(scene));
  fs.writeFileSync(fichier(manifeste), JSON.stringify(projet));
  const serie = cli([manifeste,'--sortie','Serie.avi']);
  const avi = fs.readFileSync(fichier('Serie.avi'));
  assert.equal(avi.toString('ascii',8,12), 'AVI ');
  assert.equal(serie.images, 6);
  assert.equal(serie.transitions[0].type, 'fonduCroise');
  assert.equal(serie.echantillonsAudio, 24000);
  const piste = avi.indexOf('01wb', avi.indexOf('movi')+4);
  assert(piste > 0);
  assert(avi.subarray(piste+8,piste+8+avi.readUInt32LE(piste+4)).some(v=>v!==0));
  for (const p of serie.plans) {
    assert.equal(p.pasTemporels, 2);
    const points = p.suivi.map(traits=>traits[0].points[0]);
    assert.equal(points.length, 4);
    assert(points.every(point=>point.visible && point.dansCadre));
    assert(Math.abs(points[3].x-points[0].x) > .1);
  }
  delete serie.sortie;
  for (const n of ['1','2','3','4']) {
    const nom = 'Film-'+n+'.avi';
    const rapport = cli([manifeste,'--sortie',nom,'--travailleurs',n]);
    delete rapport.sortie;
    assert.deepEqual(rapport, serie, 'Rapport avec '+n+' travailleurs');
    assert(avi.equals(fs.readFileSync(fichier(nom))), 'AVI avec '+n+' travailleurs');
  }
  const refus = [manifeste,'--sortie','Refus.avi','--travailleurs'];
  // Le parent a déjà validé la source. Seuls les lecteurs parallèles la voient changer.
  fs.writeFileSync(fichier('ecart.cjs'), `
    if(!require('node:worker_threads').isMainThread){
      const fs=require('node:fs'),lire=fs.readSync;
      fs.readSync=function(fd,b,...args){
        const n=lire(fd,b,...args);
        if(n)b[0]^=1;
        return n;
      };
    }`);
  assert.match(cli([...refus,'4'],false,['--require','./ecart.cjs']).erreur,/Source modifiée/);
  cli([manifeste,'--verifier','--travailleurs','2'],false);
  cli([source,'--sortie','Image.png','--travailleurs','2'],false);
  fs.writeFileSync(fichier('Lourd.galbemontage'), JSON.stringify({...projet,largeur:1600,echantillons:96}));
  cli(['Lourd.galbemontage',...refus.slice(1),'4'],false);
  for (const n of ['0','5','1.5','x']) cli([...refus,n], false);
  cli(refus, false);
  cli([manifeste,'--verifier','--travailleurs','2'], false);
  cli([source,'--sortie','Refus.png','--travailleurs','2'], false);
  fs.writeFileSync(fichier('Occupe.avi'), 'conserver');
  cli([manifeste,'--sortie','Occupe.avi','--travailleurs','4'], false);
  assert.equal(fs.readFileSync(fichier('Occupe.avi'),'utf8'), 'conserver');
  fs.writeFileSync(fichier(manifeste), JSON.stringify({...projet,plans:[plan,{...plan,source:'Absent.galbescene'}]}));
  cli([...refus,'4'], false);
  console.log('AVI et rapports identiques en série et avec 1 à 4 travailleurs. Refus sans résidu.');
} finally {
  fs.rmSync(dossier, {recursive:true,force:true});
}
