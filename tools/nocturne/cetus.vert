#version 430
in vec3 mesh;
uniform float T, vapor;
out vec3 xyz,ud;
out float speck;
const float pi=3.14159265,tau=6.2831853;
mat2 r(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
float ease(float a,float b,float x){float v=clamp((x-a)/(b-a),0.,1.);return v*v*(3.-2.*v);}
float hash(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);
}
void main(){
    float u=mesh.x,w=mesh.y,side=sign(mesh.z),id=abs(mesh.z);
    float v=w*tau,a=T<40.?T-30.:T-42.;
    float phase=1.2+a*1.82;
    float x=u,y,z;
    // Smooth radial sections along the body, with a flattened jaw.
    if(id<1.5){
        float radius=(.115-.097*ease(.33,.93,u))*pow(1.-pow(1.-min(1.,u/.37),2.2),.52)*ease(1.,.952,u);
        float lower=1.-.19*ease(.22,.0,u);
        y=radius*sin(v)*(sin(v)<0.?lower:.83);
        z=radius*cos(v)*.86;
        y+=(.039-.017*sin(u*10.))*ease(.31,.0,u);
        // Throat pleats and the irregular tubercles on the rostrum.
        float pleats=sin(v*44.);
        y-=.0013*pleats*ease(.0,.11,u)*ease(.45,.3,u)*ease(.0,-.8,sin(v));
        y+=.0017*sin(172.*x)*ease(.24,.08,u)*ease(.05,.44,sin(v));
    }else if(id<2.5){
        // Long, raked pectoral fins.
        x=.298+.18*u+.06*pow(u,4.)+.043*cos(v)*pow(max(0.,1.-u*u),.65)*(.81+.22*sin(8.*u));
        y=-.024-.171*u+.053*pow(u,4.)+.014*sin(v)*(1.-u*u)+.071*u*sin(phase*.91+side*.27-u);
        z=side*(.075+.162*u-.032*u*u);
        x+=.004*cos(52.*u)*ease(.0,.58,cos(v))*sin(pi*u);
    }else if(id<3.5){
        // Two distinct flukes, forming a central notch.
        x=.933+.115*u*u+.036*cos(v)*pow(max(0.,1.-u),.56)+.018*sin(6.3*u)*cos(v);
        y=.014*sin(v)*(1.-u)-.036*u*u;
        z=.195*side*u;
        y+=.24*(x-.93)*cos(phase-3.);
    }else{
        // Low hooked dorsal fin.
        x=.641+.074*u+.046*cos(v)*(1.-u);
        y=.04+.056*sin(1.61*u);
        z=.012*sin(v)*(1.-u);
    }
    ud=mesh;
    float bend=ease(.23,1.,x);
    vec2 section=vec2(y,z);
    section=r(.18+.16*sin(phase-.2)+.42*bend)*section;
    float sweep=phase-3.6*x;
    float arc=bend*.112*sin(sweep);
    float tangent=.19*sin(sweep)-bend*.41*cos(sweep);
    vec3 p=vec3(x-.46-section.x*tangent,section.x+arc+.038*sin(4.8*x+.5),section.y+.064*bend*cos(.71*phase-2.*x));
    bool warm=T>40.;
    float tilt=warm?.52-.331*a:-.36+.21*sin(.94*a-.46);
    p.yz=r(warm?-.32+.26*sin(a*1.41):-.38+.42*sin(a*.86-1.9))*p.yz;
    p.xz=r(warm?.48-.4*a:.52-.24*a)*p.xz;
    p.xy=r(tilt)*p.xy;
    float length=warm?1.62+.193*a:1.225+.44*pow(abs(.35*a-1.),2.);
    p*=length;
    vec2 origin=warm?vec2(.87-.646*a,.096-.016*a):vec2(.36-.139*a,-.14+.058*a);
    p.xy+=origin;
    float key=hash(mesh.xy);
    float key2=hash(mesh.yx+22.);
    float key3=hash(mesh.xy-9.);
    float amount=warm?0.:max(ease(.92,.0,a),ease(4.32,6.,a));
    float breakup=amount*(.46+key3);
    if(vapor>0.){
        breakup+=.018*pow(key2,9.);
        p+=vec3(key-.5,key2-.5,key3-.5)*breakup;
        if(warm){
            p.x+=.19*key*key;
            p.y+=(.23+.16*cos(p.x*7.+a*2.1))*pow(key,3.)*(key2-.5);
        }else p.xy=r(breakup*(a<3.?-2.:2.6))*p.xy;
    }
    xyz=p;
    float d=1.-p.z*.61;
    gl_Position=vec4(p.xy*vec2(1.125,2.),-p.z*.58,d);
    gl_PointSize=(1.48+6.4*pow(key3,22.))/max(.5,d);
    speck=key3;
}
