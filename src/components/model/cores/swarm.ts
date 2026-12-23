import type { GLProgram } from "./GLStage";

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
