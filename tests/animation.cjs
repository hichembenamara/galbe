const assert=require('node:assert/strict');
const vm=require('node:vm');
const zlib=require('node:zlib');
const fs=require('node:fs');
const {types}=require('node:util');
const contexte=vm.createContext({Blob});
vm.runInContext(fs.readFileSync(__dirname+'/../studio/rendu.js','utf8'),contexte);
const {preparer,interpoler,transformer,creerAPNG}=vm.runInContext(
  fs.readFileSync(__dirname+'/../studio/animation.js','utf8')+'\n({preparer,interpoler,transformer,creerAPNG})',contexte);

// Les tableaux viennent d'un autre contexte : comparer les valeurs, pas les prototypes.
const proche=(a,b,eps=1e-9)=>{
  assert.equal(a.length,b.length);
  for(let i=0;i<a.length;i++) assert(Math.abs(a[i]-b[i])<=eps,`indice ${i} : ${a[i]} au lieu de ${b[i]}`);
};
const pose=o=>({az:0,el:0,zoom:1,pan:[0,0],rot:[0,0,0],pos:[0,0,0],scale:1,...o});
const PI=Math.PI, sans=({t,...p})=>p;

// --- interpoler ---
assert.equal(interpoler([],1,'linear'),null);
const A={t:1,...pose({az:3,el:0,zoom:1,pan:[0,10],rot:[0,0,0],pos:[0,0,0],scale:1})};
const B={t:3,...pose({az:-3,el:1,zoom:3,pan:[4,20],rot:[0,0,2*PI],pos:[10,-20,30],scale:2})};
const C={t:4,...pose({az:-3+4*PI,el:1,zoom:3,pan:[4,20],rot:[0,0,-4*PI],pos:[0,0,0],scale:1})};
const avant=JSON.stringify([A,B,C]);
const seule=interpoler([A],99,'smooth');
assert.deepEqual(JSON.parse(JSON.stringify(seule)),sans(A));
assert(seule!==A && seule.pan!==A.pan && seule.rot!==A.rot && seule.pos!==A.pos);
seule.pan[0]=77; seule.rot[2]=77;
for(const mode of ['linear','smooth','step']) {
  assert.equal(JSON.stringify(interpoler([A,B,C],-5,mode)),JSON.stringify(sans(A)),'borne basse');
  assert.equal(JSON.stringify(interpoler([A,B,C],NaN,mode)),JSON.stringify(sans(A)),'temps invalide');
  assert.equal(JSON.stringify(interpoler([A,B,C],9,mode)),JSON.stringify(sans(C)),'borne haute');
  assert.equal(JSON.stringify(interpoler([A,B,C],3,mode)),JSON.stringify(sans(B)),'sur une clé');
}
const m=interpoler([A,B,C],2,'linear');
// De 3 à -3 rad, le chemin court passe par pi et non par zéro.
proche([m.az],[3+(2*PI-6)/2]);
proche([Math.cos(m.az),Math.sin(m.az)],[-1,0]);
// Un tour complet de l'objet reste un tour : la moitié du temps donne un demi-tour.
proche(m.rot,[0,0,PI]);
proche([m.el,m.zoom,m.scale,...m.pan,...m.pos],[.5,2,1.5,2,15,5,-10,15]);
const n=interpoler([A,B,C],3.5,'linear');
proche([n.az],[-3]);          // 4 pi d'écart pour la caméra : aucun mouvement
proche(n.rot,[0,0,-PI]);      // 6 pi d'écart pour l'objet : trois tours, donc 3 pi en une demi-durée
proche([interpoler([A,B,C],1.5,'smooth').zoom],[1+2*.15625]);
proche([interpoler([A,B,C],2,'smooth').zoom],[2]);
assert.equal(JSON.stringify(interpoler([A,B,C],2.99,'step')),JSON.stringify(sans(A)));
// Deux clés au même instant : coupe franche, sans division par zéro.
const D={...B,t:1};
assert.equal(JSON.stringify(interpoler([A,D],1,'linear')),JSON.stringify(sans(D)));
assert.throws(()=>interpoler([A,B],2,'cubic'),/Mode/);
assert.equal(JSON.stringify([A,B,C]),avant,'les clés ne sont pas modifiées');

