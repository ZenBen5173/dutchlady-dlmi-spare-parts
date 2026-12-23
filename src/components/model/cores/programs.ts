import type { GLProgram } from "./GLStage";

/** Shared GLSL: uniforms, noise and helpers. */
const HEAD = `
precision highp float;
uniform float uT; uniform vec2 uRes; uniform float uEnergy; uniform float uPulse; uniform float uProgress;
uniform vec2 uMouse; uniform float uHover;
const float PI = 3.14159265;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise3(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  float n000=hash3(i), n100=hash3(i+vec3(1,0,0)), n010=hash3(i+vec3(0,1,0)), n110=hash3(i+vec3(1,1,0));
  float n001=hash3(i+vec3(0,0,1)), n101=hash3(i+vec3(1,0,1)), n011=hash3(i+vec3(0,1,1)), n111=hash3(i+vec3(1,1,1));
  return mix(mix(mix(n000,n100,f.x),mix(n010,n110,f.x),f.y), mix(mix(n001,n101,f.x),mix(n011,n111,f.x),f.y), f.z);
}
float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*noise3(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return s; }
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
vec2 centered(){ return (gl_FragCoord.xy - 0.5*uRes) / min(uRes.x, uRes.y) * 2.0; }
// distance to a progress arc of radius R that starts at the top and runs clockwise for prog (0..1), with round ends
float arcDist(vec2 uv, float R, float prog){
  float ang = mod(PI * 0.5 - atan(uv.y, uv.x), 2.0 * PI) / (2.0 * PI);
  if (ang <= prog) return abs(length(uv) - R);
  float e = prog * 2.0 * PI;
  return min(length(uv - vec2(0.0, R)), length(uv - R * vec2(sin(e), cos(e))));
}
vec4 out4(vec3 c){ c = 1.0 - exp(-c); float a = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0); return vec4(c, a); }
`;

/**
 * Holographic core in the spirit of a film AI's interface: three gyroscope rings tilted in 3D and turning on
 * their own axes, segmented instrument rings, a radar sweep and a bright pulsing reactor in the middle.
 * Cyan while idle, warm gold while learning.
 */
