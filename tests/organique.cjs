// Brosses organiques de sculpter : 'gonfler' et 'pli'.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const lire=nom=>require('node:fs').readFileSync(__dirname+'/../studio/'+nom,'utf8');
const {preparer,piquer,sculpter,subdiviser}=
  vm.runInNewContext(lire('rendu.js')+"\n'use strict';\n"+lire('sculpture.js')+'\n({preparer,piquer,sculpter,subdiviser})');

const fois=(mesh,n)=>{ while(n--) mesh=subdiviser(mesh); return mesh; };
const sommetsDe=mesh=>[...Array(mesh.pos.length/3).keys()];
const pt=(pos,v)=>[pos[3*v],pos[3*v+1],pos[3*v+2]];
const moins=(a,b)=>a.map((x,k)=>x-b[k]);
const scal=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const vect=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norme=a=>Math.hypot(...a);
const croix=({pos,faces},i)=>vect(moins(pt(pos,faces[i+1]),pt(pos,faces[i])),moins(pt(pos,faces[i+2]),pt(pos,faces[i])));
const volume=({pos,faces})=>{
  let v=0;
  for(let i=0;i<faces.length;i+=3) v+=scal(pt(pos,faces[i]),vect(pt(pos,faces[i+1]),pt(pos,faces[i+2])));
  return v/6;
};
// Normale de sommet recalculée ici : somme des normales de ses faces, pondérée par leur aire.
const normales=mesh=>{
  const n=sommetsDe(mesh).map(()=>[0,0,0]);
  for(let i=0;i<mesh.faces.length;i+=3){
    const c=croix(mesh,i);
    for(let k=0;k<3;k++) for(let j=0;j<3;j++) n[mesh.faces[i+k]][j]+=c[j];
  }
  return n.map(v=>v.map(x=>x/norme(v)));
};
// Aucune face ne se retourne ni ne s'écrase, et le maillage reste valide pour le rendu.
const valide=(mesh,out)=>{
  const apres=preparer(out,mesh.faces);
  for(let i=0;i<mesh.faces.length;i+=3){
    const a=croix(mesh,i);
    assert(scal(a,croix(apres,i))>.005*scal(a,a), `face ${i/3} retournée ou écrasée`);
  }
  return apres;
};
const proche=(a,b,tol=1e-9)=>assert(Math.abs(a-b)<=tol,`${a} ≠ ${b}`);
const dessus=(x,y)=>({origine:[x,y,100],direction:[0,0,-1]});
const bouges=(mesh,out)=>sommetsDe(mesh).filter(v=>[0,1,2].some(k=>out[3*v+k]!==mesh.pos[3*v+k]));
const depl=(mesh,out,v)=>moins(pt(out,v),pt(mesh.pos,v));
// Distance d'un sommet à l'axe de la brosse, et son enfoncement le long de cet axe.
const rayonAxe=(p,impact)=>{ const q=moins(p,impact.point); return norme(moins(q,impact.normal.map(x=>x*scal(q,impact.normal)))); };

// Maillage organique : galet bosselé de 32 768 triangles, symétrique en x, creux et bosses mêlés.
const octa=fois({
  pos:Float64Array.from([1,0,0,-1,0,0,0,1,0,0,-1,0,0,0,1,0,0,-1]),
  faces:Uint32Array.from([0,2,4,2,1,4,1,3,4,3,0,4,2,0,5,1,2,5,3,1,5,0,3,5])},6);
for(let v=0;v<octa.pos.length/3;v++){
  const [x,y,z]=pt(octa.pos,v).map(c=>c/norme(pt(octa.pos,v)));
  const r=1+.16*Math.sin(4*y+1)*Math.cos(3*z)+.09*Math.cos(5*x*x+2*z);
  octa.pos.set([28*x*r,36*y*r,32*z*r],3*v);
}
const galet=preparer(octa.pos,octa.faces);
assert.equal(galet.faces.length/3,32768);
assert.equal(galet.mid[0],0);
const sommets=sommetsDe(galet), nrm=normales(galet), intact=galet.pos.slice();
const index=new Map(sommets.map(v=>[pt(galet.pos,v).join(),v]));
const jumeau=v=>index.get([-galet.pos[3*v],galet.pos[3*v+1],galet.pos[3*v+2]].join());
assert(sommets.every(v=>jumeau(v)!==undefined && jumeau(jumeau(v))===v), 'galet symétrique');
const R=8, touche=piquer(galet,dessus(11,6));
assert(touche && touche.normal[2]>.7);

