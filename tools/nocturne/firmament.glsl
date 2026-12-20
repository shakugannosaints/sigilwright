#version 430
in vec2 uv;
out vec4 frag;
uniform sampler2D clouds;
uniform float T;
uniform vec2 jitter;
const float pi=3.14159265, tau=6.2831853;
const vec3 ink=vec3(.018,.026,.043), ivory=vec3(1,.931,.79), gold=vec3(1,.743,.409), verm=vec3(1.05,.153,.06);
mat2 r(float a) {return mat2(cos(a),sin(a),-sin(a),cos(a));}
float sat(float x){return clamp(x,0.,1.);}
float ease(float a,float b,float x){float v=sat((x-a)/(b-a));return v*v*(3.-2.*v);}
float hash(vec2 uv){
    vec3 p=fract(vec3(uv.xyx)*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float n(vec2 p){
    vec2 a=floor(p),b=fract(p);
    b=b*b*(3.-2.*b);
    return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
}
float fb(vec2 p){
    float f=0.,k=.54;
    for(int i=0;i<5;i++){f+=n(p)*k; p=mat2(1.56,-1.31,1.31,1.56)*p+14.7;k*=.493;}
    return f;
}
float line(float d, float w, float aa){return sat((w-abs(d))/aa+.5);}
float fold(float a,float count){float k=tau/count;return mod(a+.5*k,k)-.5*k;}
vec2 foldp(float a,float m,float d){float b=fold(a,m);return d*vec2(cos(b),sin(b));}
float sun(vec2 p,float radius){return ease(radius+.001,radius-.001,length(p));}

vec3 etching(vec2 p, float t, float intensity){
    vec2 st=p*vec2(.545,-.975)/(1.16+.027*t)+vec2(.5,.57-.006*t);
    float x=texture(clouds,st).r;
    return mix(vec3(.60,.72,.83),ivory,pow(x,.6))*pow(x,1.14)*intensity;
}
vec3 syzygy(vec2 p,float sc,float phase,float t,float red,float sky){
    vec2 q=p/sc;
    float l=length(q), a=atan(q.y,q.x), h=abs(l-1.);
    float k=fb(q*5.+vec2(0.,t*.16));
    float b=fb(normalize(q)*7.+p*.4-t*.081);
    float co=cos(a+1.63);
    float corona=(.27*exp(-h*1.7)+.57*exp(-h*20.)+.20*exp(-h*80.))*(.7+b*b*2.1);
    vec3 light=mix(gold,verm,red);
    vec3 c=ink+light*corona+sky*vec3(.39,.34,.27)*(.21+.65*k);
    c+=etching(p,t,sky);
    c=mix(c,mix(verm*(.85+.48*k),ivory,phase*.22),sun(p,sc));
    c=mix(c,ink*(.71+.46*k),sun(p-vec2(sc*phase*.44,sc*phase*.45),sc*.993)*ease(1.4,.6,phase));
    c+=ivory*exp(-h*330.)*(1.25+.22*sin(a*30.))*(.65+.5*co);
    // Radial burin strokes and a torn outer edge.
    float ray=hash(vec2(floor((a+pi)*470.),1.));
    c+=light*(.08+.45*ray)*exp(-abs(h-.01)*7./(.2+ray*ray))*step(1.01,l)*(.45+b);
    c+=light*.5*exp(-h*30.)*k;
    return c;
}
// A tide engraved by the perspective projection of several octaves of waves.
vec3 tide(vec2 p,float y,float t,float sc,float shift,vec3 light){
    float f=.16/max(.0001,y-p.y);
    vec2 q=vec2(p.x*f, f+.12*t);
    float w=n(q*vec2(13,49)-t*.49)+.4*n(q*vec2(42,140)+.35*t)+.15*n(q*vec2(97,266)-.6*t);
    float w2=fb(q*vec2(1.1,7.)+t*.23);
    float dist=abs((p.x-shift)+(.06+.45/f)*(w-.8));
    float trail=exp(-dist*dist/(sc*sc*.66));
    float glint=mix(.46,ease(.83,1.03,w+w2*.35),ease(6.,.85,f));
    float band=sin((q.y*70.+w2*25.)*3.2);
    return ink+light*(.15+trail)*(glint*(.5+.5*w2)+pow(glint,10.)*.59)*ease(90.,2.,f)
             +vec3(.14,.17,.2)*(.3+glint)*w2*(.9+.1*band)+light*.44*exp(-(y-p.y)*34.)*(.06+trail);
}
vec3 eclipse(vec2 p,float t){
    float jump=ease(5.15,6.25,t);
    float sc=.22+.008*t+jump*jump*.93;
    float dy=.047+.052*jump;
    vec3 c=syzygy(p-vec2(0,dy),sc,.08+.27*ease(2.8,6.,t),t,.43,.78);
    float y=-.25-.09*jump+.003*sin(p.x*46.+t);
    if(p.y<y) c=tide(p,y,t,sc,0.,vec3(1,.54,.25));
    return c;
}
// The six satellites, doubled triangles and rose correspond to the workshop plate.
float needle(vec2 p,float aa){
    return line(length(p),.006,aa)+line(length(p)-.015,.001,aa);
}
vec3 engraving(vec2 p, float a0,float t, int layer,float aa){
    vec3 c=vec3(0);
    float d=length(p),a=atan(p.y,p.x)+a0;
    vec2 m=foldp(a,6.,d),k=m-vec2(.75,0);
    float h=length(k), u=atan(k.y,k.x);
    if(layer==0){
        float twin=min(abs(foldp(a+pi*.5,3.,d).x-.5),abs(foldp(a-pi*.5,3.,d).x-.5));
        float guide=ease(.0,1.5,t-abs(fold(a+pi*.5,3.))*1.2);
        float mask=ease(.2,0.,fract(a/tau+.75)-t*.76);
        c+=gold*line(d-1.,.003,aa)*mask;
        c+=ivory*guide*line(twin,.0028,aa)*ease(1.005,1.,d);
        c+=gold*(line(d-.5,.002,aa)+line(m.x-.433,.0012,aa)*step(d,.5))*ease(.5,1.7,t);
        c+=ivory*line(d-.25,.0015,aa)*ease(1.,2.,t);
        float grow=ease(.8,2.6,t);
        c+=mix(verm,ivory,grow*.55)*line(d-abs(cos(3.*a))*grow,.003,aa*2.3)*grow;
        c+=gold*(line(h-.25,.002,aa)+line(h-.125,.001,aa)+line(foldp(u+pi,3.,h).x-.125,.002,aa)*step(h,.25))*ease(.9,1.5,t-d*.9);
        c+=ivory*needle(k,aa)*ease(1.1,2.,t);
        c+=gold*line(d-.75,.0008,aa)*ease(1.,2.,t);
        c+=gold*(line(min(abs(foldp(a+pi*.5,3.,d).x-.125),abs(foldp(a-pi*.5,3.,d).x-.125)),.0025,aa)*step(d,.25)+line(d-.125,.003,aa))*ease(1.2,2.4,t);
        c+=ivory*needle(m-vec2(1.,0.),aa)*guide;
    }else if(layer==1){
        // Perimeter of the brass instrument, cut in three runs.
        c+=ivory*line(d-1.,.002,aa);
        c+=gold*(line(d-.99,.001,aa)+line(d-1.09,.0015,aa)+line(d-1.125,.005,aa));
        c+=gold*line(d-1.16,.001,aa)*step(abs(fold(a,12.)),.21);
        float major=step(abs(fold(a,12.)),.018);
        float minor=step(abs(fold(a,60.)),.013);
        c+=ivory*line(fold(a,360.)*d,.001+.0006*major,aa)*step(1.012,d)*step(d,1.033+.027*minor+.045*major);
        vec2 b=foldp(a,12.,d)-vec2(1.162,0.);
        c+=gold*(line(abs(b.x)*.35+abs(b.y)-.019,.0021,aa)+needle(b,aa));
        vec2 tip=foldp(a,4.,d)-vec2(1.24,0);
        c+=ivory*line(abs(tip.y)+abs(tip.x)*.16,.009,aa);
    }else if(layer==2){
        c+=gold*(line(d-1.,.002,aa)+line(d-.95,.007,aa)+line(d-.93,.001,aa));
        vec2 z=foldp(a,24.,d);
        c+=gold*line(z.x-.985,.002,aa);
        c+=ivory*(line(length(z-vec2(.894,0.))-.095,.0016,aa)+needle(z-vec2(.89,0),aa));
        c+=gold*line(m.x-.835,.0018,aa);
        c+=ivory*line(d-.801,.001,aa)*step(.3,sin(a*182.));
    }else{
        float limit=ease(1.45,.99,d);
        c+=ivory*line(fold(a,48.)*d,.00075,aa)*limit*ease(.6+.3*cos(12.*a),.99,d);
        c+=gold*(line(d-.97,.002,aa)+line(d-1.,.0012,aa));
        c+=ivory*(line(d-(.88+.105*cos(a*12.)),.0015,aa*1.4)+line(d-.72,.001,aa));
        c+=gold*line(m.y,.001,aa)*limit;
        c+=gold*line(m.x-.866,.0032,aa)*limit;
    }
    return c;
}
// Intersect each moving plate in its own reference frame.
vec3 plate(vec2 p,float t,float radius,vec3 ang,float z,int layer){
    vec3 x=vec3(1.,0.,0.),y=vec3(0.,1.,0.);
    y.yz=r(ang.x)*y.yz;
    x.xz=r(ang.y)*x.xz;y.xz=r(ang.y)*y.xz;
    vec3 nrm=cross(x,y);
    vec3 dir=vec3(p,-1.32);
    float depth=(z-1.32)*nrm.z/dot(dir,nrm);
    vec3 pt=vec3(0,0,1.32-z)+dir*depth;
    vec2 g=vec2(dot(x,pt),dot(y,pt))/radius;
    float aa=clamp(length(fwidth(g))*.72,.0004,.04);
    if(depth<0.||length(g)>1.5)return vec3(0);
    return engraving(g,ang.z,t,layer,aa)*ease(.005,.11,abs(nrm.z));
}
vec3 clockwork(vec2 p,float t){
    float s=ease(0.,4.5,t), b=1.-s;
    float slide=ease(4.62,6.,t);
    float z=(.33+.12*exp(-.5*t))*(1.+b*1.85+slide*.03);
    p+=vec2(.144,.044)*slide;
    vec3 c=syzygy(p,z*.756,.65*b,t,.8,.42);
    c*=.87-.48*slide;
    c+=plate(p,t,z,vec3(1.33*b,-.68*b,b*2.1),0.,0)*1.45;
    c+=plate(p,t,z*1.012,vec3(1.33*b,-.68*b,-1.8*b-.14*t),0.,1)*ease(0.,1.7,t);
    c+=plate(p,t,z*1.29,vec3(.8*sin(2.*t)*b,-2.25*b,-t*.32),-.045,2)*(.84-.69*slide);
    c+=plate(p,t,z*2.15,vec3(2.2*b,.43*b,.13*t),-.21,3)*(.63-.58*slide);
    c+=plate(p,t,z*1.08,vec3(1.97*b,1.4*b,.14*t),.14,3)*.58*(1.-slide);
    return c;
}
vec3 galaxy(vec2 p,float t){
    vec2 d=r(.47+.034*t)*p;
    d.y+=.022*t-.18;
    float gas=fb(d*3.2+.018*t);
    float cloud=fb(d*8.+gas*3.5);
    float band=exp(-abs(d.y+.2*(gas-.5))*8.7);
    vec3 c=ink+vec3(.041,.105,.158)*gas;
    c+=mix(vec3(.072,.3,.53),gold,cloud*cloud)*(cloud*cloud*1.7+.21)*band;
    c+=etching(p,t,.35);
    for(int i=0;i<3;i++){
        vec2 w=d*(128.+80.*i)+float(i)*48.+float(i)*t*vec2(.45,.2);
        float k=hash(floor(w));
        float star=exp(-dot(fract(w)-.5,fract(w)-.5)*220.);
        c+=mix(ivory,vec3(.59,.8,1.),k)*star*step(.953-band*.27,k)*(.22+band*1.4);
    }
    return c;
}
vec3 zenith(vec2 p,float t){
    float k=ease(0.,3.,t);
    vec2 q=p+vec2(.16-.25*k,.0);
    vec3 c=syzygy(q,.34-.07*k,1.5,t,.95,1.15);
    float y=-.23-.06*k;
    if(p.y<y)c=tide(p,y,t*2.,.24,-.16+.25*k,verm);
    c+=plate(q,4.,.456,vec3(.4,.23,k*.56),0.,1)*.73;
    return c;
}
vec3 finale(vec2 p,float t){
    float k=t/3.;
    p=r(.95*k*k)*p/(.71+k*.32);
    vec2 q=foldp(atan(p.y,p.x)+.23*t,12.,length(p));
    float f=fb(vec2(3.7*q.x-t,8.*q.y));
    vec3 c=mix(ink,verm,.9*f+.12);
    c*=.73+.26*sin(19.*q.x);
    c+=etching(q.yx,.21*t,.71)*1.4;
    for(int i=0;i<5;i++){
        float id=float(i);
        float v=fract(k+id*.2);
        float size=.096*exp(3.14*v);
        float reveal=ease(0.,.12,v)*ease(1.,.85,v);
        c+=plate(p,3.,size,vec3(.15*sin(id+t),.13*cos(id-t),.26*t*(mod(id,2.)*2.-1.)+id),0.,i%4)*reveal;
    }
    return c;
}
vec3 returnFlight(vec2 p,float t){
    float turn=ease(0.,2.83,t),release=ease(2.05,2.97,t);
    vec2 g=r(-.63*sin(3.14159*turn))*p;
    vec3 c=eclipse(g,3.+t);
    vec2 h=g-vec2(0,.05);
    for(int i=0;i<3;i++){
        float id=float(i);
        float scale=(.29+id*.22)*(.6+.41*turn+.83*release);
        c+=plate(h,3.,scale,vec3(.51*id*(1.-turn),-.25*id,sin(t+id)+id*t*.22),0.,i+1)
            *(.68-.14*id)*ease(2.74,1.9,t);
    }
    return c;
}
vec3 epilogue(vec2 p,float t){
    float sc=.331-.014*ease(0.,6.,t);
    vec3 c=syzygy(p,sc,.035,t,.14,.59);
    c*=.24+.54*ease(.23,.56,length(p*vec2(.8,1)));
    c+=plate(p,4.,sc*1.07,vec3(.0,.0,-t*.036),0.,1)*.35;
    c+=plate(p,4.,sc*1.57,vec3(.0,.0,.034*t),0.,3)*.125;
    return c;
}
void main(){
    vec2 p=(uv-.5+jitter)*vec2(16./9.,1);
    vec3 c;
    if(T<6.)c=eclipse(p,T);
    else if(T<12.)c=clockwork(p,T-6.);
    else if(T<36.)c=galaxy(p,T-30.);
    else if(T<42.)c=ink+verm*.35*exp(-length(p)*12.);
    else if(T<45.)c=zenith(p,T-42.);
    else if(T<51.)c=finale(p,T-48.);
    else if(T<54.)c=returnFlight(p,T-51.);
    else if(T<60.)c=epilogue(p,T-54.);
    else {
        vec2 q=p-vec2(.375,.079);
        c=syzygy(q,.283,.24,3.8,.66,.88);
        c+=plate(q,4.,.311,vec3(0,0,.0),0.,1)*.93;
        c+=plate(q,4.,.523,vec3(0,0,.03),0.,3)*.36;
        c+=etching(p,4.,.41);
        if(p.y<-.284)c=tide(p,-.284,3.5,.29,.375,vec3(1.,.468,.23));
        c*=.31+.69*ease(-.52,.147,p.x);
    }
    frag=vec4(c,1.);
}
