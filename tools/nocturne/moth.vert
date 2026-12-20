#version 430
in vec3 shape;
in vec4 pos;
in vec4 pose;
in vec2 cycle;
out vec2 st;
out float part, value, light;
out vec3 pt;
const float tau=6.2831853;
mat2 R(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}

vec3 wing(float side,vec2 uv){
    float w=uv.x;
    float f=.43-uv.y;
    float phase=pose.w-(.54*w+.86*uv.y)*cycle.x;
    float flap=cycle.x*sin(phase)+cycle.y;
    float camber=.079*sin(w*3.14159)*cos(phase-.34);
    float curl=.048*sin(w*6.-phase)*smoothstep(.56,.74,uv.y);
    vec3 p=vec3(w+.018,f+.035*sin(phase)*w,camber+curl);
    p.xz=R(flap)*p.xz;
    p.x*=side;
    return p;
}
void main(){
    float x=shape.x,y=shape.y,k=shape.z;
    st=shape.xy;
    part=abs(k);
    value=pos.w;
    vec3 p;
    float side=sign(k);
    if(part<1.5){
        p=wing(side,st);
        vec3 N=normalize(cross(wing(side,st+vec2(.002,0))-p,wing(side,st+vec2(0,.002))-p));
        light=.49+.62*abs(dot(N,normalize(vec3(-.37,.52,1.))));
    }else if(part<2.5){
        float h=mix(-.318,.152,x);
        float w=.044*sqrt(max(0.,sin(3.14159*x)))*(.58+.46*x+.33*exp(-pow(13.*abs(x-.74),2.)));
        w*=1.+.062*cos(x*91.);
        p=vec3(w*sin(y*tau),h,w*cos(y*tau)+.014+.04*pow(1.-x,3.)*sin(pose.w));
        light=.68+.35*cos(y*tau+.58);
    }else{
        float w=.002+(.011+.014*sin(3.14159*x))*abs(sin(122.*x))*sin(3.14159*x);
        p=vec3((x*.088+.067*x*x+w*(y-.5)+.019)*side,.121+x*.211-.062*x*x*x,.03+.041*x);
        light=.89;
    }
    p.yz=R(pose.y)*p.yz;
    p.xz=R(pose.z)*p.xz;
    p.xy=R(pose.x)*p.xy;
    p*=pos.z;
    p.xy+=pos.xy;
    pt=p;
    // A longer lens for the close-focus macro.
    float d=1.-p.z/(1.82+pos.z*1.23);
    gl_Position=vec4(p.xy*vec2(1.125,2.),-p.z*.22,d);
}
