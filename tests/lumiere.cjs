const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
for(const f of ['rendu','camera','lumiere']) vm.runInThisContext(fs.readFileSync(__dirname+'/../studio/'+f+'.js','utf8'),{filename:f+'.js'});

// Sphère de rayon 10 posée sur z=0, au format rendu par preparer().
const r=10, M=48, P=24, pos=[0,0,2*r], faces=[];
for(let i=1;i<P;i++) for(let j=0;j<M;j++){
  const t=Math.PI*i/P, p=2*Math.PI*j/M;
  pos.push(r*Math.sin(t)*Math.cos(p),r*Math.sin(t)*Math.sin(p),r+r*Math.cos(t));
}
pos.push(0,0,0);
const bas=pos.length/3-1, v=(i,j)=>1+(i-1)*M+j%M;
for(let j=0;j<M;j++){
  faces.push(0,v(1,j),v(1,j+1), bas,v(P-1,j+1),v(P-1,j));
  for(let i=1;i<P-1;i++) faces.push(v(i,j),v(i+1,j),v(i+1,j+1), v(i,j),v(i+1,j+1),v(i,j+1));
}
const mesh=preparer(new Float64Array(pos),new Uint32Array(faces));
const copie=JSON.stringify([...mesh.pos,...mesh.faces,...mesh.norm,...mesh.mid,...mesh.size]);

const W=96, H=64, pose={az:.68,el:.53,zoom:.53,pan:[0,0]};
const cam=projection(W,H,pose,mesh.mid,2*r);
const rendre=(options,y0=0,y1=H)=>creerRendu(mesh,cam,options)(y0,y1);
const pixel=(img,x,y)=>[...img.subarray(4*(Math.round(y)*W+Math.round(x)),4*(Math.round(y)*W+Math.round(x))+4)];

// Contrat : bande [y0,y1), RGBA, déterministe, indépendant du découpage.
const image=rendre({});
assert(image instanceof Uint8ClampedArray);
assert.equal(image.length,4*W*H);
assert.equal(rendre({},5,5).length,0);
assert.deepEqual(rendre({}),image);
const rendu=creerRendu(mesh,cam,{});
assert.deepEqual([...rendu(0,7),...rendu(7,H)],[...image]);
assert.equal(JSON.stringify([...mesh.pos,...mesh.faces,...mesh.norm,...mesh.mid,...mesh.size]),copie,'maillage modifié');

// Fonds opaques, du plus sombre au plus clair.
const coin=fond=>{const img=rendre({background:fond}); for(let k=3;k<img.length;k+=4) assert.equal(img[k],255); return img[0];};
assert(coin('dark')<coin('studio') && coin('studio')<coin('light'));

// Transparent : alpha nul hors objet, plein au centre, et la couverture vaut l'aire du disque (BVH et antialiasing).
const net=rendre({background:'transparent',samples:12});
assert.deepEqual(pixel(net,0,0),[0,0,0,0]);
assert.equal(pixel(net,W/2,H/2)[3],255);
let aire=0, partiels=0;
for(let k=3;k<net.length;k+=4){aire+=net[k]/255; if(net[k]%255) partiels++;}
assert(Math.abs(aire/(Math.PI*(r*cam.unit)**2)-1)<.02,'couverture '+aire);
assert(partiels>20);

// L'ombre tombe à l'opposé de la clé : ici vers la droite de l'écran.
const sol=d=>cam.projeter([mesh.mid[0]+d*cam.droite[0],mesh.mid[1]+d*cam.droite[1],0]);
const ombre=rendre({light:pose.az+Math.PI});
const sombre=pixel(ombre,...sol(1.4*r)), clair=pixel(ombre,...sol(-1.4*r));
assert(sombre[0]<clair[0]-30,`ombre ${sombre} contre ${clair}`);
// Vu de dessous, le sol disparaît : le même pixel retrouve le fond nu.
const dessous=projection(W,H,{...pose,el:-.5},mesh.mid,2*r);
const nu=creerRendu(mesh,dessous,{light:pose.az+Math.PI})(0,H);
assert(Math.abs(pixel(nu,4,H/2)[0]-pixel(nu,W-5,H/2)[0])<6);

// Les réglages agissent : exposition, métal, rugosité, couleur.
const moyenne=img=>{let s=0;for(let k=0;k<img.length;k+=4)s+=img[k+1];return 4*s/img.length;};
assert(moyenne(rendre({exposure:1,background:'transparent'}))>moyenne(rendre({exposure:-1,background:'transparent'}))+5);
assert.notDeepEqual(rendre({metal:1}),image);
assert.notDeepEqual(rendre({rough:.1}),image);
const centre=pixel(image,W/2,H/2);
assert(centre[0]>centre[1]+40 && centre[1]>centre[2],'orange par défaut '+centre);
const bleu=pixel(rendre({rgb:[30,60,220]}),W/2,H/2);
assert(bleu[2]>bleu[0]+40);
for(const samples of [1,4,12]) assert.equal(rendre({samples},0,2).length,8*W);
console.log('Rendu studio OK');
