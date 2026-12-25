import { HalfFloatType, Matrix4, NearestFilter, ShaderMaterial, Vector2, WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer } from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";

// Soft dark where surfaces meet: under shelves, between boxes, behind bins. Worked out from the depth picture alone
// (three.js no longer ships such a pass for WebGL). Half size, then smoothed without bleeding over edges.

const VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const VIEW = `
uniform sampler2D depth; uniform mat4 unproject;
vec3 viewAt(vec2 uv) { vec4 p = unproject * vec4(vec3(uv, texture2D(depth, uv).x) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }`;

export class CornerShade extends Pass {
  private a = new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  private b = this.a.clone();
  private quad = new FullScreenQuad();
  private px = new Vector2();
  private shade = new ShaderMaterial({
    uniforms: { depth: { value: null }, unproject: { value: new Matrix4() }, px: { value: this.px }, reach: { value: 0.3 }, scale: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: `varying vec2 vUv; uniform vec2 px; uniform float reach; uniform float scale;${VIEW}
      void main() {
        vec3 p = viewAt(vUv);
        if (-p.z > 25.0) { gl_FragColor = vec4(1.0, -p.z, 0.0, 1.0); return; }
        vec3 l = p - viewAt(vUv - vec2(px.x, 0.0)), r = viewAt(vUv + vec2(px.x, 0.0)) - p;
        vec3 d = p - viewAt(vUv - vec2(0.0, px.y)), u = viewAt(vUv + vec2(0.0, px.y)) - p;
        vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
        float spin = 6.2831 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float wide = min(0.16, reach * scale / -p.z);
        float R = wide * -p.z / scale;
        float sum = 0.0;
        for (int i = 0; i < 18; i++) {
          float k = (float(i) + 0.5) / 18.0;
          float a = spin + float(i) * 2.39996;
          vec3 v = viewAt(vUv + vec2(cos(a) * px.x / px.y, sin(a)) * k * wide) - p;
          float dd = dot(v, v);
          sum += max(0.0, dot(v, n) - R * 0.012 + p.z * 0.0012) * R / (dd + R * R * 0.012) * smoothstep(R * R, 0.0, dd) * k;
        }
        gl_FragColor = vec4(clamp(1.0 - sum * 0.27, 0.0, 1.0), -p.z, 0.0, 1.0);
      }`,
  });
  private blur = new ShaderMaterial({
    uniforms: { map: { value: null }, along: { value: new Vector2() } },
    vertexShader: VERT,
    fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform vec2 along;
      void main() {
        vec2 c = texture2D(map, vUv).xy; float sum = c.x, w = 1.0;
        for (int i = -4; i <= 4; i++) { if (i == 0) continue;
          vec2 s = texture2D(map, vUv + along * float(i)).xy;
          float k = exp(-float(i * i) * 0.09) * smoothstep(0.03 * c.y, 0.0, abs(s.y - c.y));
          sum += s.x * k; w += k; }
        gl_FragColor = vec4(sum / w, c.y, 0.0, 1.0);
      }`,
  });
  private mix = new ShaderMaterial({
    uniforms: { map: { value: null }, shade: { value: null } },
    vertexShader: VERT,
    // light bounced in a corner keeps some of the colour, so bright surfaces darken less
    fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform sampler2D shade;
      void main() { vec4 c = texture2D(map, vUv); float a = texture2D(shade, vUv).x; float l = clamp(dot(c.rgb, vec3(0.3, 0.6, 0.1)), 0.0, 1.0);
        gl_FragColor = vec4(c.rgb * mix(a, 1.0, smoothstep(0.9, 3.0, l + 0.0)), c.a); }`,
  });

  /** `taps`: how many places around each point are looked at */
  constructor(private camera: PerspectiveCamera, taps = 18) {
    super();
    this.shade.fragmentShader = this.shade.fragmentShader.replaceAll("18", String(taps)).replace("0.27", (0.27 * 18 / taps).toFixed(3));
  }
  setSize(w: number, h: number) {
    const [x, y] = [Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2))];
    this.a.setSize(x, y);
    this.b.setSize(x, y);
    this.px.set(1 / x, 1 / y);
  }
  render(gl: WebGLRenderer, write: WebGLRenderTarget, read: WebGLRenderTarget) {
    const go = (m: ShaderMaterial, to: WebGLRenderTarget | null) => {
      this.quad.material = m;
      gl.setRenderTarget(to);
      this.quad.render(gl);
    };
    this.shade.uniforms.depth.value = read.depthTexture;
    this.shade.uniforms.unproject.value.copy(this.camera.projectionMatrixInverse);
    this.shade.uniforms.scale.value = this.camera.projectionMatrix.elements[5] / 2;
    go(this.shade, this.a);
    this.blur.uniforms.map.value = this.a.texture;
    this.blur.uniforms.along.value.set(this.px.x, 0);
    go(this.blur, this.b);
    this.blur.uniforms.map.value = this.b.texture;
    this.blur.uniforms.along.value.set(0, this.px.y);
    go(this.blur, this.a);
    this.mix.uniforms.map.value = read.texture;
    this.mix.uniforms.shade.value = this.a.texture;
    go(this.mix, this.renderToScreen ? null : write);
  }
  dispose() {
    [this.a, this.b, this.shade, this.blur, this.mix, this.quad].forEach((x) => x.dispose());
  }
}