// Gonfler : chaque sommet part le long de sa propre normale, vers l'extérieur, sans dépasser la portée.
const gonfle=sculpter(galet,touche,R,1,'gonfler',false);
assert.equal(gonfle.constructor.name,'Float64Array');
assert.deepEqual(galet.pos,intact);
valide(galet,gonfle);
const gonfles=bouges(galet,gonfle);
assert(gonfles.length>300, `${gonfles.length} sommets`);
let ampleur=0;
for(const v of gonfles){
  const d=depl(galet,gonfle,v), long=norme(d);
  assert(norme(pt(galet.pos,v).map((x,k)=>x-touche.point[k]))<R);
  assert(norme(vect(d,nrm[v]))<1e-9*R && scal(d,nrm[v])>0, 'déplacement selon la normale du sommet');
  ampleur=Math.max(ampleur,long);
}
assert(ampleur>.9*.2*R && ampleur<=.2*R+1e-9, `ampleur ${ampleur}`);
assert(volume({pos:gonfle,faces:galet.faces})>volume(galet)+50);
const demi=sculpter(galet,touche,R,.5,'gonfler',false);
proche(Math.max(...gonfles.map(v=>norme(depl(galet,demi,v)))),ampleur/2);

// Effet distinct du relief : le relief translate d'un bloc, gonfler s'évase avec la courbure.
const relief=sculpter(galet,touche,R,1,'relief',false);
const eventail=out=>{
  const d=bouges(galet,out).map(v=>depl(galet,out,v)).filter(x=>norme(x)>.01);
  return Math.max(...d.map(x=>norme(vect(x,d[0]))/norme(x)/norme(d[0])));
};
assert(eventail(relief)<1e-9 && eventail(gonfle)>.2, `éventail ${eventail(relief)} contre ${eventail(gonfle)}`);
assert(Math.max(...gonfles.map(v=>norme(moins(pt(gonfle,v),pt(relief,v)))))>.1);

// Pli : sillon étroit le long de l'axe, peau resserrée autour, volume retiré.
const pli=sculpter(galet,touche,R,1,'pli',false);
assert.deepEqual(galet.pos,intact);
valide(galet,pli);
const plies=bouges(galet,pli), creux=sculpter(galet,touche,R,1,'creux',false), pince=sculpter(galet,touche,R,1,'pincer',false);
const fond=v=>-scal(depl(galet,pli,v),touche.normal);
const profondeur=Math.max(...plies.map(fond));
assert(profondeur>.6*.2*R && profondeur<=.2*R+1e-9, `profondeur ${profondeur}`);
const sillon=plies.filter(v=>fond(v)>.25*profondeur), cuvette=bouges(galet,creux).filter(v=>-scal(depl(galet,creux,v),touche.normal)>.25*.2*R);
assert(sillon.length>=5 && sillon.every(v=>rayonAxe(pt(galet.pos,v),touche)<.3*R), 'sillon fin');
assert(cuvette.length>8*sillon.length, `cuvette ${cuvette.length} contre sillon ${sillon.length}`);
let serres=0;
for(const v of plies){
  const avant=rayonAxe(pt(galet.pos,v),touche), apres=rayonAxe(pt(pli,v),touche);
  assert(apres<=avant+1e-9, 'aucun sommet ne s’écarte de l’axe');
  if(avant>.3*R && apres<avant-.02) serres++;
}
assert(serres>100, `${serres} sommets resserrés hors du sillon`);
// Hors du sillon, le pli resserre exactement comme pincer ; dans le sillon, il retire de la matière.
const ecarts=sommets.filter(v=>norme(moins(pt(pli,v),pt(pince,v)))>1e-9);
assert(ecarts.length>=sillon.length && ecarts.every(v=>rayonAxe(pt(galet.pos,v),touche)<.35*R));
assert(volume({pos:pli,faces:galet.faces})<volume({pos:pince,faces:galet.faces})-1);
// Distinct du creux, qui ne resserre pas.
const enfonce=out=>Math.max(...bouges(galet,out).map(v=>-scal(depl(galet,out,v),touche.normal)));
const glisse=out=>Math.max(...bouges(galet,out).map(v=>rayonAxe(pt(galet.pos,v),touche)-rayonAxe(pt(out,v),touche)));
assert(glisse(pli)>.5 && glisse(pli)>5*glisse(creux), `glissement ${glisse(creux)} contre ${glisse(pli)}`);
proche(enfonce(sculpter(galet,touche,R,.5,'pli',false)),profondeur/2);

// Miroir autour de mid[0], touches séparées puis recouvrantes : résultat symétrique, pas de double dose.
for(const mode of ['gonfler','pli']) for(const x of [11,3]){
  const impact=piquer(galet,dessus(x,6));
  const seul=sculpter(galet,impact,R,1,mode,false), double=sculpter(galet,impact,R,1,mode,true);
  valide(galet,double);
  assert(bouges(galet,double).length>bouges(galet,seul).length);
  for(const v of sommets){
    const j=jumeau(v);
    proche(double[3*v],-double[3*j]);
    proche(double[3*v+1],double[3*j+1]);
    proche(double[3*v+2],double[3*j+2]);
  }
  const plus=out=>Math.max(...bouges(galet,out).map(v=>norme(depl(galet,out,v))));
  assert(plus(double)<=plus(seul)+1e-9, `${mode} : double dose au recouvrement`);
}