export const HOLO: GLProgram = {
  fragment: `${HEAD}
// crisp line with a soft glow around it
float line(float d, float w){ d = abs(d); return smoothstep(w, 0.0, d) + 0.35 * exp(-d / (w * 6.0)); }
// a thin ring of radius r seen tilted in 3D: rotate the plane, squash it, and fade its back half
vec3 gyro(vec2 uv, float r, float tilt, float spin, float yaw, vec3 col, float dash){
  vec2 p = rot(yaw) * uv;
  float c = max(cos(tilt), 0.16);
  vec2 q = vec2(p.x, p.y / c);
  float d = (length(q) - r) * c;
  float a = atan(q.y, q.x);
  float front = 0.3 + 0.7 * smoothstep(-0.6, 0.6, sin(a));
  float seg = step(0.22, fract(a / (2.0*PI) * dash + spin));
  float g = line(d, 0.0035) * (0.25 + 0.75 * seg) * front;
  float bead = exp(-pow(mod(a - spin * 6.2831, 6.2831) - PI, 2.0) * 60.0) * line(d, 0.009);
  return col * (g * 0.8 + bead * 2.2);
}
void main(){
  vec2 uv0 = centered();
  vec2 m = clamp(uMouse, -1.5, 1.5);
  vec2 uv = uv0 - m * 0.04;
  float r = length(uv), a = atan(uv.y, uv.x);
  float e = uEnergy;
  vec3 cyan = vec3(0.2, 0.8, 1.0), gold = vec3(1.0, 0.6, 0.15);
  vec3 col1 = mix(cyan, gold, e), col2 = mix(vec3(0.3, 0.55, 1.0), vec3(1.0, 0.35, 0.2), e);
  vec3 c = vec3(0.0);

  // reactor: white-hot centre with a coloured corona and a slowly turning star of rays
  float beat = 0.8 + 0.2 * sin(uT * 3.0) + e * 0.5 + uPulse + uHover * 0.4;
  c += vec3(1.0) * exp(-r * 38.0) * 1.6 * beat;
  c += col1 * exp(-r * 9.0) * 0.9 * beat;
  float rays = pow(abs(cos(a * 6.0 + uT * 0.4)), 40.0) + 0.6 * pow(abs(cos(a * 6.0 - uT * 0.7 + 0.26)), 60.0);
  c += col1 * rays * exp(-r * 9.0) * 0.5 * beat;
  // inner core ring with fine dashes
  c += col1 * line(r - 0.16, 0.003) * step(0.35, fract(a / (2.0*PI) * 36.0 - uT * 0.3)) * 1.2;
  c += col1 * line(r - 0.2, 0.002) * 0.6;

  // instrument rings: segmented arcs at fixed radii, turning at different speeds
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float rr = 0.3 + fi * 0.075 + (fi > 2.5 ? 0.38 : 0.0);
    float n = 3.0 + fi * 5.0;
    float spin = uT * (0.04 + 0.035 * fi) * (mod(fi, 2.0) < 1.0 ? 1.0 : -1.0) * (1.0 + e * 2.5);
    float seg = step(0.35, fract(a / (2.0*PI) * n + spin));
    c += col2 * line(r - rr, 0.0022) * seg * 0.7;
  }
  // thick data arcs that grow and shrink like readouts
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float start = fract(fi * 0.37 + uT * 0.03 * (fi + 1.0));
    float len = 0.08 + 0.12 * (0.5 + 0.5 * sin(uT * (0.6 + fi * 0.3) + fi * 2.0)) + e * 0.1;
    float t = fract(a / (2.0*PI) - start);
    c += col1 * smoothstep(0.012, 0.0, abs(r - 0.52 - fi * 0.018)) * step(t, len) * 0.55;
  }
  // tick ring with a few lit marks
  float tk = fract(a / (2.0*PI) * 120.0);
  float ticks = smoothstep(0.88, 0.9, tk) * smoothstep(0.885, 0.895, r) * smoothstep(0.94, 0.93, r);
  float lit = step(0.75, hash(vec2(floor(a / (2.0*PI) * 120.0), floor(uT * (2.0 + 6.0*e)))));
  c += col1 * ticks * (0.3 + lit * 1.2);

  // radar sweep inside the instrument rings
  float sw = mod(a - uT * (0.7 + e * 2.0), 2.0 * PI);
  c += col1 * exp(-sw * 4.0) * smoothstep(0.62, 0.25, r) * smoothstep(0.17, 0.25, r) * 0.25;

  // gyroscope rings in 3D, swinging to face the cursor; outer layers move more (parallax)
  float face = uHover * 0.6;
  float my = atan(m.y, m.x) + PI * 0.5;
  vec2 g1 = uv0 - m * 0.08, g2 = uv0 - m * 0.12, g3 = uv0 - m * 0.06;
  c += gyro(g1, 0.66, mix(1.2 + 0.2 * sin(uT * 0.3), 0.5, face), uT * 0.12, mix(uT * 0.21, my, face), col1, 3.0);
  c += gyro(g2, 0.78, mix(1.3, 0.7, face), -uT * 0.09, mix(-uT * 0.17 + 2.0, my + 1.0, face), col2, 5.0);
  c += gyro(g3, 0.6, mix(0.95 + 0.3 * sin(uT * 0.2 + 1.0), 0.3, face), uT * 0.15, mix(uT * 0.33 + 4.0, my - 1.0, face), mix(col1, vec3(1.0), 0.4), 2.0);

  // a targeting reticle where the cursor is
  vec2 dm = uv0 - m;
  float rm = length(dm);
  c += col1 * uHover * line(rm - 0.07, 0.002) * step(0.5, fract(atan(dm.y, dm.x) / (2.0*PI) * 4.0 + uT * 0.5)) * 0.9;

  // learned-movement shockwave
  c += col1 * line(r - (0.15 + (1.0 - uPulse) * 0.8), 0.005) * uPulse * 2.0;

  // retraining progress arc
  if (uProgress > 0.0) {
    c += col1 * line(arcDist(uv, 0.97, uProgress), 0.004) * 1.6;
  }
  // faint scanlines and outer fade
  c *= 0.94 + 0.06 * sin(gl_FragCoord.y * 1.5 + uT * 10.0);
  c *= smoothstep(1.02, 0.94, r);
  gl_FragColor = out4(c * 1.2);
}`,
};

