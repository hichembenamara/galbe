// Les quatre orientations contrôlent les deux triangulations dans le même plan.
function verifierPanneauDiagonale(a,b,c,d,nom){
  function sens(p,q,r){
    const x=q[0]-p[0],y=q[1]-p[1],u=r[0]-p[0],v=r[1]-p[1],s=x*v-y*u;
    return Math.abs(s)>1e-9*Math.max(x*x+y*y,u*u+v*v,(u-x)**2+(v-y)**2)?Math.sign(s):0;
  }
  const origine=sens(a,b,c);
  if(!origine||[sens(b,a,d),sens(a,d,c),sens(b,c,d)].some(s=>s!==origine))
    throw Error(nom+' aplati, croisé ou non convexe.');
}

// Les deux coins remplacés sont neufs. Leurs valeurs suivent les sommets opposés.
function tournerChampCoins({nom,valeurs,type},carte,[k,j]){
  const p=suivantUV(k),q=suivantUV(j),h=suivantUV(p),i=suivantUV(q);
  const taille=type==='vecteur'?3:1;
  for(let n=0;n<(carte?2:taille);n++)
    if(valeurs[taille*p+n]!==valeurs[taille*j+n]||valeurs[taille*q+n]!==valeurs[taille*k+n])
      throw Error('Valeurs discontinues sur la diagonale pour « '+nom+' ».');
  const sortie=valeurs.slice();
  sortie.copyWithin(taille*p,taille*i,taille*(i+1));
  sortie.copyWithin(taille*q,taille*h,taille*(h+1));
  if(carte){
    if(valeurs[3*k+2]||valeurs[3*j+2])throw Error('Couture sur la diagonale de « '+nom+' ».');
    const uv=n=>valeurs.subarray(3*n,3*n+2);
    verifierPanneauDiagonale(uv(k),uv(j),uv(h),uv(i),nom);
    sortie[3*k+2]=valeurs[3*q+2];sortie[3*j+2]=valeurs[3*p+2];
    sortie[3*p+2]=sortie[3*q+2]=0;
  }
  return sortie;
}

function tournerArete(base,selection,topo=topologieElements(base)){
  if(!Array.isArray(selection)||selection.length!==1||!Number.isInteger(selection[0])||
    selection[0]<0||selection[0]>=topo.aretes.length/2)throw Error('Sélectionner une seule arête.');
  const e=selection[0],{premier,oppose,plat,normales}=voisinageAretes(base,topo),k=premier[e],j=oppose[k];
  if(j<0)throw Error('Arête de bord, de jonction ou mal orientée.');
  if(!plat[e])throw Error('Les deux faces doivent être coplanaires et orientées.');
  const {pos,faces,uv,coutures}=base,p=suivantUV(k),q=suivantUV(j),h=suivantUV(p),i=suivantUV(q);
  const a=faces[k],b=faces[j],c=faces[h],d=faces[i],paire=(x,y)=>[Math.min(x,y),Math.max(x,y)];
  const diagonaleApres=paire(c,d);
  for(let n=0;n<topo.aretes.length;n+=2)
    if(topo.aretes[n]===diagonaleApres[0]&&topo.aretes[n+1]===diagonaleApres[1])throw Error('Diagonale déjà existante.');
  const debut=k-k%3;
  const delta=[0,1,2].map(n=>pos[3*d+n]-pos[3*a+n]);
  if(Math.abs(delta.reduce((s,x,n)=>s+x*normales[debut+n],0))>1e-9+1e-10*Math.hypot(...delta))
    throw Error('Les deux faces doivent être coplanaires.');
  let axe=0;
  for(let n=1;n<3;n++)if(Math.abs(normales[debut+n])>Math.abs(normales[debut+axe]))axe=n;
  const point=v=>[pos[3*v+(axe+1)%3],pos[3*v+(axe+2)%3]];
  verifierPanneauDiagonale(point(a),point(b),point(c),point(d),'Panneau');
  const apres={pos,faces:faces.slice()};
  apres.faces[p]=d;apres.faces[q]=c;
  if(uv){
    if(coutures[k]||coutures[j]||!areteContinueUV(faces,uv,k,j))throw Error('Couture ou discontinuité UV sur la diagonale.');
    const coord=n=>uv.subarray(2*n,2*n+2);
    verifierPanneauDiagonale(coord(k),coord(j),coord(h),coord(i),'Panneau UV');
    apres.uv=uv.slice();apres.uv.set(coord(i),2*p);apres.uv.set(coord(h),2*q);
    apres.coutures=coutures.slice();
    apres.coutures[k]=coutures[q];apres.coutures[j]=coutures[p];
    apres.coutures[p]=apres.coutures[q]=0;
  }
  const resultat={base:apres,selection:[topologieElements(apres).coins[p]],rapport:{
    diagonaleAvant:paire(a,b),diagonaleApres,facesModifiees:[Math.floor(k/3),Math.floor(j/3)]}};
  if(base.epingles||base.attributs){
    const coins=Int32Array.from(faces,(_,n)=>n);coins[p]=coins[q]=-1;
    resultat.correspondance={sommets:Int32Array.from({length:pos.length/3},(_,n)=>n),coins,diagonale:[k,j]};
  }
  return resultat;
}
