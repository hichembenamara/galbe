// Une seule copie par pièce, même pour les charnières répétées.
function collection(recettes,modele=null){
  const res={};
  function ajout(n,a,b=a){
    const l=preparer(a.pos,a.faces,true),r=a===b?l:preparer(b.pos,b.faces);
    const v=new Float32Array(l.faces.length*12);
    for(let i=0;i<l.faces.length;i++){
      for(let j=0;j<3;j++){
        const s=l.faces[i]*3+j,t=i*3+j,k=i*12+j;
        v[k]=l.pos[s];v[k+3]=l.norm[t];
        v[k+6]=r.pos[s]-l.pos[s];v[k+9]=r.norm[t]-l.norm[t];
      }
    }
    res[n]=v;
  }
  if(modele){
    ajout('modele',modele);
    return res;
  }
  for(const [n,s] of Object.entries(recettes)){
    const detail={vis:18,axe:24,jonc:32,rotule:18,orbe:18,plaque:40,paume:36,manchette:36}[n]||22;
    ajout(n,fabriquer(s,detail));
  }
  ajout('bras',fabriquer('+ cyly 0 0 0 35 340',54));
  const sommets=[],faces=[];
  for(let i=0;i<8;i++)sommets.push((i&1)-.5,((i>>1)&1)-.5,((i>>2)&1)-.5);
  for(const [a,b,c,d] of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[1,3,7,5],[2,6,7,3],[0,4,6,2]])
    faces.push(a,b,c,a,c,d);
  ajout('bloc',{pos:new Float64Array(sommets),faces:new Uint32Array(faces)});
  const a=mainHumaine(0),b=mainHumaine(1);
  ajout('peau',a,b);
  if(a.ongles)ajout('ongles',a.ongles,b.ongles);
  return res;
}
