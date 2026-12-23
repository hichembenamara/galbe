function exporterMaillage(scene,format,temps=scene?.vue?.t??0){
  if(!['obj','stl','ply'].includes(format))throw Error('Format de maillage inconnu.');
  if(!Number.isFinite(temps)||temps<0||temps>10)throw Error('Temps d’export attendu entre 0 et 10 s.');
  const objets=evaluerScene(scene,temps);
  if(!objets.length)throw Error('La scène ne contient aucun objet visible.');

  if(format==='ply')return ecrirePLY(objets);
  if(format==='obj'){
    const lignes=['# Galbe - mm, Z haut'];
    let sommet=1,texture=1,normale=1;
    for(const {id,nom,pos,faces,uv,norm} of objets){
      if(uv&&!uv.every(x=>Number.isFinite(x)&&Math.abs(x)<=1024))throw Error('Coordonnée UV invalide.');
      lignes.push('g '+nom.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9_-]+/g,'_')+'_'+id);
      for(let j=0;j<pos.length;j+=3)lignes.push('v '+pos[j]+' '+pos[j+1]+' '+pos[j+2]);
      if(uv)for(let j=0;j<uv.length;j+=2)lignes.push('vt '+uv[j]+' '+uv[j+1]);
      for(let j=0;j<norm.length;j+=3)lignes.push('vn '+norm[j]+' '+norm[j+1]+' '+norm[j+2]);
      const coin=j=>(sommet+faces[j])+'/'+(uv?texture+j:'')+'/'+(normale+j);
      for(let j=0;j<faces.length;j+=3)lignes.push('f '+coin(j)+' '+coin(j+1)+' '+coin(j+2));
      sommet+=pos.length/3;
      if(uv)texture+=faces.length;
      normale+=faces.length;
    }
    return lignes.join('\n')+'\n';
  }

  // evaluerScene borne le total à 200 000 triangles, soit 10 000 084 octets.
  const triangles=objets.reduce((n,m)=>n+m.faces.length/3,0);
  const octets=new Uint8Array(84+50*triangles), vue=new DataView(octets.buffer);
  const entete='Galbe - mm, Z haut';
  for(let i=0;i<entete.length;i++)octets[i]=entete.charCodeAt(i);
  vue.setUint32(80,triangles,true);
  let p=84;
  for(const {pos,faces} of objets){
    const points=Float32Array.from(pos);
    for(let i=0;i<faces.length;i+=3,p+=50){
      const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2];
      // La normale suit le triangle tel qu’il est représenté en float32 dans le STL.
      const x=points[b]-points[a],y=points[b+1]-points[a+1],z=points[b+2]-points[a+2];
      const u=points[c]-points[a],v=points[c+1]-points[a+1],w=points[c+2]-points[a+2];
      const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u,len=Math.hypot(nx,ny,nz);
      if(!len)throw Error('Triangle dégénéré à la précision du STL.');
      vue.setFloat32(p,nx/len,true);
      vue.setFloat32(p+4,ny/len,true);
      vue.setFloat32(p+8,nz/len,true);
      for(let j=0;j<3;j++){
        vue.setFloat32(p+12+4*j,points[a+j],true);
        vue.setFloat32(p+24+4*j,points[b+j],true);
        vue.setFloat32(p+36+4*j,points[c+j],true);
      }
    }
  }
  return octets;
}
