#version 430
in vec2 uv;
uniform sampler2D source,letters;
uniform float T;
uniform vec2 res;
out vec4 frag;
float ease(float a,float b,float x){float v=clamp((x-a)/(b-a),0.,1.);return v*v*(3.-2.*v);}
float grain(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
}
vec3 title(vec2 p,vec3 c){
    float t=T>=60.?2.45:T-54.;
    float sx=.945+.046*ease(0.,5.5,t);
    vec2 st=p*vec2(.71,-1.817)*sx+vec2(.5,.398);
    bool small=st.y>.66;
    float show=small?ease(.78,1.56,t):ease(.0,.73,t+.21-.49*abs(p.x));
    float l=texture(letters,st).r;
    c*=1.-.74*ease(.29,.43,abs(p.x))*ease(.55,.406,abs(p.x))*ease(.20,.116,abs(p.y-.015));
    vec3 tint=mix(vec3(1,.95,.84),vec3(1.,.748,.39),.33+.28*cos(p.x*15.-t*.81));
    if(st.y<.44)tint=mix(tint,vec3(1.),.49);
    vec3 text=tint*(1.03+.13*sin(p.y*12.+p.x*5.+t));
    text+=vec3(.43,.35,.29)*exp(-abs(p.x+.25*p.y+.86-.77*t)*13.);
    return mix(c,text,l*show);
}
void main(){
    vec2 p=(uv-.5)*vec2(16./9.,1.);
    vec3 c=sqrt(textureLod(source,uv,0.).rgb);
    vec3 scatter=textureLod(source,uv,3.5).rgb*.38+textureLod(source,uv,5.72).rgb*.62;
    c+=max(sqrt(scatter)-.19,0.)*vec3(.21,.174,.134);
    c=c*(1.-.32*dot(p,p)*dot(p,p));
    if(T>=53.43&&T<54.){
        // The shrinking circle folds the entire sky down to the final pinprick.
        float radius=1.17*pow(1.-ease(53.43,53.93,T),1.8);
        float d=length(p-vec2(0,.05));
        c*=ease(radius+.012,radius-.002,d);
        c+=vec3(1.2,.56,.21)*exp(-abs(radius-d)*128.)*ease(54.,53.84,T);
    }
    if(T>=60.)c=title((p+vec2(.433,-.018))*1.175,c);
    else if(T>=54.)c=title(p,c)*ease(53.96,54.28,T);
    c=max(c,0.);
    c=min(c,.83)+.18*(1.-exp(-max(c-.83,0.)/.18));
    float f=floor(T*24.+.005);
    vec2 q=(floor(uv*res)+vec2(f*31.,f*14.));
    float noise=grain(q)+grain(q*.687+13.)-1.;
    c+=noise*(.026+.047*max(c.g,c.r));
    if(T<60.)c*=ease(0.,.65,T)*ease(59.96,59.13,T);
    frag=vec4(c,1.);
}