// Anti-retournement : trente touches à pleine force au même endroit, puis une ride tracée d'un trait.
for(const mode of ['gonfler','pli']){
  let piece=galet, faites=0;
  for(let i=0;i<30;i++){
    const impact=piquer(piece,dessus(11,6));
    const out=impact && sculpter(piece,impact,R,1,mode,i%2===1);
    if(!out) break;
    piece=valide(piece,out); faites++;
  }
  assert(faites>=3, `${mode} : ${faites} touches`);
  const v=volume(piece);
  assert(Number.isFinite(v) && (mode==='gonfler' ? v>volume(galet) : v<volume(galet)));
}
let ride=galet;
for(let y=-10;y<=10;y+=.42*R){
  const out=sculpter(ride,piquer(ride,dessus(11,y)),R,.6,'pli',false);
  ride=valide(ride,out);
}
// Coupe en travers de la ride, à mi-trait : creux marqué sur le tracé, rien de tel à un demi-rayon.
const coupe=(a,b)=>sommets.filter(v=>Math.abs(galet.pos[3*v+1])<1.5 && galet.pos[3*v+2]>0
  && Math.abs(galet.pos[3*v]-11)>=a && Math.abs(galet.pos[3*v]-11)<b).map(v=>-scal(depl(galet,ride.pos,v),nrm[v]));
const axe=Math.max(...coupe(0,.1*R)), bord=Math.max(...coupe(.5*R,.9*R));
assert(axe>.5 && bord<.2*axe, `ride : ${axe} sur le tracé, ${bord} à côté`);

// Protections héritées : la paroi d'en face n'est jamais atteinte.
const pave=(x,y,z,z0=0)=>({
  pos:Float64Array.from({length:24},(_,i)=>[x,y,z][i%3]*((i/3|0)>>i%3&1)+(i%3===2 ? z0 : 0)),
  faces:Uint32Array.from([0,2,3,0,3,1,4,5,7,4,7,6,0,1,5,0,5,4,2,7,3,2,6,7,0,4,6,0,6,2,1,3,7,1,7,5])});
const bas=fois(pave(40,40,4),5), hautPave=fois(pave(40,40,4,6),5);
// Plaque de 4 mm : le pli s'arrête avant le dessous, qui ne bouge pas.
let plaque=preparer(bas.pos,bas.faces);
const depart=plaque.pos.slice();
for(let i=0;i<40;i++){
  const out=sculpter(plaque,piquer(plaque,dessus(12.3,17.7)),R,1,'pli',false);
  if(!out) break;
  plaque=valide(plaque,out);
}
const plancher=Math.min(...sommetsDe(plaque).filter(v=>depart[3*v+2]===4).map(v=>plaque.pos[3*v+2]));
// Il reste un film d'un millième de rayon, au-dessus du point d'où part la sonde de paroi.
assert(plancher>=1e-3*R && plancher<.1, `fond du pli à ${plancher}`);
sommetsDe(plaque).forEach(v=>depart[3*v+2]<4 && assert.deepEqual(pt(plaque.pos,v),pt(depart,v)));
// Deux plaques séparées de 2 mm : gonfler celle du bas ne traverse pas celle du haut.
const V=bas.pos.length/3;
let paire=preparer(Float64Array.from([...bas.pos,...hautPave.pos]),Uint32Array.from([...bas.faces,...Array.from(hautPave.faces,f=>f+V)]));
const repos=paire.pos.slice();
for(let i=0;i<40;i++){
  const out=sculpter(paire,piquer(paire,{origine:[12.3,17.7,5],direction:[0,0,-1]}),R,1,'gonfler',false);
  if(!out) break;
  if(!i) assert(Math.max(...sommetsDe(bas).map(v=>out[3*v+2]))<=4+.4*2+1e-9, 'première touche bornée à 40 % du jeu');
  paire=valide(paire,out);
}
const cime=Math.max(...sommetsDe(bas).map(v=>paire.pos[3*v+2]));
assert(cime>4.8 && cime<6, `cime à ${cime}`);
for(let v=V;v<2*V;v++) assert.deepEqual(pt(paire.pos,v),pt(repos,v));
// Sur un plan, toutes les normales se valent : gonfler y vaut le relief.
const plan=preparer(bas.pos,bas.faces), appui=piquer(plan,dessus(12.3,17.7));
const a=sculpter(plan,appui,R,1,'gonfler',false), b=sculpter(plan,appui,R,1,'relief',false);
a.forEach((x,i)=>proche(x,b[i],1e-12));

// Limites.
assert.equal(sculpter(galet,null,R,1,'gonfler',false),null);
assert.equal(sculpter(galet,touche,R,0,'pli',false),null);
assert.equal(sculpter(galet,touche,0,1,'gonfler',false),null);
assert.equal(sculpter(galet,touche,R,NaN,'pli',false),null);
assert.deepEqual(sculpter(galet,touche,R,5,'gonfler',false),gonfle);
assert.throws(()=>sculpter(galet,touche,R,1,'etirer',false),/Mode de sculpture inconnu/);
console.log(`Brosses organiques OK (gonfler ${ampleur.toFixed(2)} mm sur ${gonfles.length} sommets, sillon ${profondeur.toFixed(2)} mm sur ${sillon.length} sommets contre ${cuvette.length} en creux, ride ${axe.toFixed(2)} mm)`);
