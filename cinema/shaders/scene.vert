layout(location=0) in vec3 position;
layout(location=1) in vec3 normale;
layout(location=2) in vec3 delta;
layout(location=3) in vec3 courbe;
layout(location=4) in mat4 instance;
uniform vec3 oeil,dir,droite,haut,soleil;
uniform float champ;
uniform vec2 jitter;
uniform int ombre;
out vec3 P,N,L,ombreUV;
flat out int mat;
flat out float signalLed;
void main(){
    float flex=instance[1].w;
    L=position+flex*delta;
    mat=int(instance[0].w+.5);
    signalLed=instance[2].w;
    mat3 m=mat3(instance);
    P=m*L+instance[3].xyz;
    N=normalize(transpose(inverse(m))*(normale+flex*courbe));
    vec3 u=normalize(vec3(soleil.y,-soleil.x,0.)),v=cross(soleil,u);
    vec3 d=P-vec3(40.,0.,60.);
    vec3 sh=vec3(dot(d,u)/385.,dot(d,v)/298.,-dot(d,soleil)/810.);
    ombreUV=sh*.5+.5;
    d=P-oeil;
    float z=dot(d,dir);
    vec2 screen=2.*vec2(dot(d,droite),dot(d,haut)*1.7777778)/champ;
    gl_Position=ombre==1?vec4(sh,1.):vec4(screen+jitter*z,z*1.0016013-8.0064,z);
}
