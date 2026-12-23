// Une tangente par coin. Deux faces au même sommet peuvent porter des UV opposés.
function tangentesGalbe({pos,faces,uv,norm}){
  const t=new Float32Array(4*faces.length);
  for(let i=0;i<faces.length;i+=3){
    const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2],h=2*i;
    const u=uv[h+2]-uv[h],v=uv[h+3]-uv[h+1],s=uv[h+4]-uv[h],r=uv[h+5]-uv[h+1];
    const det=u*r-v*s;
    if(Math.abs(det)<=1e-10*Math.hypot(u,v)*Math.hypot(s,r))continue;
    const signe=Math.sign(det);
    const x=((pos[b]-pos[a])*r-(pos[c]-pos[a])*v)*signe;
    const y=((pos[b+1]-pos[a+1])*r-(pos[c+1]-pos[a+1])*v)*signe;
    const z=((pos[b+2]-pos[a+2])*r-(pos[c+2]-pos[a+2])*v)*signe;
    for(let j=i;j<i+3;j++){
      const nx=norm[3*j],ny=norm[3*j+1],nz=norm[3*j+2],d=x*nx+y*ny+z*nz;
      const tx=x-d*nx,ty=y-d*ny,tz=z-d*nz,l=Math.hypot(tx,ty,tz);
      if(!(l>1e-8*Math.hypot(x,y,z)))continue;
      t[4*j]=tx/l;t[4*j+1]=ty/l;t[4*j+2]=tz/l;t[4*j+3]=signe;
    }
  }
  return t;
}

function normaleGalbe(carte,u,v,t,coin,a,b,c,nx,ny,nz,out){
  const k=4*coin,w=t[k+3];
  if(w&&t[k+7]===w&&t[k+11]===w){
    echantillonnerTexture(carte,u,v,out,'brut');
    // Le gris 128 représente une composante nulle, même après filtrage.
    const x=out[0]-128,y=out[1]-128,z=Math.max(0,out[2]-128);
    if(Math.abs(x)+Math.abs(y)>1e-9){
      let tx=a*t[k]+b*t[k+4]+c*t[k+8],ty=a*t[k+1]+b*t[k+5]+c*t[k+9],tz=a*t[k+2]+b*t[k+6]+c*t[k+10];
      const d=nx*tx+ny*ty+nz*tz;
      tx-=d*nx;ty-=d*ny;tz-=d*nz;
      const l=Math.sqrt(tx*tx+ty*ty+tz*tz);
      if(l>1e-8){
        const q=1/Math.sqrt(x*x+y*y+z*z);
        out[0]=q*(z*nx+(x*tx+w*y*(ny*tz-nz*ty))/l);
        out[1]=q*(z*ny+(x*ty+w*y*(nz*tx-nx*tz))/l);
        out[2]=q*(z*nz+(x*tz+w*y*(nx*ty-ny*tx))/l);
        return out;
      }
    }
  }
  out[0]=nx;out[1]=ny;out[2]=nz;
  return out;
}