/**
 * A ball of flowing liquid light, like a voice assistant listening: a glass sphere whose inside is
 * domain-warped noise in three colours, with a bright rim, a highlight and a soft halo. Its surface
 * wobbles and the colours stream faster while learning.
 */
export const LIQUID: GLProgram = {
  fragment: `${HEAD}
float fbm3(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*noise3(p); p=p*1.9+vec3(1.7,9.2,3.1); a*=0.5; } return s / 0.875; }
void main(){
  vec2 uv = centered() * 1.15;
  vec2 m = clamp(uMouse * 1.15, -2.0, 2.0);
  float e = uEnergy;
  float a = atan(uv.y, uv.x);
  // the surface reaches out towards the cursor
  vec2 md = length(m) > 0.001 ? normalize(m) : vec2(0.0, 1.0);
  float reach = uHover * 0.14 * pow(max(dot(normalize(uv + 1e-5), md), 0.0), 6.0);
  float R = 0.72 + reach + 0.03 * sin(uT * 1.3) + (0.006 + 0.012 * e) * sin(a * 3.0 + uT * 2.0) * sin(a * 2.0 - uT * 1.4) + uPulse * 0.03;
  float r = length(uv);
  vec3 cA = mix(vec3(0.1, 0.45, 1.0), vec3(0.55, 0.2, 1.0), e);
  vec3 cB = mix(vec3(0.0, 0.95, 0.95), vec3(1.0, 0.25, 0.65), e);
  vec3 cC = mix(vec3(0.75, 0.3, 1.0), vec3(1.0, 0.6, 0.2), e);
  vec3 c = vec3(0.0);

  // halo around the ball
  // fades to nothing before the canvas edge, so it never looks cut off
  float halo = exp(-max(r - R, 0.0) * 7.0) * smoothstep(R - 0.02, R + 0.02, r) * smoothstep(1.12, 0.8, r);
  c += mix(cA, cB, 0.5 + 0.5 * sin(a + uT)) * halo * (0.35 + 0.4 * e + uPulse * 0.6);

  if (r < R) {
    vec2 q = uv / R;
    float z = sqrt(max(0.0, 1.0 - dot(q, q)));
    vec3 n = vec3(q, z);
    float sp = 0.25 + e * 0.6;
    // two layers of warped noise at different depths, rotating
    vec3 p = n * 1.1;
    // stir the liquid around where the cursor points
    float stir = uHover * exp(-length(q - m / R) * 2.0) * 1.5;
    p.xy = rot(stir) * p.xy;
    p.xz = rot(uT * 0.15 * (1.0 + e)) * p.xz;
    vec3 w = vec3(fbm3(p + uT * sp), fbm3(p + vec3(5.2, 1.3, 2.8) - uT * sp), fbm3(p + vec3(2.1, 7.7, 4.4) + uT * sp * 0.7));
    float f1 = fbm3(p * 1.2 + w * (0.9 + e * 0.6));
    vec3 p2 = n * 0.9; p2.xy = rot(-uT * 0.2) * p2.xy;
    float f2 = fbm3(p2 * 1.5 + w * 1.1 + uT * sp * 0.5);
    // silky ribbons of light where the noise crosses a few levels, over a deep dark body
    float r1 = exp(-pow((f1 - 0.5) * 30.0, 2.0));
    float r2 = exp(-pow((f2 - 0.52) * 26.0, 2.0));
    float r3 = exp(-pow((f1 - 0.6) * 40.0, 2.0));
    vec3 inside = mix(cA, cC, f2) * 0.1;
    inside += cB * r1 * 0.9 + cC * r2 * 0.75 + mix(cA, vec3(1.0), 0.4) * r3 * 0.6;
    inside += vec3(1.0) * r1 * r2 * 1.2;
    // glass: darker deep centre, fresnel rim, highlight
    float fres = pow(1.0 - z, 3.0);
    vec3 L = normalize(mix(vec3(-0.45, 0.6, 0.65), vec3(clamp(m, -1.0, 1.0), 0.8), uHover));
    float spec = pow(max(dot(reflect(-L, n), vec3(0, 0, 1)), 0.0), 40.0);
    c += inside * (0.5 + 0.9 * z) * (1.0 + uPulse);
    c += mix(cA, cB, 0.5 + 0.5 * q.y) * fres * (0.9 + e);
    c += vec3(1.0) * spec * 0.9;
    c *= smoothstep(R, R - 0.012, r) + 0.0;
  }
  // retraining progress ring
  if (uProgress > 0.0) {
    float d = arcDist(uv, 0.72 + 0.14, uProgress);
    c += cB * (smoothstep(0.006, 0.0, d) + 0.5 * exp(-d * 60.0)) * 1.5;
  }
  gl_FragColor = out4(c * 1.2);
}`,
};

