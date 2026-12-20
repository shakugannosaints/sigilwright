#version 430
in vec3 xyz,ud;
in float speck;
uniform float T,vapor;
out vec4 frag;
const float tau=6.2831853;
float ease(float a,float b,float x){float v=clamp((x-a)/(b-a),0.,1.);return v*v*(3.-2.*v);}
float hash(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);
}
void main(){
    bool warm=T>40.;
    float a=warm?T-42.:T-30.;
    float u=ud.x,v=ud.y*tau,id=abs(ud.z);
    float d=atan(sin(v),abs(cos(v)));
    vec3 brass=vec3(1.22,.79,.31),pearl=vec3(.97,.93,.81);
    if(vapor>0.){
        float b=1.-length(gl_PointCoord-.5)*2.;
        float k=.097+1.53*pow(speck,8.);
        vec3 star=mix(vec3(.64,.79,1.),brass,ease(.82,1.,speck));
        frag=vec4(star*k*max(0.,b)*(warm?.62:ease(6.,5.7,a)),1.);
        return;
    }
    vec3 N=normalize(cross(dFdx(xyz),dFdy(xyz)));
    float light=dot(N,normalize(vec3(-.4,.81,.41)));
    float rim=pow(1.-abs(N.z),2.);
    float ink=hash(floor(ud.xy*vec2(931,719)));
    float h=.5+.5*sin(83.*v+sin(28.*u+v*7.)*.54);
    float crossh=.5+.5*sin(1442.*u+v*75.+sin(93.*u)*3.);
    vec3 blue=warm?vec3(.16,.073,.062):vec3(.093,.19,.27);
    vec3 c=vec3(.014,.022,.032)+blue*(.2+.5*light+.42*h+.32*crossh)*(.8+.48*ink);
    c+=pearl*pow(max(0.,light),4.)*(.16+.15*h+.31*crossh)*(.64+.48*ink);
    if(id<1.5){
        float lip=.176*ease(.32,.0,u)-.22*ease(.12,.24,u);
        float chin=ease(.45,.26,u)*ease(lip+.02,lip-.04,d);
        float ribs=sin(34.*(d-lip)+u*7.+1.2*sin(12.*u));
        c=mix(c,pearl*(.51+.22*ribs+.15*crossh+.23*ink),chin*.97);
        c+=pearl*ease(.023,.003,abs(d-lip))*ease(.26,.22,u);
        c*=1.-.83*ease(.056,.007,abs(d-lip+.038))*ease(.24,.19,u);
        float eye=length(vec2(u-.24,(d+.193)*.104));
        c=mix(c,vec3(.009),ease(.013,.008,eye));
        c+=brass*(ease(.0014,0.,abs(eye-.009))+ease(.003,.001,eye))*1.6;
        // Instrument graduations printed on the flank.
        vec2 q=vec2(u-.43,d*.1);
        float theta=atan(q.y,q.x),l=length(q);
        float arc=ease(.0014,.0003,min(abs(l-.057),abs(l-.066)));
        arc+=ease(.0012,.0003,abs(l-.049))*step(.32,sin(52.*theta));
        float tri=min(abs(l*cos(mod(theta+tau/6.,tau/3.)-tau/6.)-.020),
                      abs(l*cos(mod(theta,tau/3.)-tau/6.)-.020));
        arc+=ease(.00098,.00017,tri)*step(l,.04);
        arc+=ease(.00092,.00012,min(abs(l-.04),abs(l-.02)));
        arc+=ease(.0011,.00015,abs(l-.041*abs(sin(3.*theta))));
        float satellite=mod(theta,tau/6.)-tau/12.;
        arc+=ease(.001,.00015,abs(length(l*vec2(cos(satellite),sin(satellite))-vec2(.043,0.))-.013));
        arc+=ease(.0009,.0001,abs(l*sin(satellite*2.)))*step(l,.075);
        float tail=ease(.48,.55,u)*ease(.94,.86,u);
        float curl=sin((d+.036*cos(68.*u)+.22*sin(25.*u)+.17*cos(11.*u))*26.);
        float filigree=tail*smoothstep(.89,.995,curl)*ease(.96,.23,abs(d+.24*sin(21.*u)));
        float line=abs(d+.3*sin(14.*u)+.12);
        arc+=.61*filigree+.71*ease(.018,.005,line)*tail;
        c+=brass*arc*(warm?1.09:.79);
        float freckles=hash(floor(vec2(u*253.,d*24.)));
        c+=brass*ease(.939,.995,freckles)*ease(.24,.43,u)*.29;
    }else{
        c+=pearl*(.8*ease(.64,.93,u)+.21*h)*(.69+.43*ink);
    }
    c+=mix(pearl,brass,.28)*rim*(.38+.72*ink);
    if(warm)c*=vec3(.74,.58,.48);
    float opacity=warm?1.:ease(.1,.98,a)*ease(5.48,4.38,a);
    frag=vec4(c,opacity);
}
