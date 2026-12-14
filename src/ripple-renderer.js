/**
 * 双侧 3D 椭圆声波同心环背景渲染器（WebGL2 主引擎 + Canvas 2D 回退）
 *
 * 严格基于原视频逐帧量化结果构建：
 * 1. 非对称左暗右亮氛围光场 + 顶部/底部柔和暗角；
 * 2. 精确椭圆纵横比 (ry / rx = 2.35)，左右焦点位于屏幕左右边缘中点；
 * 3. 多谐波非对称 3D 波峰/波谷高度场，经法线光照 + 光学折射采样实现立体厚重波纹；
 * 4. 内圈标志性细锐声波亮线（主/副双层微锯齿轮廓环，响应实时音频频谱）；
 * 5. 微妙动态电影胶片颗粒纹理，还原温暖复古质感。
 */

const VERT_SRC_GL2 = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAG_SRC_GL2 = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uWavePhase;
uniform float uCausticPhase;
uniform float uBass;
uniform float uPulse;
uniform float uSpark;
uniform float uRippleIntensity;
uniform float uCausticIntensity;
uniform float uGrainIntensity;
uniform vec3 uColorLeft;
uniform vec3 uColorMid;
uniform vec3 uColorRight;
uniform vec3 uColorCaustic;
uniform vec4 uBands0;
uniform vec4 uBands1;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

// 快速低开销电影胶片颗粒哈希
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// 从 8 个频段平滑插值出任意角度的克制声波微颤（保持整体优雅椭圆，仅局部呈现细腻声波棱纹）
float sampleAudioAngle(float theta, float phase) {
  float a = abs(theta);
  float w0 = sin(a * 6.0 + phase * 1.1) * (0.20 + uBands0.x * 0.65);
  float w1 = sin(a * 13.0 - phase * 1.8) * (0.14 + uBands0.y * 0.55 + uBands0.z * 0.45);
  float w2 = cos(a * 23.0 + phase * 2.6) * (0.09 + uBands0.w * 0.45 + uBands1.x * 0.45);
  float w3 = sin(a * 37.0 - phase * 3.5) * (0.05 + uBands1.y * 0.35 + uBands1.z * 0.35);
  // 中心弧段丝滑微颤，靠近上下两端略带精致锯齿收尖（复刻视频内圈细节）
  float tipAccent = 0.42 + 0.58 * smoothstep(0.45, 1.35, a);
  return (w0 + w1 + w2 + w3) * tipAccent;
}

// 安全幂函数：杜绝 GLSL ES 3.00 / ANGLE 下 pow(0.0, y) 产生 NaN 的陷阱
float safePow(float x, float y) {
  return x <= 0.0 ? 0.0 : pow(x, y);
}

// 采样原视频实测的非对称左暗右亮氛围底色场
vec3 sampleAmbientField(vec2 uv) {
  float x = clamp(uv.x, 0.0, 1.0);
  // 匹配实测水平色带：#422310 (左) -> #693a19 (25%) -> #915223 (中) -> #ba682d (75%) -> #e07c37 (右)
  vec3 base;
  if (x < 0.5) {
    float t = x * 2.0;
    vec3 leftAnchor = mix(uColorLeft * 0.96, uColorLeft * 1.32, smoothstep(0.0, 0.24, x));
    base = mix(leftAnchor, uColorMid, safePow(t, 0.96));
  } else {
    float t = (x - 0.5) * 2.0;
    base = mix(uColorMid, uColorRight, safePow(t, 0.92));
    float rightEdgeGlow = smoothstep(0.82, 1.0, x) * (0.05 + uBass * 0.04 + uPulse * 0.035);
    base += uColorRight * rightEdgeGlow;
  }

  // 顶部与底部柔和暗角（实测上下边缘暗约 11%）
  float vy = abs(uv.y * 2.0 - 1.0);
  float vVig = 1.0 - 0.115 * safePow(vy, 1.85);
  return base * vVig;
}

