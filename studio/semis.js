// Les positions et repères des racines sont locaux au support. Le semis utilise
// l’origine de la base du modèle et ignore ses transformations d’objet p, r et s.
function semerInstances(modele,support,racines,{nom,rotation,echelle,variation,decalage}){
  if(modele.pile.length||modele.cles.length||modele.generateur||modele.squelette||
     modele.formes||modele.mouvement||modele.pilotes)
    throw Error('Semis — un modèle sans pile, générateur, squelette, formes, mouvement, pilotes ni clés est requis.');
  if(!(racines instanceof Float64Array)||racines.length%17)throw Error('Semis — racines invalides.');
  const {id,...prototype}=modele,rad=Math.PI/180;
  const copies=[];
  for(let i=0;i<racines.length;i+=17){
    const [nx,ny,nz,tx,ty,tz]=racines.subarray(i+7,i+13);
    const bx=ny*tz-nz*ty,by=nz*tx-nx*tz,bz=nx*ty-ny*tx;
    const angle=(2*racines[i+14]-1)*rotation*rad,c=Math.cos(angle),s=Math.sin(angle);
    const x=c*tx+s*bx,y=c*ty+s*by,z=c*tz+s*bz,h=Math.hypot(x,y);
    // Conversion Rz Ry Rx. Si X est vertical, fixer Rz à zéro conserve le repère.
    const rx=h<1e-12?Math.atan2(-ny,c*by-s*ty):Math.atan2(c*bz-s*tz,nz);
    const r=[rx,Math.atan2(-z,h),h<1e-12?0:Math.atan2(y,x)].map(v=>v/rad);
    const p=[nx,ny,nz].map((n,j)=>racines[i+4+j]+decalage*n);
    const taille=echelle*(1+(2*racines[i+15]-1)*variation);
    copies.push({...prototype,nom:nom+' '+(copies.length+1),parent:support.id,visible:true,
      p,r,s:[taille,taille,taille],cles:[],pile:[]});
  }
  return copies;
}
