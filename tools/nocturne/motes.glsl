#ifdef VERT
in vec4 seed;
out float intensity,size;
uniform float T,height,opacity;
void main(){
    float a=T;
    bool race=(T>=18.&&T<24.)||(T>=45.&&T<54.);
    if(T>45.)a=T-45.;
    else if(T>18.)a=T-18.;
    float drift=race?.32*a+.034*a*a:T*.036;
    float z=fract(seed.z-drift);
    vec2 p=(seed.xy-.5)*vec2(2.5,1.41)+.09*vec2(sin(seed.w*25.+T*.84),cos(seed.y*13.+T*.8));
    p/=.39+1.29*z;
    size=1.+(1.-z)*1.34+pow(seed.w,13.)*(.022*height*pow(1.-z,2.));
    gl_PointSize=size;
    gl_Position=vec4(p*vec2(1.125,2.),0.,1.);
    intensity=(.14+.66*pow(seed.w,4.))*(.58+.38*sin(2.9*T+37.*seed.z));
    intensity*=smoothstep(0.,.19,min(z,1.-z))*min(1.,3./size)*opacity;
}
#else
in float intensity,size;
out vec4 frag;
void main(){
    vec2 q=2.*gl_PointCoord-1.;
    float d=length(q);
    float circle=1.-smoothstep(.67,1.,d);
    float star=exp(-d*d*4.)+exp(-abs(q.x*q.y)*55.)*(1.-smoothstep(.0,1.,d));
    frag=vec4(vec3(1.,.765,.425)*mix(star,circle,smoothstep(4.,9.,size))*intensity,1.);
}
#endif
