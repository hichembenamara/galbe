function polygonesAgent(scene,req,sortie){
  const {action,objet,debut=0,limite=256}=req,ecrire=action==='exporterPolygones';
  const cles=ecrire?['action','objet']:['action','objet','debut','limite'];
  if(Object.keys(req).some(k=>!cles.includes(k))||!Number.isInteger(objet)||
     !Number.isInteger(debut)||debut<0||debut>200000||!Number.isInteger(limite)||limite<1||limite>256)
    throw Error('Objet ou pagination de polygones OBJ invalide.');
  if(ecrire?!sortie||!/[.]obj$/i.test(sortie):sortie!==undefined)
    throw Error('Seul exporterPolygones demande une sortie OBJ.');
  const base=scene.objets.find(o=>o.id===objet)?.base;
  if(!base)throw Error('Objet inconnu.');
  const {pos,uv}=base;
  const elements=[],topo=ecrire?null:topologieElements(base),lignes=[];
  if(ecrire){
    lignes.push('# Galbe - contours OBJ locaux, mm, Z haut');
    for(let i=0;i<pos.length;i+=3)lignes.push('v '+pos[i]+' '+pos[i+1]+' '+pos[i+2]);
  }
  let texture=1;
  const total=parcourirPolygonesOBJ(base,({id,t,fin,sommets,bords,rangs})=>{
    const carte=uv?bords.map(i=>[uv[2*i],uv[2*i+1]]):undefined;
    if(!ecrire){
      const aretes=bords.map(i=>topo.coins[i]),diagonales=new Set();
      for(let i=3*t;i<3*fin;i++)if(i!==bords[rangs[i]-1])diagonales.add(topo.coins[i]);
      elements.push({id,sommets,triangles:Array.from({length:fin-t},(_,i)=>t+i),aretes,diagonales:[...diagonales],uv:carte});
      return;
    }
    if(uv)for(const [u,v] of carte)lignes.push('vt '+u+' '+v);
    lignes.push('f '+sommets.map(s=>uv?(s+1)+'/'+texture++:s+1).join(' '));
  },debut,ecrire?Infinity:limite);
  const rapport={action,objet,total,repere:'base-locale'};
  if(!ecrire)return {...rapport,debut,suite:debut+limite<total?debut+limite:null,elements};
  const texte=lignes.join('\n')+'\n';
  ecrireSortieAgent(sortie,texte);
  return {...rapport,format:'obj',octets:Buffer.byteLength(texte)};
}
