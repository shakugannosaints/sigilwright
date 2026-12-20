#version 430
uniform sampler2D scene,play;
uniform float T;
uniform vec2 res;
in vec2 uv;
out vec4 frag;
const vec3 red=vec3(1.05,.129,.039),amber=vec3(1.08,.84,.49);
const vec2 aspect=vec2(1.7777778,1.);
float ease(float a,float b,float x){float v=clamp((x-a)/(b-a),0.,1.);return v*v*(3.-2.*v);}
float hash(vec2 p){
    vec3 v=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);
}
vec3 live(vec2 p,vec2 center,float zoom){
    vec2 st=vec2(.5)+((p+center*(zoom-1.))/zoom)/aspect;
    st.y=1.-st.y;
    float level=max(0.,log2(float(textureSize(play,0).x)/res.x/zoom));
    vec3 col=textureLod(play,st,level).rgb;
    // Pull the brass hairlines up for small screens. Sample only inside the original frame.
    vec3 soft=textureLod(play,st,1.65+level).rgb;
    col+=.31*max(col-soft,0.);
    col+=max(soft-.063,0.)*.09;
    col=col*vec3(1.085,1.055,1.01)-vec3(.009,.007,.012);
    return max(vec3(0),col);
}
vec3 portal(vec2 p,vec3 old,vec3 opening,float progress,float petals,float rake){
    float theta=atan(p.y,p.x);
    float k=ease(0.,1.,progress);
    float d=length(p)*(1.+.1*cos(petals*theta+rake*progress));
    float border=k*1.45-.07;
    float cut=d-border;
    float nib=hash(floor(p*vec2(257.,1503.)))*.012;
    float rays=hash(vec2(floor(theta*267.),14.));
    float blend=ease(.011,-.013,cut+nib);
    vec3 c=mix(old,opening,blend);
    c+=amber*(exp(-abs(cut-.009)*430.)+exp(-abs(cut-.026)*750.)*.56);
    c+=red*exp(-abs(cut)*21.)*(.13+.6*rays*rays);
    return c;
}
void main(){
    vec2 p=(uv-.5)*aspect;
    vec3 c=texture(scene,uv).rgb;
    if(T>=11.36&&T<18.){
        vec2 o=vec2(-.144,-.044);
        float thrust=ease(17.16,18.,T);
        vec3 game=live(p,o,1.+.43*ease(13.94,11.9,T)+thrust*thrust*3.);
        if(T<12.)c=portal(p-o,c,game,(T-11.36)/.64,6.,.0);
        else if(T<17.42)c=game;
        else c=portal(p-o,game,c,(T-17.42)/.58,6.,2.);
    }else if(T>=23.48&&T<30.){
        float start=ease(23.52,24.,T);
        float end=ease(29.18,30.,T);
        vec3 game=live(p,vec2(-.24+.55*end,.0),1.+.41*ease(26.55,23.53,T)+.16*ease(28.42,29.18,T)+.35*end*end);
        if(T<24.){
            // Pull the scarlet strand through the white-out of the last arch.
            float sweep=.52*p.y+.087*sin(6.*p.x+T*6.)+p.x;
            float d=sweep-(start-.5)*2.74;
            float split=ease(.1,-.1,d);
            c=mix(c,game,split)+red*exp(-abs(d)*15.)+amber*.76*exp(-abs(d-.021)*284.);
        }else if(T<29.27)c=game;
        else {
            float d=length(p-vec2(.34,-.12));
            float k=hash(floor(p*vec2(537,704)));
            float alpha=ease(.0,.44,end*1.87-d*.88+.13*(k-.5));
            c=mix(game,c,alpha)+max(game-.17,0.)*sin(3.14159*end)*1.21;
        }
    }else if(T>=35.18&&T<40.){
        float k=ease(35.18,36.,T);
        float plunge=ease(39.16,40.,T);
        vec3 game=live(p,vec2(0,.212),1.62+.23*ease(37.6,35.2,T)-.059*ease(37.8,39.23,T)+.43*plunge);
        game*=mix(.18,1.,ease(1.,.46,length(p*vec2(1.14,1.12))));
        if(T<36.){
            vec3 stars=max(c-.19,0.);
            c=mix(c,game,k)+stars*(sin(3.14159*k)*.91);
        }else if(T<39.52)c=game;
        else{
            float dist=length((p-vec2(0.,.073))*vec2(.65,1.3));
            float close=ease(39.52,40.,T);
            float visibility=ease(-.17,.15,.97-dist-1.18*close);
            c=mix(c,game,visibility);
        }
    }
    frag=vec4(max(c,0.),1.);
}
