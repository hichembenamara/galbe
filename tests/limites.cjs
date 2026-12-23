const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../studio/modificateurs.js','utf8');
const appliquer=vm.runInNewContext(source+'\nappliquerPile');
const mod=(type,axe='z')=>({type,axe,actif:true,valeur:type==='effiler'?50:90});
const proche=(a,b,tol=1e-10)=>assert(Math.abs(a-b)<=tol,`${a} au lieu de ${b}`);
const longitudinal=[-2,0,2,4,6,8],limites=[.2,.7];
const reference={
  // Coordonnées relevées dans Blender 5.3.1 avec une origine translatée par (1,3,1).
  courber:[[3.67594,7,-1.26771],[3.05790,7,.63440],[3.05790,7,1.36560],
    [3.48769,7,1.95715],[4.76856,7,2.43421],[6.67067,7,3.05224]],
  torsion:[[4.13818,6.18619,-2],[4.13818,6.18619,0],[1.66605,7.42226,2],
    [-1.06050,6.96917,4],[-2.18619,6.13818,6],[-2.18619,6.13818,8]],
  effiler:[[2.8,6.6,-2],[2.8,6.6,0],[3.2,7.4,2],[3.6,8.2,4],[3.8,8.6,6],[3.8,8.6,8]]
};
for(const [k,axe] of ['x','y','z'].entries()){
  const permuter=([x,y,z])=>[[z,x,y],[y,z,x],[x,y,z]][k];
  const base={pos:longitudinal.flatMap(z=>permuter([3,7,z])),faces:[0,1,2,3,4,5]};
  for(const [type,points] of Object.entries(reference)){
    const m=mod(type,axe);
    const resultat=appliquer(base,[{...m,limites,origine:permuter([1,3,1])}]);
    points.flatMap(permuter).forEach((x,i)=>proche(resultat.pos[i],x,1e-5));
    const defaut=permuter([0,0,type==='effiler'?-2:0]);
    assert.deepEqual(appliquer(base,[{...m,limites}]).pos,appliquer(base,[{...m,limites,origine:defaut}]).pos);
    const pivot=permuter([-4,2,1]);
    assert.deepEqual(appliquer(base,[{...m,origine:pivot}]).pos,appliquer(base,[{...m,origine:pivot,limites:[0,1]}]).pos);
    const historique=appliquer(base,[m]).pos;
    appliquer(base,[{...m,limites:[0,1]}]).pos.forEach((v,i)=>proche(v,historique[i]));
  }
}
const base={pos:[1,1,0,1,1,1,1,1,2],faces:[0,1,2]};
const infime=appliquer(base,[{...mod('effiler'),valeur:100,limites:[0,1e-12]}]).pos;
proche(infime[6],1+2e-12/(2**-23));
const plan={...base,pos:[1,1,1,3,2,1,0,1,1]};
assert.deepEqual([...appliquer(plan,[mod('effiler')]).pos],plan.pos);
const planDeforme=appliquer(plan,[{...mod('effiler'),origine:[0,0,0]}]).pos;
proche(planDeforme[0],1+.5/(2**-23));
for(const [champ,valeurs] of Object.entries({
  limites:[null,[],[0],[0,.5,1],[.3,.3],[.6,.5],[-.1,.5],[.5,1.1],[NaN,1],[0,Infinity],[0,'1']],
  origine:[null,[],[0,0],[0,0,0,0],[1e6+1,0,0],[0,NaN,0],[0,-Infinity,0],Array(3)]
})){
  for(const valeur of valeurs)for(const actif of [false,true]){
    assert.throws(()=>appliquer(base,[{...mod('torsion'),actif,[champ]:valeur}]),new RegExp('Modificateur 1.*'+champ));
  }
}
assert.throws(()=>appliquer(base,[{...mod('lisser'),valeur:1,limites:[0,1]}]),/réservées/);
const squelette={indices:new Uint8Array(12),poids:Float32Array.of(1,0,0,0,1,0,0,0,1,0,0,0)};
assert.equal(appliquer(base,[{...mod('courber'),limites}],false,squelette).squelette,squelette);
assert.throws(()=>appliquer(base,[{...mod('reseau'),valeur:2}],false,squelette),/squelette/);
console.log('Zones et pivots des trois déformations vérifiés sur les axes X, Y, Z.');
