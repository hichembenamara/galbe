uniform sampler2D imageScene;
uniform vec3 contact;
uniform float point,iris,expo,chaleur,poids;
in vec2 uv;
out vec4 couleur;
vec3 ton(vec3 c){
    c*=vec3(1.+chaleur*.24,1.,1.-chaleur*.26)*exp2(expo-1.12);
    return pow(clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.),vec3(.45455));
}
void main(){
    float rnd=hash(vec3(floor(gl_FragCoord.xy),floor(temps*24.)));
    vec4 br=texture(imageScene,uv);
    float z=profondeur(br);
    float coc=iris*clamp((abs(1.-point/z)-.032)*.057,0.,.031);
    vec2 d=vec2(cos(6.283*rnd),sin(6.283*rnd))*vec2(.5625,1.);
    float ao=0.,w=1.;
    vec3 c=unpackLight(br),halation=vec3(0.);
    for(int i=1;i<=ECH;i++){
        float r=sqrt(float(i)/float(ECH));
        d=mat2(-.73737,1.20087,-.37996,-.73737)*d;
        vec4 s=texture(imageScene,uv+d*r*coc);
        float k=1.-smoothstep(.03,.24,(z-profondeur(s))/point);
        c+=unpackLight(s)*k;w+=k;
        vec4 o=texture(imageScene,uv+d*(.003+r*.042));
        float dz=(z-profondeur(o))/point;
        ao+=smoothstep(.012,.036,dz)*(1.-smoothstep(.037,.148,dz));
        halation+=max(vec3(0.),unpackLight(o)-1.4);
    }
    c=c/w*(1.-.86*ao*(1.-smoothstep(1.45,2.1,z/point))/float(ECH))+halation*.19/float(ECH);
    vec2 a=uv-.5;
    c*=1.-1.39*dot(a,a);
    // Bokeh de poussière rétroéclairée, à trois distances de l'objectif.
    for(int i=0;i<3;i++){
        float f=float(i);
        vec2 st=(a*vec2(1.,.5625)+vec2(temps*.012,-temps*.01+sin(temps*.48+f)*.006)
                  +dir.xy*.38)*(9.+f*5.);
        vec3 cle=vec3(floor(st),f);
        vec2 centre=.21+.58*vec2(hash(cle),hash(cle+.73));
        float r=length(fract(st)-centre)/(.009+f*.012);
        c+=miel*pow(hash(cle+3.1),9.)*(1.-smoothstep(.21,1.3,r))*.62;
    }
    if(temps>26.45&&contact.z>0.){
        vec3 v=contact-oeil;
        vec2 o=(a*vec2(1.,.5625)-vec2(dot(v,droite),dot(v,haut))/(champ*dot(v,dir)));
        float flash=smoothstep(26.55,27.06,temps)*(1.-smoothstep(27.08,28.28,temps));
        float corona=smoothstep(26.7,27.46,temps);
        c+=vec3(1.,.46,.126)*((flash*1.6+corona*.15)*exp(-length(o)*33.)+flash*.34*exp(-abs(o.y)*520.-abs(o.x)*8.));
    }
    vec3 couleurFilm=ton(c);
    couleurFilm+=vec3(.002,.012,.018)*(1.-couleurFilm.g);
    couleur=vec4(couleurFilm+(rnd-.5)*.021,1.)*poids;
}