/**
 * A swarm of 36,000 particles drawn by the vertex shader alone. Idle, they flow along a slowly turning
 * torus knot like a galaxy; while learning the stream swells, speeds up and bursts outward on each new movement.
 */
export const SWARM: GLProgram = {
  additive: true,
  points: {
    count: 36000,
    vertex: `
precision highp float;
attribute vec4 aSeed;
uniform float uT; uniform vec2 uRes; uniform float uEnergy; uniform float uPulse; uniform float uProgress;
uniform vec2 uMouse; uniform float uHover;
varying vec3 vCol; varying float vA;
const float PI = 3.14159265;
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
void main(){
  float e = uEnergy;
  // torus knot (p=2, q=3) with a tube of scattered particles flowing along it
  float s = aSeed.x * 2.0 * PI + uT * (0.08 + 0.12 * aSeed.w);
  float rr = 0.42 + 0.17 * cos(3.0 * s);
  vec3 knot = vec3(rr * cos(2.0 * s), rr * sin(2.0 * s), 0.17 * sin(3.0 * s));
  float tube = (0.03 + 0.09 * pow(aSeed.y, 2.0)) * (1.0 + 0.4 * e);
  float ang = aSeed.z * 2.0 * PI + uT * 0.6;
  knot += vec3(cos(ang), sin(ang), cos(ang * 1.3)) * tube;
  vec3 p = knot * (1.0 + uPulse * 0.4 * aSeed.w);
  // turn in 3D, leaning towards the cursor
  p.xz = rot(uT * 0.25 + uMouse.x * 0.5 * uHover) * p.xz;
  p.yz = rot(0.55 + 0.2 * sin(uT * 0.17) - uMouse.y * 0.5 * uHover) * p.yz;
  float persp = 2.4 / (2.4 - p.z);
  vec2 sp = p.xy * persp * 1.25;
  // particles scatter away from the cursor, like a hand through smoke
  vec2 dm = sp - uMouse;
  float push = uHover * 0.22 * exp(-dot(dm, dm) * 9.0) * (0.5 + aSeed.w);
  sp += normalize(dm + 1e-4) * push;
  vec2 asp = vec2(min(uRes.x, uRes.y) / uRes.x, min(uRes.x, uRes.y) / uRes.y);
  gl_Position = vec4(sp * asp, 0.0, 1.0);
  float depth = clamp((p.z + 0.7) / 1.4, 0.0, 1.0);
  gl_PointSize = (1.0 + 2.6 * depth) * (uRes.y / 420.0);
  vec3 a = mix(vec3(0.2, 0.55, 1.0), vec3(0.65, 0.3, 1.0), e);
  vec3 b = mix(vec3(0.1, 1.0, 0.85), vec3(1.0, 0.45, 0.7), e);
  vCol = mix(a, b, 0.5 + 0.5 * sin(s * 2.0 + aSeed.z));
  vA = (0.14 + 0.45 * depth) * (0.6 + 0.4 * aSeed.w);
  if (uProgress > 0.0 && aSeed.x > uProgress) vA *= 0.25;
}`,
  },
  fragment: `
precision highp float;
varying vec3 vCol; varying float vA;
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float f = exp(-dot(d, d) * 14.0);
  gl_FragColor = vec4(vCol * f * vA, 0.0);
}`,
};
