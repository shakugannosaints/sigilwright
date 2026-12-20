#ifdef VERT
in vec4 coord;
out vec2 uv;
void main(){
    gl_Position=vec4(coord.xy*vec2(1.125,2.),0.,1.);
    uv=coord.zw;
}
#else
in vec2 uv;
out vec4 frag;
uniform float T,weight;
void main(){
    float v=uv.y;
    float silk=.59+.37*sin(5.*v+21.*uv.x-5.*T);
    vec3 c=mix(vec3(.45,.008,.002),vec3(1.23,.089,.014),silk);
    c+=vec3(.49,.42,.12)*exp(-65.*pow(abs(v-.34*sin(24.*uv.x+3.*T)),2.));
    float cut=1.-smoothstep(.78,1.,abs(v));
    frag=vec4(c,weight*cut*smoothstep(0.,.18,1.-uv.x));
}
#endif