// --- transformer ---
// Tétraèdre à arêtes vives : ses normales par coin sont celles des faces.
const mesh=preparer(new Float64Array([0,0,0, 4,0,0, 0,3,0, 0,0,2]),new Uint32Array([0,2,1, 0,1,3, 0,3,2, 1,2,3]));
proche(mesh.mid,[2,1.5,1]);
const copie={pos:Array.from(mesh.pos),norm:Array.from(mesh.norm),mid:[...mesh.mid],size:[...mesh.size]};
assert.equal(transformer(mesh,pose({az:1,el:1,zoom:3,pan:[5,5]}),[1,1,1]),mesh,'identité');
assert.equal(transformer(mesh,pose({scale:.5}),[2,2,2]),mesh,'identité composée');
const sommet=(r,i)=>Array.from(r.pos.subarray(3*i,3*i+3));
// X puis Y puis Z, autour du milieu.
proche(sommet(transformer(mesh,pose({rot:[PI/2,0,PI/2]}),[1,1,1]),1),[1,3.5,-.5],1e-12);
// L'échelle par axe s'applique dans le repère de l'objet, avant la rotation.
proche(sommet(transformer(mesh,pose({rot:[0,0,PI/2]}),[2,1,1]),1),[3.5,5.5,0],1e-12);
const pousse=transformer(mesh,pose({scale:2,pos:[10,20,30]}),[1,1,1]);
proche(sommet(pousse,0),[8,18.5,29]);
proche(pousse.mid,[12,21.5,31]);
proche(pousse.size,[8,6,4]);
proche(pousse.norm,mesh.norm,1e-6);
// Normale de la face z=0 après un quart de tour sur X : -z devient +y.
proche(Array.from(transformer(mesh,pose({rot:[PI/2,0,0]}),[1,1,1]).norm.subarray(0,3)),[0,1,0],1e-6);
// Un tour complet explicite ramène la pièce sur elle-même.
proche(transformer(mesh,pose({rot:[2*PI,-2*PI,4*PI]}),[1,1,1]).pos,mesh.pos,1e-12);
// Référence indépendante : bornes et normales recalculées sur les positions transformées.
for(const [rot,facteurs,scale,pos] of [
  [[.3,-1.1,2.4],[1,1,1],1,[0,0,0]], [[0,0,0],[2,1,.5],1,[0,0,0]], [[1.2,.7,-2.9],[.4,3,1.5],1.7,[-12,5,40]],
  [[7,-9,13],[1,2.5,1],.3,[1,2,3]]]) {
  const r=transformer(mesh,pose({rot,scale,pos}),facteurs), ref=preparer(r.pos,r.faces);
  assert(r!==mesh && r.pos!==mesh.pos && r.norm!==mesh.norm);
  assert(types.isFloat64Array(r.pos) && types.isFloat32Array(r.norm));
  assert.equal(r.faces,mesh.faces);
  proche(r.norm,ref.norm,2e-6);
  proche(r.mid,ref.mid);
  proche(r.size,ref.size);
  for(let i=0;i<r.norm.length;i+=3) proche([Math.hypot(r.norm[i],r.norm[i+1],r.norm[i+2])],[1],1e-6);
}
assert.throws(()=>transformer(mesh,pose({}),[0,1,1]),/invalides/);
assert.throws(()=>transformer(mesh,pose({scale:-1}),[1,1,1]),/invalides/);
assert.throws(()=>transformer(mesh,pose({pos:[0,NaN,0]}),[1,1,1]),/invalides/);
proche(mesh.pos,copie.pos,0); proche(mesh.norm,copie.norm,0); proche(mesh.mid,copie.mid,0); proche(mesh.size,copie.size,0);

// --- creerAPNG ---
const SIG=Buffer.from([137,80,78,71,13,10,26,10]);
const u32=v=>{const b=Buffer.alloc(4); b.writeUInt32BE(v); return b;};
// Somme de contrôle de zlib : indépendante de celle du module testé.
const bloc=(type,data)=>{
  const corps=Buffer.concat([Buffer.from(type,'latin1'),data]);
  return Buffer.concat([u32(data.length),corps,u32(zlib.crc32(corps))]);
};
const brut=(w,h,valeur)=>{
  const o=Buffer.alloc(h*(1+4*w));
  for(let y=0;y<h;y++) for(let x=0;x<4*w;x++) o[y*(1+4*w)+1+x]=(valeur*31+x*7+y*13)&255;
  return o;
};
// PNG RVBA 8 bits ; `coupe` répartit les pixels sur deux blocs IDAT, comme le font les navigateurs.
const png=(w,h,valeur,coupe=0)=>{
  const z=zlib.deflateSync(brut(w,h,valeur));
  const idat=coupe ? [z.subarray(0,coupe),z.subarray(coupe)] : [z];
  return new Uint8Array(Buffer.concat([SIG,bloc('IHDR',Buffer.concat([u32(w),u32(h),Buffer.from([8,6,0,0,0])])),
    bloc('pHYs',Buffer.from([0,0,11,19,0,0,11,19,1])),...idat.map(d=>bloc('IDAT',d)),
    bloc('tEXt',Buffer.from('Comment\0essai','latin1')),bloc('IEND',Buffer.alloc(0))]));
};
const lire=o=>{
  assert(o.subarray(0,8).equals(SIG));
  const blocs=[];
  let p=8;
  while(p<o.length) {
    const taille=o.readUInt32BE(p);
    assert.equal(o.readUInt32BE(p+8+taille),zlib.crc32(o.subarray(p+4,p+8+taille)),'somme de contrôle');
    blocs.push({type:o.toString('latin1',p+4,p+8),data:o.subarray(p+8,p+8+taille)});
    p+=12+taille;
  }
  assert.equal(p,o.length);
  return blocs;
};

