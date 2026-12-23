uniform sampler2D opaque;
uniform float incl;
uniform vec2 jitter;
in vec2 uv;
out vec4 couleur;
vec2 proj(vec3 p){
    vec3 d=p-oeil;
    return .5+.5*jitter+vec2(dot(d,droite),dot(d,haut)*1.7777778)/(champ*dot(d,dir));
}
vec2 cyl(vec3 p,vec3 r,float rayon){
    float a=dot(r.xy,r.xy),b=dot(p.xy,r.xy),c=dot(p.xy,p.xy)-rayon*rayon;
    float h=b*b-a*c;
    if(h<0.)return vec2(1e6,-1e6);
    return (-b+vec2(-1,1)*sqrt(h))/a;
}
void main(){
    vec4 brut=texture(opaque,uv);couleur=brut;
    vec2 k=(uv-.5-.5*jitter)*champ;
    vec3 r=dir+droite*k.x+haut*(k.y*.5625),p=oeil-verre.xyz;
    vec2 tr=cyl(p,r,33.);
    float dz=abs(r.z)<.00001?.00001:r.z;
    vec2 tb=(vec2(0.,116.)-p.z)/dz;
    float a=max(tr.x,min(tb.x,tb.y)),b=min(tr.y,max(tb.x,tb.y));
    if(a>=b||a<0.||a>=profondeur(brut))return;
    b=min(b,profondeur(brut));
    vec3 q=p+a*r;
    vec2 inner=cyl(p,r,30.9);
    vec3 h=p+max(a,inner.x)*r;
    float water=verre.w+incl*h.x;
    float w=(water-h.z)/(r.z-incl*r.x);
    float t=max(a,inner.x)+w;
    vec3 surface=p+t*r;
    bool plan=t>max(a,inner.x)&&t<min(b,inner.y);
    float l=clamp(min(b,inner.y)-max(max(inner.x,a),t),0.,b-a);
    if(r.z-incl*r.x>0.)l=clamp(min(min(b,inner.y),t)-max(a,inner.x),0.,b-a);
    float eau=smoothstep(.02,5.,l);
    vec3 n=vec3(normalize(q.xy),0.);
    float bord=smoothstep(113.8,116.,q.z)*(1.-smoothstep(30.85,31.8,33.-length(q.xy)+30.85));
    vec3 I=normalize(r);
    float cote=abs(dot(n,I));
    float F=pow(1.-cote,4.);
    float bas=1.-smoothstep(6.6,8.2,q.z);
    float facette=(1.-smoothstep(8.,42.,q.z))*sin(36.*atan(q.y,q.x));
    n=normalize(n+vec3(-n.y,n.x,0.)*.095*facette);
    vec3 deviation=refract(I,n,mix(.92,.748,eau));
    vec3 pt=oeil+a*r+deviation*(b-a)*mix(.25,1.04,eau);
    pt.z=mix(pt.z,oeil.z+b*r.z,.79);
    vec2 p2=proj(pt);
    p2+=vec2(.0,.004+.028*bas)*sign(dir.z);
    vec4 fond=texture(opaque,p2);
    fond=mix(brut,fond,smoothstep(-7.,6.,profondeur(fond)-a));
    vec3 c=unpackLight(fond);
    c*=mix(vec3(.94,.97,.966),vec3(.57,.84,.83),l/68.);
    c+=vec3(.026,.06,.062)*eau;
    vec3 R=reflect(I,n),refl=fenetre(R,.042);
    float side=1.-smoothstep(0.,1.15,abs(q.z-115.));
    float lip=(1.-smoothstep(.15,1.25,abs(length((p+tb.y*r).xy)-32.)))*step(tb.y,profondeur(brut));
    float foot=exp(-abs(q.z-7.5)*1.34)+exp(-abs(q.z-1.6)*1.7);
    float trait=exp(-abs(h.z-water)*1.32);
    if(plan){
        float rr=length(surface.xy);
        float rip=sin(rr*1.6-temps*12.)*abs(incl);
        vec3 up=normalize(vec3(-incl+rip,.28*rip,1.));
        c=mix(c,fenetre(reflect(I,up),.06),.16+.38*pow(1.-abs(I.z),4.));
        trait+=.6*exp(-abs(rr-30.)*1.6);
    }
    c=mix(c,refl,.052+.54*F);
    float strie=pow(.5+.5*facette,5.);
    c+=refl*(.043+.36*strie)+vec3(.025,.034,.04)*F;
    c+=vec3(.29,.415,.46)*(.4+.45*strie)*bas;
    c+=vec3(1.,.97,.8)*smoothstep(.95,.997,abs(dot(R,normalize(vec3(.42,-.9,.05)))))*.38;
    c+=miel*pow(sat(dot(R,soleil)),280.)*5.5;
    c*=1.-.23*bas-.25*sat(side+foot+lip);
    float arc=sin(atan(q.y,q.x)*3.1+2.);
    c+=(vec3(.4,.55,.69)+miel*(.8+1.25*arc*arc))*(.44*foot+.42*trait+lip*(.5+bord)+.45*side);
    c+=miel*sat(lip+foot+trait)*5.*pow(abs(arc),28.);
    couleur=packLight(c,mix(a,min(profondeur(brut),b+12.),.65*(1.-sat(lip+trait+side+bas+F+eau))));
}
