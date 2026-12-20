#version 430
uniform sampler2D sampleFrame;
uniform float weight;
in vec2 uv;
out vec4 frag;
void main(){
    vec3 c=clamp(texture(sampleFrame,uv).rgb,0.,1.55);
    frag=vec4(c*c*weight,weight);
}
