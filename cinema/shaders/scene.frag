in vec3 P,N,L,ombreUV;
flat in int mat;
flat in float signalLed;
uniform highp sampler2D profondeurSoleil;
uniform int ombre;
out vec4 couleur;
float visible(vec3 n){
    vec3 uv=ombreUV;
    if(any(lessThan(uv,vec3(.004)))||any(greaterThan(uv,vec3(.996))))return 1.;
    float biais=.00062+.00072*(1.-abs(dot(n,soleil)));
    float k=0.;
    for(int i=0;i<12;i++){
        float a=float(i)*2.39996;
        vec2 delta=vec2(cos(a),sin(a))*.00081*sqrt(float(i));
        float z=texture(profondeurSoleil,uv.xy+delta).x;
        k+=smoothstep(-.00018,.00018,z+biais-uv.z);
    }
    return k/12.;
}
// Lumière défocalisée à travers le feuillage de la verrière.
vec3 jardin(vec2 p){
    vec3 c=mix(vec3(.021,.055,.071),vec3(.39,.48,.235),smoothstep(.18,.95,bruit(vec3(.005*p,4.))));
    float a=bruit(vec3(p*.014,3.7));
    c*=.39+1.6*a*a;
    for(int i=0;i<4;i++){
        float f=float(i);
        vec2 u=(p+f*vec2(36.,72.))/(80.+23.*f);
        vec3 cle=vec3(floor(u),f);
        vec2 centre=.29+.42*vec2(hash(cle),hash(cle+3.));
        float r=length(fract(u)-centre);
        float b=1.-smoothstep(.18,.26,r);
        c+=mix(vec3(.35,.68,.94),miel*2.,hash(cle+2.))*b*pow(hash(cle+9.),6.)*2.;
    }
    return c+vec3(1.,.57,.23)*pow(sat(dot(normalize(P-oeil),soleil)),12.)*1.6;
}
vec3 bois(vec3 p){
    float a=bruit(p*vec3(.008,.04,.031)),b=bruit(p*vec3(.006,.13,.076));
    float y=p.y+.15*p.x+7.*a+.9*b;
    float veine=bruit(vec3(.019*p.x,.85*y,.15*p.z));
    float rayure=bruit(vec3(.044*p.x,y*3.,.22*p.z));
    float v=.56*a+.28*b+.32*veine+.24*rayure+.08*sin(y*5.+veine*7.);
    return mix(vec3(.105,.033,.014),vec3(.56,.29,.135),v*v);
}
void main(){
    if(ombre==1){couleur=vec4(0.);return;}
    vec3 n=normalize(N),v=normalize(oeil-P);
    if(dot(n,v)<0.)n=-n;
    float nv=sat(dot(n,v)),nl=sat(dot(n,soleil));
    float g=hash(floor(L*12.));
    float metal=0.,r=.28;
    vec3 b=vec3(.81,.825,.755);
    if(mat==1){b=vec3(.021,.028,.034);metal=.42;r=.29;}
    if(mat==2){b=vec3(.54,.56,.58);metal=.95;r=.205+.032*sin(length(L.xy)*58.)+.07*g;}
    if(mat==3){b=vec3(.99,.48,.136);metal=.94;r=.245;}
    if(mat==5){b=bois(P);r=.43;}
    if(mat==6){b=vec3(.024,.022,.021);r=.69;}
    if(mat==7||mat==8){
        b=mat==7?vec3(.62,.27,.15):vec3(.79,.43,.315);
        b*=.97+.045*g+.042*bruit(L*1.8);
        r=mat==7?.54:.32;
    }
    if(mat==9){b=vec3(.042,.114,.048)*(.56+.77*bruit(P*.06));r=.55;}
    if(mat==10||mat==11){
        b=mat==10?vec3(.023,.055,.076):vec3(.56,.30,.125);
        b*=.9+.11*sin(L.y*3.1)+.14*g;r=.78;
    }
    if(mat==12)b=vec3(.13,.19,.17);
    if(mat==13)b=vec3(.52,.46,.39);
    if(mat==14)b=vec3(.13,.05,.024);
    if(mat==15){b=vec3(.042,.078,.115);metal=.6;}
    if(mat==16)b=vec3(.075,.25,.23);
    vec2 mur=P.xy-P.z*soleil.xy/soleil.z;
    float rideau=bruit(vec3(mur*.007+vec2(.02*temps,.0),1.));
    float sun=visible(n)*(.22+.78*smoothstep(.22,.55,rideau));
    float bande=abs(mod(dot(mur,vec2(.81,-.43))+179.,282.)-141.);
    sun*=.25+.75*smoothstep(8.,23.,bande);
    vec3 ref=reflect(-v,n);
    float gloss=pow(sat(dot(normalize(v+soleil),n)),mix(310.,8.,r));
    vec3 f=mix(vec3(.043),b,metal);
    vec3 F=f+(1.-f)*pow(1.-nv,5.);
    vec3 lum=mix(vec3(.205,.118,.074),vec3(.165,.24,.315),.5+.5*n.z);
    lum+=vec3(.25,.36,.53)*sat(dot(n,normalize(vec3(-.57,-1.,.45))));
    lum+=3.94*miel*nl*sun;
    vec3 c=b*(1.-metal)*lum+F*(fenetre(ref,r)*(1.-.83*r)+gloss*sun*9.*miel);
    if(mat==7||mat==8){
        c+=vec3(.68,.198,.062)*pow(1.-nv,2.)*(.34+.87*sun);
        c+=vec3(.27,.118,.053)*(.62+.38*n.z);
    }
    if(mat==6){
        float trait=length(vec2(L.x,max(0.,abs(L.y)-7.)));
        c*=.85+.17*step(.4,fract((L.y+L.x*.32)*1.25));
        c+=miel*.58*(1.-smoothstep(.06,.24,abs(trait-1.42)));
        c+=vec3(1.,.32,.08)*signalLed*4.6*(1.-smoothstep(.55,.79,trait));
    }
    if(mat==4)c=vec3(1.,.31,.049)*(.12+signalLed*6.);
    if(mat==5){
        vec2 d=P.xy-verre.xy;
        float z=verre.z,dist=length(d);
        vec2 light=normalize(soleil.xy);
        float x=dot(d,light)+.84*z,y=dot(d,vec2(light.y,-light.x));
        float w=smoothstep(-157.,-78.,x)*(1.-smoothstep(9.,42.,x));
        c*=1.-.53*w*(1.-smoothstep(28.,38.,abs(y)));
        float foc=abs(y)-(.023*pow(abs(x+59.),2.)+1.);
        c+=miel*w*(.55*exp(-abs(foc)*.44)+.23*exp(-abs(y)/12.));
        c*=1.-.88*(1.-smoothstep(26.,38.+z,dist))*exp(-z*.083);
    }
    if(mat==13)c=jardin(P.xz);
    float d=1./gl_FragCoord.w;
    c+=vec3(.022,.021,.019)*smoothstep(320.,1100.,d);
    couleur=packLight(c,d);
}
