uniform vec3 eye;
uniform mat3 view;
uniform float lens, t;
uniform bool well;
uniform sampler2D sky;
const vec3 chalk = vec3(1., .938, .802);
const vec3 lead = vec3(.224, .26, .308);
const vec3 pitch = vec3(.012, .019, .033);
const vec3 red = vec3(1.07, .140, .048);

out vec4 color;

float hash(vec2 p) {
    vec3 v = fract(vec3(p.xyx) * vec3(.1031, .11369, .13787));
    v += dot(v, v.yzx + 19.19);
    return fract((v.x + v.y)*v.z);
}

float line(float x, float width) {
    float aa = max(.0001,fwidth(x));
    return (1.-smoothstep(width-aa*.55,width+aa*.55,abs(fract(x)-.5))) * (1.-smoothstep(.45,1.,aa));
}

float aperture(vec3 p) {
    // Slice the volume through the right-hand arcade in light space.
    vec2 w = p.yz + vec2(.78,.915)*(4.-p.x);
    float edge = abs(mod(w.y,8.)-4.);
    float gap = 3.03-abs(edge-.79) - max(w.x-.67,0.)*.67;
    return smoothstep(.0,.24,gap) * (1.-smoothstep(.12,.39,abs(edge-1.59))*.76)
            * smoothstep(-3.2,-2.1,w.x) * (1.-smoothstep(3.45,4.3,p.x));
}

vec3 heaven(vec3 ray, float skyMix) {
    vec2 p = ray.xy/ray.z;
    vec2 uv = vec2(.5,.68) + atan(ray.xy, vec2(ray.z))*vec2(.416,-.317);
    float clouds = texture(sky, uv + vec2(.007*t,-.004*t)).r;
    p.y -= well?0.:.028;
    float d = length(p);
    float r = well ? .054 + t*t*.012 : .017 + 1.45/(114.-eye.z);
    float edge = fwidth(d);
    float glow = exp(-4.*d);
    vec3 c = mix(lead*.13, chalk*1.27, mix(.19,clouds,skyMix));
    c = mix(c, chalk, .032 + .875*glow);
    c += vec3(1.,.62,.38)*(.39*exp(-13.*abs(d-r)));
    float theta = atan(p.y,p.x);
    float minute = line((theta+.12*t)*114.592,.08) * (1.-smoothstep(.12,.16,abs(d/r-1.47)));
    float hour = line((theta+.12*t)*11.4592,.038) * (1.-smoothstep(.24,.25,abs(d/r-1.47)));
    c -= .35 * max(minute,hour);
    for(int i=0;i<3;i++) {
        float dr = d - r*(1.24+.19*float(i));
        c -= .43 * (1.-smoothstep(.00016,.00016+edge,abs(dr)));
    }
    vec3 disc = red*(.8+textureLod(sky,vec2(.5)+.45*p/r,2.).r*.48);
    disc += vec3(.28,.31,.05)*smoothstep(.4,1.,-p.y/r);
    c = mix(c, disc,smoothstep(-edge*.5,edge*.5,r-d));
    c += chalk*(.63*exp(-790.*abs(d-r)));
    return c;
}

vec3 shafts(vec3 ray, float dist) {
    if (well) return vec3(0.);
    float path = min(13.,dist);
    float glow = .0;
    for (int i=0;i<21;i++){
        float u = (float(i)+.5)*(1./21.);
        glow += aperture(eye+u*path*ray);
    }
    float entry = pow(max(0.,dot(ray, normalize(vec3(1.,.78,.915)))),3.);
    return chalk*(.0048*path*glow)*(.38+.65*entry)*(1.-smoothstep(81.,95.,eye.z));
}

#ifdef CLOUD

in vec2 screen;

void main() {
    vec3 ray = normalize(transpose(view) * vec3(screen.x/.5625,screen.y,lens));
    color = vec4(heaven(ray,1.)+shafts(ray,100.),1.);
}

#else

in vec3 point;
in float tint;
in vec2 paving;

void main() {
    vec3 ray = point-eye;
    vec3 n = -normalize(cross(dFdx(point),dFdy(point)));
    vec3 an = abs(n);
    vec2 uv = an.y>.76 ? point.xz : an.z>an.x ? point.xy : point.zy;
    vec2 row = vec2(uv.x*.92,uv.y*2.4);
    row.x += floor(row.y)*.5;
    float joints = line(row.y+.5,.014) + line(row.x+.5,.008);
    float patina = hash(floor(row));
    vec3 light = normalize(vec3(1.,.68,.49));
    float slope = max(.0,dot(n,light));
    float rim = 1.-abs(dot(n,normalize(ray)));
    float shadow = well ? .24+.76*smoothstep(-.42,.5,sin(point.z*.78-.42*point.x)):
                   .057 + .93*aperture(point);
    float fill = max(0., dot(n, normalize(vec3(-1.,.56,-.27))));
    float exposure = .031 + slope*shadow + .32*fill*max(.0,n.y+.6);
    exposure += .29*pow(max(0.,rim),3.);
    if (!well && point.y < -3.21 && abs(point.x)<3.9){
        // Paving flags have their own joints and long recesses for brass inlay.
        joints = .0;
        patina = hash(floor(uv*.75));
        exposure *= .53;
        float f = abs(abs(paving.x)-2.);
        if (paving.y > .0 && (abs(f-.53)<.015 || abs(f-.47)<.006)) exposure = .57;
    }
    float burin = uv.x + .29*uv.y + .009*sin(uv.y*7.2+.43*uv.x);
    float hatch = .27*line(burin*38.,.18) + .22*line((uv.y-.2*uv.x)*30.,.12);
    float cut = (.79 + .28*patina) * tint * (1.-.46*joints);
    float density = max(0.,exposure*cut);
    density = max(.0,density - hatch*sqrt(density)*.78);
    vec3 stone = mix(pitch, lead, min(density*1.7,1.));
    stone = mix(stone, chalk, smoothstep(.11,.71,density));
    if(tint>1.55) stone = vec3(1.,.71,.32)*(.48+density);
    float dist = length(ray);
    float fog = 1.-exp(-.013*dist - .00051*dist*dist);
    vec3 fly = mix(stone, heaven(ray,smoothstep(19.,69.,dist)), fog);
    color = vec4(fly+shafts(normalize(ray),dist), 1.);
}
#endif
