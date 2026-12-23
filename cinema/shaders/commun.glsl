float sat(float v){return clamp(v,0.,1.);}
float hash(vec3 p){
    p=fract(p*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
}
float bruit(vec3 p){
    vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
                   mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
                   mix(hash(i+vec3(0,1,1)),hash(i+vec3(1)),f.x),f.y),f.z);
}
uniform vec3 oeil,dir,droite,haut,soleil;
uniform vec4 verre;
uniform float temps,champ;
uniform vec2 pixel;
const vec3 miel=vec3(1.,.69,.38);
vec4 packLight(vec3 c,float d){return vec4(sqrt(c/(c+1.)),d/(350.+d));}
vec3 unpackLight(vec4 a){return a.rgb*a.rgb/max(vec3(.006),1.-a.rgb*a.rgb);}
float profondeur(vec4 a){return 350.*a.w/max(.01,1.-a.w);}
vec3 fenetre(vec3 r,float a){
    vec3 sky=mix(vec3(.16,.095,.063),vec3(.095,.19,.28),smoothstep(-.4,.38,r.z));
    float lisse=.04+a*.29,sole=dot(r,soleil);
    sky+=miel*4.*smoothstep(.88-a*.22,1.,sole);
    sky+=miel*8.*smoothstep(.991-a*.18,1.,sole);
    vec2 s=r.xz/max(.01,abs(r.y));
    vec2 v=abs(s-vec2(-.65,.32));
    float w=(1.-smoothstep(.28-lisse,.28+lisse,v.x))*(1.-smoothstep(.65-lisse,.65+lisse,v.y));
    sky+=w*(r.y>0.?vec3(7.,8.,9.):vec3(2.,2.5,3.2));
    sky+=vec3(.6,.81,1.)*3.*exp(-abs(r.z-.47)/(.025+a*.45))*smoothstep(-.4,.15,-r.x);
    return sky;
}