// 计算单侧 3D 椭圆同心波纹的高度值、一阶径向导数与细锐内圈高光
struct SideWave {
  float height;
  float ridge;
  float trough;
  float slopeR;
  float cavity;
  float caustic;
  float reachMask;
};

SideWave evalSideWave(float dx, float dy, float maxReach, float phaseOffset, float sideSign) {
  SideWave sw;
  // 16:9 满屏精确椭圆纵横比（匹配原视频左右外环上下角弧度）
  float ey = dy / 1.92;
  float r = length(vec2(dx, ey));
  float rn = r / max(0.001, maxReach);

  // 外缘丝滑衰减：靠近边缘呈现饱满温润的 3.5~4 道立体圆环，向中景柔滑消融
  float invR = clamp(1.0 - rn, 0.0, 1.0);
  float outerFade = smoothstep(1.0, 0.14, rn) * (0.42 + 0.58 * safePow(invR, 0.92));
  float innerStart = smoothstep(0.01, 0.06, rn);
  sw.reachMask = outerFade;

  // 非线性径向坐标：约 3.65 道宽厚圆润同心波环，内紧外舒
  float radialCoord = safePow(max(0.0001, rn), 0.84) * 3.65;
  float phi = radialCoord * TAU - (uWavePhase + phaseOffset) * TAU;

  // 温润饱满的 3D 声波剖面（圆润宽波峰 + 丝绒暗槽）
  float w1 = sin(phi);
  float w2 = 0.28 * sin(2.0 * phi - 0.55);
  float w3 = 0.09 * sin(3.0 * phi - 1.1);
  float rawWave = (w1 + w2 + w3) / 1.28;

  float crest = smoothstep(-0.22, 0.92, rawWave);
  float groove = smoothstep(0.22, -0.92, rawWave);

  float dPhiDr = (TAU * 3.65 * 0.84 * safePow(max(0.005, rn), -0.16)) / max(0.001, maxReach);
  float dWaveDPhi = (cos(phi) + 0.56 * cos(2.0 * phi - 0.55) + 0.27 * cos(3.0 * phi - 1.1)) / 1.28;

  float amp = (0.90 + uBass * 0.32 + uPulse * 0.30) * uRippleIntensity;
  sw.height = rawWave * outerFade * innerStart * amp;
  sw.ridge = crest * outerFade * innerStart * amp;
  sw.trough = groove * outerFade * innerStart * amp;
  sw.slopeR = dWaveDPhi * dPhiDr * outerFade * innerStart * amp;

  // 极内圈声腔微暗陷（保持通透暖焦糖，不过度压黑）
  float cavityWave = 0.5 + 0.5 * sin(phi + 0.85);
  sw.cavity = smoothstep(0.24, 0.0, rn) * (0.22 + 0.18 * cavityWave) * uRippleIntensity;

  // 标志性内圈超细锐声波轮廓丝线（紧贴最内 1~1.5 环，克制精致）
  float theta = atan(ey, max(0.0001, dx));
  float audioJitter = sampleAudioAngle(theta, uCausticPhase * 1.45 + sideSign * 1.7);
  float causticZone = smoothstep(0.025, 0.08, rn) * smoothstep(0.32, 0.12, rn);
  float jitterAmp = (0.010 + uSpark * 0.022 + uPulse * 0.020);

  float cPhase1 = fract(radialCoord - (uWavePhase + phaseOffset) + 0.22 + audioJitter * jitterAmp);
  float dist1 = min(cPhase1, 1.0 - cPhase1);
  float d1 = dist1 / 0.0085;
  float line1 = exp(-(d1 * d1));

  float cPhase2 = fract(radialCoord - (uWavePhase + phaseOffset) + 0.145 + audioJitter * jitterAmp * 1.25);
  float dist2 = min(cPhase2, 1.0 - cPhase2);
  float d2 = dist2 / 0.007;
  float line2 = exp(-(d2 * d2)) * 0.42;

  float outerRimZone = smoothstep(0.16, 0.40, rn) * smoothstep(0.92, 0.30, rn);
  float dRim = dist1 / 0.068;
  float softRim = exp(-(dRim * dRim)) * 0.15 * outerRimZone;

  float causticBoost = (0.62 + uBass * 0.25 + uPulse * 0.36 + uSpark * 0.20) * uCausticIntensity;
  sw.caustic = ((line1 + line2) * causticZone + softRim) * causticBoost;

  return sw;
}