(async()=>{
  for(const [fps,num,den] of [[12,1,12],[12.5,80,1000],[.5,2000,1000]]) {
    const W=5,H=3,coupes=[4,0,7,0], apng=creerAPNG(coupes.length,fps);
    coupes.forEach((coupe,i)=>assert.equal(apng.ajouter(png(W,H,i,coupe)),undefined));
    assert.throws(()=>apng.ajouter(png(W,H,9)),/déjà/);
    const blob=apng.finir();
    assert.equal(blob.type,'image/apng');
    const blocs=lire(Buffer.from(await blob.arrayBuffer()));
    assert.equal(blocs.map(b=>b.type).join(' '),
      'IHDR acTL pHYs fcTL IDAT IDAT fcTL fdAT fcTL fdAT fdAT fcTL fdAT IEND');
    assert(blocs[0].data.equals(Buffer.concat([u32(W),u32(H),Buffer.from([8,6,0,0,0])])));
    assert(blocs[1].data.equals(Buffer.concat([u32(coupes.length),u32(0)])),'nombre d’images, boucle infinie');
    // Décodage selon la spécification APNG : numéros de séquence continus, image entière à chaque pas.
    let seq=0;
    const images=[];
    for(const {type,data} of blocs) {
      if(type==='fcTL') {
        assert.equal(data.length,26);
        assert.deepEqual([0,4,8,12,16].map(p=>data.readUInt32BE(p)),[seq++,W,H,0,0]);
        assert.deepEqual([data.readUInt16BE(20),data.readUInt16BE(22),data[24],data[25]],[num,den,0,0]);
        images.push([]);
      } else if(type==='IDAT') {
        assert.equal(images.length,1);
        images[0].push(data);
      } else if(type==='fdAT') {
        assert.equal(data.readUInt32BE(0),seq++);
        images.at(-1).push(data.subarray(4));
      }
    }
    assert.equal(images.length,coupes.length);
    images.forEach((morceaux,i)=>assert(zlib.inflateSync(Buffer.concat(morceaux)).equals(brut(W,H,i)),`pixels de l’image ${i}`));
  }
  // Une image seule donne un PNG lisible partout, avec ses blocs d'animation.
  const seul=creerAPNG(1,30,false);
  seul.ajouter(png(2,2,1));
  const unique=lire(Buffer.from(await seul.finir().arrayBuffer()));
  assert.equal(unique.map(b=>b.type).join(' '),'IHDR acTL pHYs fcTL IDAT IEND');
  assert.equal(unique[1].data.readUInt32BE(4),1,'une seule lecture');

  for(const [nombre,fps] of [[0,12],[1.5,12],[2,0],[2,-1],[2,NaN],[2,Infinity],[2,70000],[2,.001],[2,2000.5]])
    assert.throws(()=>creerAPNG(nombre,fps),/invalide/,`${nombre} images à ${fps}`);
  const refus=creerAPNG(3,12);
  assert.throws(()=>refus.finir(),/manque/);
  assert.throws(()=>refus.ajouter(new Uint8Array(64)),/PNG attendue/);
  assert.throws(()=>refus.ajouter(png(4,4,0).subarray(0,60)),/tronqué/);
  const abime=png(4,4,0); abime[60]^=1;
  assert.throws(()=>refus.ajouter(abime),/corrompu/);
  refus.ajouter(png(4,4,0));
  assert.throws(()=>refus.ajouter(png(4,5,1)),/partager/);
  const gris=Buffer.from(png(4,4,1)); gris[25]=2; u32(zlib.crc32(gris.subarray(12,29))).copy(gris,29);
  assert.throws(()=>refus.ajouter(new Uint8Array(gris)),/partager/);
  // Un refus ne laisse aucune trace : la suite reste utilisable.
  refus.ajouter(png(4,4,1)); refus.ajouter(png(4,4,2));
  assert.equal(lire(Buffer.from(await refus.finir().arrayBuffer())).filter(b=>b.type==='fcTL').length,3);

  // Limite de 128 Mio au bit près : 115 octets d'habillage pour une image d'un seul bloc.
  const LIMITE=128*2**20;
  const gros=taille=>new Uint8Array(Buffer.concat([SIG,bloc('IHDR',Buffer.concat([u32(1),u32(1),Buffer.from([8,6,0,0,0])])),
    bloc('IDAT',Buffer.alloc(taille)),bloc('IEND',Buffer.alloc(0))]));
  const plein=creerAPNG(1,12);
  plein.ajouter(gros(LIMITE-115));
  assert.equal(plein.finir().size,LIMITE);
  assert.throws(()=>creerAPNG(1,12).ajouter(gros(LIMITE-114)),/128 Mio/);
  const cumul=creerAPNG(3,12);
  cumul.ajouter(gros(LIMITE/2));
  assert.throws(()=>cumul.ajouter(gros(LIMITE/2)),/128 Mio/);
  console.log('Animation OK');
})().catch(e=>{console.error(e); process.exit(1);});
