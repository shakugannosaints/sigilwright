#version 430
uniform sampler2D atlas;
uniform float T;
in vec2 st;
in float part,value,light;
in vec3 pt;
out vec4 frag;
void main(){
    vec3 c;
    if(part<1.5){
        vec4 w=texture(atlas,st);
        if(w.a<.45)discard;
        c=w.rgb;
        float v=distance(st,vec2(.585,.262));
        float pulse=.5+.5*sin(29.*v-3.*T);
        c+=vec3(1.8,.13,.008)*smoothstep(.10,.43,c.r-c.g)*pulse;
        c*=.52+.50*smoothstep(.0,.23,st.x);
        c+=vec3(.27,.096,.022)*exp(-abs(v-.064)*140.)*pulse;
    }else if(part<2.5){
        float f=sin(88.*st.x+.6*sin(st.y*30.));
        float pile=fract(sin(dot(floor(st*vec2(182.,83.)),vec2(3.951,16.46)))*793.73);
        c=mix(vec3(.13,.082,.047),vec3(.91,.69,.39),smoothstep(-1.,1.,f));
        if(st.x>.56)c=mix(vec3(.23,.12,.064),vec3(1,.87,.64),.5+.28*sin(st.y*55.+19.*st.x)+.19*sin(23.*st.y+6.*st.x)+.075*f);
        c*=.67+.45*pile;
        float eye=length(vec2((st.x-.94)*1.92,abs(st.y-.5)-.301));
        if(eye<.076)c=vec3(.071,.013,.007)+.12*smoothstep(.054,.076,eye);
    }else{
        c=vec3(.98,.761,.45)*(.8+.18*cos(85.*st.x));
    }
    if((T>18.&&T<24.)||(T>45.&&T<48.))c*=.78;
    c*=light*(1.04+.092*sin(11.*pt.x+T*1.74));
    c*=mix(vec3(.93,.66,.46),vec3(1.),light);
    c=mix(vec3(.018,.023,.028),c,value);
    frag=vec4(c,1.);
}