void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / max(1.0, uResolution.y);

  float dy = uv.y - 0.5;
  float dxL = uv.x * aspect;
  float dxR = (1.0 - uv.x) * aspect;

  // 水平最大伸展范围：宽屏约 35% 屏宽，丝滑包围居中歌词区
  float maxReach = min(aspect * 0.355, 0.69);

  SideWave leftW = evalSideWave(dxL, dy, maxReach, 0.0, -1.0);
  SideWave rightW = evalSideWave(dxR, dy, maxReach, 0.14, 1.0);

  float rL = max(0.001, length(vec2(dxL, dy / 1.92)));
  float rR = max(0.001, length(vec2(dxR, dy / 1.92)));

  vec2 gradL = vec2(dxL / rL, (dy / (1.92 * 1.92)) / rL) * leftW.slopeR;
  vec2 gradR = vec2(-dxR / rR, (dy / (1.92 * 1.92)) / rR) * rightW.slopeR;
  vec2 totalGrad = gradL + gradR;

  vec2 refractUv = uv + clamp(totalGrad * 0.0044, vec2(-0.05), vec2(0.05));
  vec3 color = sampleAmbientField(refractUv);

  // 3D 定向法线光照（右侧温润主光，消除硬边，还原原视频丝绒电影感）
  vec3 N = normalize(vec3(-totalGrad.x * 0.092, -totalGrad.y * 0.092, 1.0));
  vec3 keyLightDir = normalize(vec3(0.84, -0.10, 0.53));
  vec3 fillLightDir = normalize(vec3(-0.52, 0.08, 0.85));

  float keyDiff = dot(N, keyLightDir) - dot(vec3(0.0, 0.0, 1.0), keyLightDir);
  float fillDiff = dot(N, fillLightDir) - dot(vec3(0.0, 0.0, 1.0), fillLightDir);

  float leftZone = leftW.reachMask;
  float rightZone = rightW.reachMask;

  // 温润丝绒立体浮雕：左侧深焦糖质感，右侧柔和暖光扩散（不过曝、不生硬）
  float leftShade =
    1.0 +
    leftW.ridge * 0.24 -
    leftW.trough * 0.27 +
    keyDiff * 0.28 * leftZone;

  float rightShade =
    1.0 +
    rightW.ridge * 0.15 -
    rightW.trough * 0.14 +
    (keyDiff * 0.18 + fillDiff * 0.10) * rightZone;

  color *= mix(1.0, clamp(leftShade, 0.64, 1.32), smoothstep(0.0, 0.08, leftZone));
  color *= mix(1.0, clamp(rightShade, 0.80, 1.22), smoothstep(0.0, 0.08, rightZone));

  color += uColorMid * leftW.ridge * 0.11;
  color += uColorRight * rightW.ridge * 0.10;
  color = mix(color, uColorLeft * 0.78, clamp(leftW.trough * 0.20, 0.0, 0.26));

  color *= (1.0 - leftW.cavity * 0.22);
  color = mix(color, color * 0.94 + uColorRight * 0.07, rightW.cavity * 0.30);

  // 克制柔和的内圈超细声波亮线（暖桃金光晕，不发白刺眼）
  vec3 leftCausticCol = mix(uColorMid * 1.35, uColorCaustic, 0.45);
  vec3 rightCausticCol = mix(uColorRight * 1.18, uColorCaustic, 0.58);
  color += leftCausticCol * leftW.caustic * 0.34;
  color += rightCausticCol * rightW.caustic * 0.38;

  // 鼓点瞬态右侧光场柔和呼吸
  float beatGlow = uPulse * 0.045 * smoothstep(0.22, 1.0, uv.x);
  color += uColorRight * beatGlow;

  // 微妙复古胶片颗粒
  float grainSeed = floor(uTime * 24.0);
  float grain = (hash12(gl_FragCoord.xy + vec2(grainSeed * 17.3, grainSeed * 31.7)) - 0.5);
  color += vec3(grain * 0.022 * uGrainIntensity);

  // 柔和四角电影暗角
  vec2 vigP = uv * 2.0 - 1.0;
  float cornerVig = 1.0 - 0.075 * dot(vigP * vec2(0.5, 0.82), vigP * vec2(0.5, 0.82));
  color *= cornerVig;

  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    console.warn("[echo-sonic-ripple] shader compile error:", log);
    return null;
  }
  return shader;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    console.warn("[echo-sonic-ripple] program link error:", log);
    return null;
  }
  return prog;
}

/**
 * 创建背景渲染器实例（自动优先 WebGL2，若设备不支持则无缝回退 Canvas 2D）。
 */
export function createRippleRenderer(canvas) {
  let backend = "none";
  let gl = null;
  let program = null;
  let vao = null;
  let uniforms = null;
  let ctx2d = null;
  let width = 1;
  let height = 1;
  let dpr = 1;
  let disposed = false;

  const initWebGL2 = () => {
    try {
      const context = canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "high-performance",
        preserveDrawingBuffer: true,
      });
      if (!context) return false;
      const prog = createProgram(context, VERT_SRC_GL2, FRAG_SRC_GL2);
      if (!prog) return false;
      const vertexArray = context.createVertexArray();
      gl = context;
      program = prog;
      vao = vertexArray;
      uniforms = {
        uResolution: gl.getUniformLocation(program, "uResolution"),
        uTime: gl.getUniformLocation(program, "uTime"),
        uWavePhase: gl.getUniformLocation(program, "uWavePhase"),
        uCausticPhase: gl.getUniformLocation(program, "uCausticPhase"),
        uBass: gl.getUniformLocation(program, "uBass"),
        uPulse: gl.getUniformLocation(program, "uPulse"),
        uSpark: gl.getUniformLocation(program, "uSpark"),
        uRippleIntensity: gl.getUniformLocation(program, "uRippleIntensity"),
        uCausticIntensity: gl.getUniformLocation(program, "uCausticIntensity"),
        uGrainIntensity: gl.getUniformLocation(program, "uGrainIntensity"),
        uColorLeft: gl.getUniformLocation(program, "uColorLeft"),
        uColorMid: gl.getUniformLocation(program, "uColorMid"),
        uColorRight: gl.getUniformLocation(program, "uColorRight"),
        uColorCaustic: gl.getUniformLocation(program, "uColorCaustic"),
        uBands0: gl.getUniformLocation(program, "uBands0"),
        uBands1: gl.getUniformLocation(program, "uBands1"),
      };
      backend = "webgl2";
      return true;
    } catch {
      return false;
    }
  };

  const initCanvas2D = () => {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return false;
    ctx2d = context;
    backend = "canvas2d";
    return true;
  };

  if (!initWebGL2()) {
    initCanvas2D();
  }

  function resize(cssWidth, cssHeight, pixelRatio = window.devicePixelRatio || 1) {
    if (disposed) return;
    // 适度限制内部 DPR <= 1.5（高刷 4K 屏依然极清且显著节省 GPU 带宽）
    dpr = Math.min(1.5, Math.max(1, Number(pixelRatio) || 1));
    width = Math.max(1, Math.round(cssWidth * dpr));
    height = Math.max(1, Math.round(cssHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    if (backend === "webgl2" && gl) {
      gl.viewport(0, 0, width, height);
    }
  }

  function rgbCss(vec3, mul = 1, alpha = 1) {
    const r = Math.min(255, Math.max(0, Math.round(vec3[0] * 255 * mul)));
    const g = Math.min(255, Math.max(0, Math.round(vec3[1] * 255 * mul)));
    const b = Math.min(255, Math.max(0, Math.round(vec3[2] * 255 * mul)));
    return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
  }

  function renderCanvas2D(state) {
    if (!ctx2d) return;
    const {
      wavePhase,
      bass,
      pulse,
      rippleIntensity,
      causticIntensity,
      colorLeft,
      colorMid,
      colorRight,
      colorCaustic,
    } = state;

    const grad = ctx2d.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, rgbCss(colorLeft, 0.9, 1));
    grad.addColorStop(0.5, rgbCss(colorMid, 1, 1));
    grad.addColorStop(1, rgbCss(colorRight, 1 + pulse * 0.05, 1));
    ctx2d.fillStyle = grad;
    ctx2d.fillRect(0, 0, width, height);

    const cy = height * 0.5;
    const maxRx = Math.min(width * 0.34, height * 0.68);
    const drawSide = (cx, col, isRight, phaseOff) => {
      const rings = 5;
      for (let i = 0; i < rings; i++) {
        const frac = (i + ((wavePhase + phaseOff) % 1 + 1) % 1) / rings;
        const rx = Math.pow(frac, 1.15) * maxRx;
        const ry = rx * 2.35;
        const fade = Math.pow(1 - frac, 1.4) * rippleIntensity;
        if (fade <= 0.01) continue;

        ctx2d.save();
        ctx2d.beginPath();
        ctx2d.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
        ctx2d.lineWidth = Math.max(2, (14 + bass * 8) * dpr * (0.4 + frac * 0.8));
        ctx2d.strokeStyle = rgbCss(col, isRight ? 1.2 : 0.55, fade * 0.35);
        ctx2d.stroke();

        if (frac < 0.55 && causticIntensity > 0.05) {
          ctx2d.lineWidth = Math.max(1, 1.6 * dpr);
          ctx2d.strokeStyle = rgbCss(
            colorCaustic,
            1,
            fade * 0.45 * causticIntensity * (1 - frac / 0.55),
          );
          ctx2d.stroke();
        }
        ctx2d.restore();
      }
    };

    drawSide(0, colorLeft, false, 0);
    drawSide(width, colorRight, true, 0.08);
  }

  function render(state) {
    if (disposed) return;
    if (backend === "webgl2" && gl && program && uniforms) {
      if (gl.isContextLost()) return;
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform2f(uniforms.uResolution, width, height);
      gl.uniform1f(uniforms.uTime, state.time || 0);
      gl.uniform1f(uniforms.uWavePhase, state.wavePhase || 0);
      gl.uniform1f(uniforms.uCausticPhase, state.causticPhase || 0);
      gl.uniform1f(uniforms.uBass, state.bass || 0);
      gl.uniform1f(uniforms.uPulse, state.pulse || 0);
      gl.uniform1f(uniforms.uSpark, state.spark || 0);
      gl.uniform1f(uniforms.uRippleIntensity, state.rippleIntensity ?? 1.0);
      gl.uniform1f(uniforms.uCausticIntensity, state.causticIntensity ?? 1.0);
      gl.uniform1f(uniforms.uGrainIntensity, state.grainIntensity ?? 0.65);
      gl.uniform3fv(uniforms.uColorLeft, state.colorLeft);
      gl.uniform3fv(uniforms.uColorMid, state.colorMid);
      gl.uniform3fv(uniforms.uColorRight, state.colorRight);
      gl.uniform3fv(uniforms.uColorCaustic, state.colorCaustic);
      const b = state.bands;
      gl.uniform4f(uniforms.uBands0, b[0] || 0, b[1] || 0, b[2] || 0, b[3] || 0);
      gl.uniform4f(uniforms.uBands1, b[4] || 0, b[5] || 0, b[6] || 0, b[7] || 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      return;
    }
    if (backend === "canvas2d") {
      renderCanvas2D(state);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (gl) {
      if (vao) gl.deleteVertexArray(vao);
      if (program) gl.deleteProgram(program);
      vao = null;
      program = null;
      uniforms = null;
      gl = null;
    }
    ctx2d = null;
    backend = "none";
  }

  return {
    get backend() {
      return backend;
    },
    resize,
    render,
    dispose,
  };
}
