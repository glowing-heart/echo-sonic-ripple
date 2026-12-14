/**
 * EchoMusic 声波回响歌词页插件 (echo-sonic-ripple)
 * 由 scripts/build-plugin.mjs 自动打包生成的自包含单文件 ESM。
 */

// ==================== palette.js ====================
/**
 * 色彩光场映射与专辑封面取色引擎
 *
 * 严格遵循原视频实测的「左暗右亮」三段式光场明暗曲线：
 * - 左侧深影：L ≈ 0.145 (#422310)
 * - 中央暖栗：L ≈ 0.355 (#915223)
 * - 右侧亮光：L ≈ 0.545 (#e07c37)
 * - 前景主歌词：柔和暖浅高光 (#fbb78d)
 * - 背后大字重影：同色系深暗叠影 (#5c2c05)
 */
const ORIGINAL_AMBER_PALETTE = Object.freeze({
  left: [66 / 255, 35 / 255, 16 / 255],
  mid: [145 / 255, 82 / 255, 35 / 255],
  right: [224 / 255, 124 / 255, 55 / 255],
  caustic: [255 / 255, 206 / 255, 158 / 255],
  lyricHex: "#fbb78d",
  lyricGlow: "rgba(255, 192, 142, 0.34)",
  lyricStrokeShadow: "rgba(38, 14, 2, 0.42)",
  echoHex: "#492004",
  echoRgba: "rgba(58, 24, 3, 0.62)",
  subLyricRgba: "rgba(251, 195, 158, 0.72)",
  metaRgba: "rgba(246, 190, 150, 0.56)",
});
const PRESET_PALETTES = Object.freeze({
  amber: {
    label: "视频原版暖琥珀",
    hue: 25,
    sat: 0.68,
    exact: ORIGINAL_AMBER_PALETTE,
  },
  crimson: {
    label: "绯红落日",
    hue: 352,
    sat: 0.64,
  },
  indigo: {
    label: "深海靛蓝",
    hue: 214,
    sat: 0.62,
  },
  emerald: {
    label: "翡翠林雾",
    hue: 158,
    sat: 0.56,
  },
  violet: {
    label: "暮光紫韵",
    hue: 268,
    sat: 0.56,
  },
  gold: {
    label: "鎏金黑胶",
    hue: 38,
    sat: 0.66,
  },
});
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
function rgbToHsl(r, g, b) {
  const nr = r / 255;
  const ng = g / 255;
  const nb = b / 255;
  const max = Math.max(nr, ng, nb);
  const min = Math.min(nr, ng, nb);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    if (max === nr) h = ((ng - nb) / d) % 6;
    else if (max === ng) h = (nb - nr) / d + 2;
    else h = (nr - ng) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l };
}
function hslToRgb01(h, s, l) {
  const sat = clamp(s, 0, 1);
  const lit = clamp(l, 0, 1);
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * lit - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lit - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [clamp(r + m, 0, 1), clamp(g + m, 0, 1), clamp(b + m, 0, 1)];
}
function rgb01ToHex([r, g, b]) {
  const ch = (v) =>
    clamp(Math.round(v * 255), 0, 255)
      .toString(16)
      .padStart(2, "0");
  return `#${ch(r)}${ch(g)}${ch(b)}`;
}
function rgb01ToRgba([r, g, b], alpha) {
  return `rgba(${Math.round(clamp(r, 0, 1) * 255)}, ${Math.round(clamp(g, 0, 1) * 255)}, ${Math.round(clamp(b, 0, 1) * 255)}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}
function hexToRgb255(hex) {
  const raw = String(hex || "").trim().replace(/^#/, "");
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

/**
 * 从色相 H (0..360) 与基准饱和度 S (0..1) 生成与原视频 1:1 明暗比例一致的完整光场调色板。
 */
function buildPaletteFromHsl(hue, rawSat = 0.65) {
  const h = ((Number(hue) || 25) % 360 + 360) % 360;
  // 适度钳制饱和度：既避免灰白寡淡，又防止过饱和霓虹刺眼，保持电影感暖调质感
  const baseSat = clamp(rawSat, 0.36, 0.76);

  // 左侧暗部略偏向暖/冷深影（-2° 微偏移），右侧高光略提亮微偏光色（+2°）
  const left = hslToRgb01(h - 2, clamp(baseSat * 0.92, 0.3, 0.72), 0.155);
  const mid = hslToRgb01(h, clamp(baseSat * 0.94, 0.32, 0.72), 0.352);
  const right = hslToRgb01(h + 2, clamp(baseSat * 1.04, 0.38, 0.78), 0.545);
  const caustic = hslToRgb01(h + 6, clamp(baseSat * 0.95, 0.35, 0.92), 0.81);
  const lyricRgb = hslToRgb01(h + 4, clamp(baseSat * 1.15, 0.42, 0.92), 0.78);
  const echoRgb = hslToRgb01(h - 3, clamp(baseSat * 1.18, 0.42, 0.9), 0.145);
  const strokeShadowRgb = hslToRgb01(h - 4, clamp(baseSat, 0.3, 0.85), 0.08);

  return {
    left,
    mid,
    right,
    caustic,
    lyricHex: rgb01ToHex(lyricRgb),
    lyricGlow: rgb01ToRgba(caustic, 0.34),
    lyricStrokeShadow: rgb01ToRgba(strokeShadowRgb, 0.44),
    echoHex: rgb01ToHex(echoRgb),
    echoRgba: rgb01ToRgba(echoRgb, 0.62),
    subLyricRgba: rgb01ToRgba(lyricRgb, 0.72),
    metaRgba: rgb01ToRgba(lyricRgb, 0.56),
  };
}
function resolveConfiguredPalette(settings, extractedPalette) {
  const mode = settings?.colorMode || "cover";
  if (mode === "amber") return ORIGINAL_AMBER_PALETTE;
  if (mode === "custom") {
    return buildPaletteFromHsl(Number(settings?.customHue ?? 25), 0.68);
  }
  if (mode in PRESET_PALETTES) {
    const preset = PRESET_PALETTES[mode];
    return preset.exact || buildPaletteFromHsl(preset.hue, preset.sat);
  }
  // mode === 'cover'
  return extractedPalette || ORIGINAL_AMBER_PALETTE;
}
function lerpVec3(out, from, to, t) {
  const k = clamp(t, 0, 1);
  out[0] = from[0] + (to[0] - from[0]) * k;
  out[1] = from[1] + (to[1] - from[1]) * k;
  out[2] = from[2] + (to[2] - from[2]) * k;
  return out;
}

/**
 * 修正酷狗/宿主封面 URL 的 `{size}` 模板。
 */
function normalizeCoverUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  return raw.replace(/\{size\}/g, "240");
}

/**
 * 从图片像素（RGBA Uint8ClampedArray）按色彩权重桶提取最具氛围感的主色（跳过纯黑/纯白/极低饱和噪点）。
 */
function extractDominantHslFromPixels(pixels) {
  if (!pixels || pixels.length < 4) return null;
  const hueBins = new Float64Array(36);
  const satSums = new Float64Array(36);
  const weightSums = new Float64Array(36);
  let totalWeight = 0;

  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3];
    if (a < 128) continue;
    const { h, s, l } = rgbToHsl(pixels[i], pixels[i + 1], pixels[i + 2]);
    // 跳过极暗或极亮像素
    if (l < 0.08 || l > 0.92) continue;
    const lumWeight = 1.0 - Math.abs(l - 0.5) * 1.4;
    const satWeight = s < 0.12 ? 0.08 : 0.25 + s * s * 1.8;
    const w = Math.max(0.01, lumWeight * satWeight);
    const bin = Math.floor(h / 10) % 36;
    hueBins[bin] += h * w;
    satSums[bin] += s * w;
    weightSums[bin] += w;
    totalWeight += w;
  }

  if (totalWeight <= 0) return null;

  // 找平滑 3-bin 窗口内权重最大的主色相桶
  let bestBin = 0;
  let bestScore = -1;
  for (let b = 0; b < 36; b++) {
    const prev = (b + 35) % 36;
    const next = (b + 1) % 36;
    const score =
      weightSums[b] + 0.45 * (weightSums[prev] + weightSums[next]);
    if (score > bestScore) {
      bestScore = score;
      bestBin = b;
    }
  }

  const wBest = weightSums[bestBin];
  if (wBest <= 0) return null;
  const dominantHue = hueBins[bestBin] / wBest;
  const dominantSat = satSums[bestBin] / wBest;
  // 若整张封面几乎是纯黑白灰，则回退到原视频标志性暖琥珀微彩，保持质感
  if (dominantSat < 0.1) {
    return { h: 25, s: 0.42, isNeutral: true };
  }
  return { h: dominantHue, s: dominantSat, isNeutral: false };
}

/**
 * 异步从封面 URL 提取并生成完整光场调色板。
 */
function extractPaletteFromCoverUrl(url, signal) {
  const resolved = normalizeCoverUrl(url);
  if (!resolved || typeof Image === "undefined" || typeof document === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    let settled = false;
    let timer = null;

    const finish = (palette) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      img.onload = null;
      img.onerror = null;
      resolve(palette);
    };

    const onAbort = () => finish(null);
    signal?.addEventListener("abort", onAbort, { once: true });
    timer = setTimeout(() => finish(null), 4500);

    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const c2d = canvas.getContext("2d", { willReadFrequently: true });
        if (!c2d) {
          finish(null);
          return;
        }
        c2d.drawImage(img, 0, 0, size, size);
        const pixels = c2d.getImageData(0, 0, size, size).data;
        const dominant = extractDominantHslFromPixels(pixels);
        canvas.width = 0;
        canvas.height = 0;
        if (!dominant) {
          finish(null);
          return;
        }
        finish(buildPaletteFromHsl(dominant.h, dominant.s));
      } catch {
        // 跨域未带 CORS 头时回退 null（调用方可使用宿主 accentColor 或原版暖琥珀）
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = resolved;
  });
}
function buildPaletteFromHexAccent(hex) {
  const rgb = hexToRgb255(hex);
  if (!rgb) return ORIGINAL_AMBER_PALETTE;
  const { h, s } = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  if (s < 0.08) return ORIGINAL_AMBER_PALETTE;
  return buildPaletteFromHsl(h, s);
}

// ==================== audio-engine.js ====================
/**
 * 实时音频频谱分析与波纹相位引擎
 *
 * 兼容 EchoMusic 原生 `ctx.audio.spectrum` (AudioSpectrumFrame) 与预览页 Web Audio API。
 * 核心职责：
 * 1. 从 log 频谱提取子低频(Sub-Bass)/低频(Bass)/中频(Mid)/高频(High) 能量包络；
 * 2. 自适应基线鼓点瞬态检测 (Onset Pulse)，让每一次底鼓推动双侧声波加速并涌出脉冲；
 * 3. 单调递增的波纹相位积分器 (`wavePhase`)，杜绝相位回跳与抖动；
 * 4. 暂停、静音或无频谱时无缝降级为原视频实测速率 (~0.92 环/秒) 的优雅呼吸波纹。
 */
function createAudioMotionEngine() {
  let rawBass = 0;
  let rawMid = 0;
  let rawHigh = 0;
  let rawRms = 0;
  let rawPeak = 0;
  let hasLiveAudio = false;

  // 平滑状态
  let bassSmooth = 0;
  let midSmooth = 0;
  let highSmooth = 0;
  let bassAvg = 0.14;
  let beatPulse = 0;
  let lastBeatTimeSec = -1;

  // 8 个用于调制内圈声波锯齿细节的平滑频段
  const bands = new Float32Array(8);
  const targetBands = new Float32Array(8);

  // 单调递增波纹相位与呼吸时钟
  let wavePhase = 0;
  let causticPhase = 0;
  let ambientTime = 0;
  let staleElapsedSec = 99;

  /**
   * 喂入一帧 EchoMusic `AudioSpectrumFrame`（或同形对象）。
   */
  function pushSpectrumFrame(frame) {
    if (!frame || frame.source === "unavailable" || frame.state !== "playing") {
      hasLiveAudio = false;
      rawBass = 0;
      rawMid = 0;
      rawHigh = 0;
      rawRms = 0;
      rawPeak = 0;
      targetBands.fill(0);
      return;
    }

    const bins = Array.isArray(frame.bins) ? frame.bins : [];
    const n = bins.length;
    if (n === 0) {
      rawRms = clamp(Number(frame.rms) || 0, 0, 1);
      rawPeak = clamp(Number(frame.peak) || 0, 0, 1);
      rawBass = rawRms;
      rawMid = rawRms * 0.8;
      rawHigh = rawPeak * 0.6;
      hasLiveAudio = rawRms > 0.004 || rawPeak > 0.008;
      staleElapsedSec = 0;
      return;
    }

    // log 刻度下低频约占前 18%，中频 18%..58%，高频 58%..100%
    const bassEnd = Math.max(2, Math.floor(n * 0.18));
    const midEnd = Math.max(bassEnd + 2, Math.floor(n * 0.58));

    let bassSum = 0;
    let bassMax = 0;
    for (let i = 0; i < bassEnd; i++) {
      const v = clamp(Number(bins[i]) || 0, 0, 1);
      bassSum += v;
      if (v > bassMax) bassMax = v;
    }
    let midSum = 0;
    for (let i = bassEnd; i < midEnd; i++) {
      midSum += clamp(Number(bins[i]) || 0, 0, 1);
    }
    let highSum = 0;
    for (let i = midEnd; i < n; i++) {
      highSum += clamp(Number(bins[i]) || 0, 0, 1);
    }

    rawBass = clamp((bassSum / bassEnd) * 0.65 + bassMax * 0.35, 0, 1);
    rawMid = clamp(midSum / Math.max(1, midEnd - bassEnd), 0, 1);
    rawHigh = clamp(highSum / Math.max(1, n - midEnd), 0, 1);
    rawRms = clamp(Number(frame.rms) || (rawBass * 0.5 + rawMid * 0.35 + rawHigh * 0.15), 0, 1);
    rawPeak = clamp(Number(frame.peak) || bassMax, 0, 1);

    // 聚合成 8 个特征频段，驱动内圈声波轮廓微抖动
    for (let b = 0; b < 8; b++) {
      const s0 = Math.floor((b / 8) * n);
      const s1 = Math.max(s0 + 1, Math.floor(((b + 1) / 8) * n));
      let acc = 0;
      for (let j = s0; j < s1; j++) {
        acc += clamp(Number(bins[j]) || 0, 0, 1);
      }
      targetBands[b] = clamp(acc / (s1 - s0), 0, 1);
    }

    hasLiveAudio =
      frame.source !== "silence" &&
      (rawBass > 0.01 || rawMid > 0.01 || rawRms > 0.008);
    staleElapsedSec = 0;
  }

  /**
   * 推进一帧动画状态。
   * @param {number} dtSec 距上一帧的秒数（内部自动限幅 <= 0.1s）
   * @param {{ isPlaying: boolean, waveSpeed: number, audioSensitivity: number, audioReactive: boolean, reducedMotion: boolean }} opts
   */
  function step(dtSec, opts = {}) {
    const dt = clamp(Number(dtSec) || 0, 0, 0.1);
    const isPlaying = opts.isPlaying !== false;
    const reducedMotion = opts.reducedMotion === true;
    const audioReactive = opts.audioReactive !== false;
    const speedScale = clamp(Number(opts.waveSpeed ?? 100) / 100, 0.15, 2.5);
    const sensitivity = clamp(Number(opts.audioSensitivity ?? 70) / 100, 0, 1.8);

    // 超过 0.7s 没收到新频谱帧则判定为无实时频谱，平滑回落到呼吸兜底
    staleElapsedSec += dt;
    const spectrumStale = staleElapsedSec > 0.7;
    const liveActive = audioReactive && isPlaying && hasLiveAudio && !spectrumStale;

    const targetBass = liveActive ? rawBass : 0;
    const targetMid = liveActive ? rawMid : 0;
    const targetHigh = liveActive ? rawHigh : 0;

    // 快攻慢衰滤波：让鼓点干净利落、回落丝滑无抽搐
    const attack = 1 - Math.exp(-dt * 26);
    const release = 1 - Math.exp(-dt * 6.2);
    bassSmooth += (targetBass - bassSmooth) * (targetBass > bassSmooth ? attack : release);
    midSmooth += (targetMid - midSmooth) * (targetMid > midSmooth ? attack : release);
    highSmooth += (targetHigh - highSmooth) * (targetHigh > highSmooth ? attack : release);

    // 缓慢跟踪平均低频能量用于相对鼓点检测
    const avgRate = 1 - Math.exp(-dt * 2.2);
    bassAvg += (Math.max(0.08, bassSmooth) - bassAvg) * avgRate;

    // 鼓点瞬态检测（含 0.15s 最小触发间隔，避免连续双震，首拍立即可触发）
    ambientTime += dt;
    const bassExcess = bassSmooth - bassAvg * 1.14;
    if (liveActive && bassExcess > 0.045 && ambientTime - lastBeatTimeSec > 0.15) {
      const strength = clamp(bassExcess * 3.8 * sensitivity, 0.18, 1.0);
      beatPulse = Math.max(beatPulse, strength);
      lastBeatTimeSec = ambientTime;
    }
    beatPulse *= Math.exp(-dt * 5.8);

    // 平滑 8 频段
    const bandRate = 1 - Math.exp(-dt * 15);
    for (let i = 0; i < 8; i++) {
      const tb = liveActive ? targetBands[i] * sensitivity : 0;
      bands[i] += (tb - bands[i]) * bandRate;
    }

    // 计算最终有效律动强度（无实时频谱时提供轻柔的呼吸感兜底）
    const idleBreath = isPlaying
      ? 0.14 + 0.08 * Math.sin(ambientTime * 1.85) + 0.04 * Math.sin(ambientTime * 3.7)
      : 0.05 + 0.03 * Math.sin(ambientTime * 0.9);

    const motionFactor = reducedMotion ? 0.25 : 1.0;
    const activeBass = liveActive
      ? clamp(bassSmooth * (0.85 + sensitivity * 0.65), 0, 1.35)
      : idleBreath;
    const activePulse = liveActive
      ? clamp(beatPulse, 0, 1.2)
      : isPlaying
        ? Math.max(0, Math.sin(ambientTime * 2.8)) * 0.12
        : 0;
    const activeSpark = liveActive
      ? clamp((midSmooth * 0.55 + highSmooth * 0.75) * (0.7 + sensitivity * 0.6), 0, 1.2)
      : idleBreath * 0.7;

    // 原视频实测主波纹速率：约 0.90 ~ 0.98 环/秒（即 2π * 0.93 rad/s）
    // 播放且有实时鼓点时，低频瞬态优雅推动波纹向外加速
    const baseRate = isPlaying ? 0.92 : 0.24;
    const beatBoost = liveActive
      ? activeBass * 0.38 * sensitivity + activePulse * 0.55 * sensitivity
      : 0;
    wavePhase += dt * (baseRate + beatBoost) * speedScale * motionFactor;
    causticPhase += dt * (1.15 + activeSpark * 0.8) * speedScale * motionFactor;

    return {
      wavePhase,
      causticPhase,
      ambientTime,
      bass: activeBass,
      pulse: activePulse,
      spark: activeSpark,
      rms: liveActive ? rawRms : idleBreath * 0.6,
      peak: liveActive ? rawPeak : idleBreath,
      liveAudio: liveActive,
      bands,
    };
  }

  function reset() {
    rawBass = rawMid = rawHigh = rawRms = rawPeak = 0;
    bassSmooth = midSmooth = highSmooth = beatPulse = 0;
    bassAvg = 0.14;
    hasLiveAudio = false;
    staleElapsedSec = 99;
    lastBeatTimeSec = -1;
    bands.fill(0);
    targetBands.fill(0);
  }

  return {
    pushSpectrumFrame,
    step,
    reset,
  };
}

// ==================== ripple-renderer.js ====================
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
function createRippleRenderer(canvas) {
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

// ==================== lyric-engine.js ====================
/**
 * 1:1 歌词编排引擎（前景宽字距模糊收拢 + 背后超大深色虚化重影 + 柔化退场）
 *
 * 严格匹配原视频 kymograph 实测曲线：
 * - 入场 860ms：宽字距 + 高斯模糊 + 轻微水平拉伸，以 1-(1-p)^3.6 曲线向中心收拢变清晰
 * - 停留期：清晰宋体居中展示，保持极简呼吸感
 * - 退场 420ms：水平不动，轻柔模糊化并平滑淡出，留出电影级句间留白
 * - 背后大字重影：约 2.55x 字号，取开篇核心短语（自动保证宽度落于主歌词内侧），深色乘底虚化
 */

const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

const CJK_REGEX = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;

/**
 * 提取背后超大暗色虚化重影字内容，严格对齐原视频视觉比例：
 * - 3字及以内（如“为什么”）→ 完整显示
 * - 4字（如“你要远走”）→ 首字（“你”）
 * - 5~6字（如“也会带来折磨”）→ 前2~3字
 * - 7字及以上（如“难道分手就不能做朋友”“如果让你重新来过”）→ 前3~4字
 * - 英文/拉丁歌词 → 开篇 1~2 个单词（不超过 11 字符）
 */
function extractEchoPhrase(rawText, mode = "prefix") {
  if (mode === "off") return "";
  const text = String(rawText || "").trim();
  if (!text) return "";
  if (mode === "full") return text;

  // 去掉首尾装饰标点
  const cleaned = text.replace(/^[“"「『《(\[\s—\-·]+|[”"」』》)\]\s.,!?，。！？、;；:：]+$/g, "");
  if (!cleaned) return "";

  if (CJK_REGEX.test(cleaned)) {
    // 如有空格/逗号分句，优先取第一个分句
    const firstClause = cleaned.split(/[\s,，、。！？!?/]+/).filter(Boolean)[0] || cleaned;
    const chars = Array.from(firstClause);
    const len = chars.length;
    if (len <= 3) return firstClause;
    if (len === 4) return chars[0];
    if (len === 5) return chars.slice(0, 2).join("");
    if (len === 6) return chars.slice(0, 2).join("");
    if (len === 7) return chars.slice(0, 3).join("");
    return chars.slice(0, 4).join("");
  }

  // 非 CJK（英文/韩文等按词切分）
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    return words[0].slice(0, 8);
  }
  const firstTwo = `${words[0]} ${words[1]}`;
  if (firstTwo.length <= 11 && words.length >= 3) {
    return firstTwo;
  }
  return words[0].slice(0, 10);
}

/**
 * 获取某一行歌词的起止毫秒时间（兼容 EchoMusic 的 line.time 秒级字段与 characters 毫秒级字段）。
 */
function resolveLyricLineWindowMs(lines, index) {
  if (!Array.isArray(lines) || index < 0 || index >= lines.length) {
    return { startMs: 0, endMs: 0, gapAfterMs: 9999 };
  }
  const line = lines[index];
  const nextLine = index + 1 < lines.length ? lines[index + 1] : null;
  const chars = Array.isArray(line?.characters) ? line.characters : [];

  const startMs =
    chars.length > 0 && Number.isFinite(chars[0]?.startTime)
      ? Number(chars[0].startTime)
      : Number(line?.time || 0) * 1000;

  const nextStartMs = nextLine
    ? Array.isArray(nextLine.characters) &&
      nextLine.characters.length > 0 &&
      Number.isFinite(nextLine.characters[0]?.startTime)
      ? Number(nextLine.characters[0].startTime)
      : Number(nextLine.time || 0) * 1000
    : startMs + 5500;

  // 若存在精确逐字结束时间，直接作为句尾自然落点，精准还原句间留白
  let naturalEndMs = nextStartMs;
  if (chars.length > 0 && Number.isFinite(chars[chars.length - 1]?.endTime)) {
    const charEnd = Number(chars[chars.length - 1].endTime);
    if (charEnd > startMs + 350 && charEnd <= nextStartMs + 100) {
      naturalEndMs = Math.min(nextStartMs, charEnd);
    }
  }

  const endMs = Math.max(startMs + 600, Math.min(nextStartMs, naturalEndMs));
  const gapAfterMs = Math.max(0, nextStartMs - endMs);
  return { startMs, endMs, nextStartMs, gapAfterMs };
}

/**
 * 计算前景主歌词、背后虚化重影字与副歌词（翻译/音译）在当前时刻的精确 CSS 动效样式值。
 */
function evaluateLyricVisualState({
  text,
  elapsedMs,
  lineDurationMs,
  gapAfterMs,
  isExiting = false,
  exitElapsedMs = 0,
  echoMode = "prefix",
  echoMaxOpacity = 0.62,
  reducedMotion = false,
  beatPulse = 0,
}) {
  const cleanText = String(text || "").trim();
  if (!cleanText) {
    return {
      visible: false,
      fgOpacity: 0,
      fgBlurPx: 0,
      fgLetterSpacingEm: 0.06,
      fgScaleX: 1,
      fgScaleY: 1,
      echoText: "",
      echoOpacity: 0,
      echoBlurPx: 9,
      echoScale: 1,
      subOpacity: 0,
      subBlurPx: 0,
    };
  }

  const echoText = extractEchoPhrase(cleanText, echoMode);
  const charCount = Math.max(1, Array.from(cleanText).length);

  if (reducedMotion) {
    let alpha = 1;
    if (isExiting) {
      alpha = 1 - clamp(exitElapsedMs / 300, 0, 1);
    } else {
      alpha = smoothstep(0, 260, elapsedMs);
      if (gapAfterMs > 450 && lineDurationMs > 900) {
        const remain = lineDurationMs - elapsedMs;
        if (remain < 320) alpha *= clamp(remain / 320, 0, 1);
      }
    }
    return {
      visible: alpha > 0.004,
      fgOpacity: alpha,
      fgBlurPx: 0,
      fgLetterSpacingEm: 0.06,
      fgScaleX: 1,
      fgScaleY: 1,
      echoText,
      echoOpacity: echoText ? alpha * echoMaxOpacity : 0,
      echoBlurPx: 8.5,
      echoScale: 1,
      subOpacity: alpha * 0.78,
      subBlurPx: 0,
    };
  }

  // 主动退场（被下一句替换时，保持居中原地柔化模糊消散）
  if (isExiting) {
    const exitDur = 340;
    const ep = clamp(exitElapsedMs / exitDur, 0, 1);
    const fade = Math.pow(1 - ep, 1.55);
    return {
      visible: fade > 0.005,
      fgOpacity: fade,
      fgBlurPx: ep * 11.5,
      fgLetterSpacingEm: 0.06 + ep * 0.04,
      fgScaleX: 1,
      fgScaleY: 1,
      echoText,
      echoOpacity: echoText ? fade * echoMaxOpacity * 0.85 : 0,
      echoBlurPx: 5.2 + ep * 9,
      echoScale: 1 + ep * 0.03,
      subOpacity: fade * 0.72,
      subBlurPx: ep * 6,
    };
  }

  // 入场动画（860ms 宽字距模糊向中心收拢，实测 kymograph 曲线）
  const entryDur = 860;
  const p = clamp(elapsedMs / entryDur, 0, 1);
  const ease = 1 - Math.pow(1 - p, 3.6);
  const inv = 1 - ease;

  // 根据字数自适应入场初始字距：4字宽幅收拢，11字左右铺满屏幕左右再平滑收拢居中
  const startSpacing = clamp(12.2 / Math.max(3.5, charCount), 0.44, 1.85);
  const fgLetterSpacingEm = 0.06 + inv * startSpacing;
  const fgBlurPx = Math.pow(inv, 1.32) * 14.0;
  const fgScaleX = 1 + inv * 0.085;
  let fgOpacity = smoothstep(0, 0.34, p);

  // 背后大字重影略舒缓入场（980ms），稳态模糊 5.2px（轮廓温润清晰可辨，对齐原视频）
  const echoP = clamp(elapsedMs / 980, 0, 1);
  const echoEase = 1 - Math.pow(1 - echoP, 3.0);
  let echoOpacity = echoText ? smoothstep(0, 0.35, echoP) * echoMaxOpacity : 0;
  let echoBlurPx = 5.2 + (1 - echoEase) * 9.5;
  let echoScale = 1.0 + (1 - echoEase) * 0.08;

  // 副歌词（翻译/音译）随主句轻柔显现
  let subOpacity = smoothstep(0.18, 0.75, p) * 0.78;
  let subBlurPx = Math.pow(1 - clamp((elapsedMs - 100) / 760, 0, 1), 1.4) * 6;

  // 句尾自然柔化退场：当本句结束后存在留白间奏（>=260ms），提前 400ms 柔化淡出，超出句尾彻底消隐
  if (gapAfterMs >= 260 && lineDurationMs > 900) {
    const exitWindow = 400;
    const remain = lineDurationMs - elapsedMs;
    if (remain <= 0) {
      return {
        visible: false,
        fgOpacity: 0,
        fgBlurPx: 12,
        fgLetterSpacingEm: 0.08,
        fgScaleX: 1,
        fgScaleY: 1,
        echoText,
        echoOpacity: 0,
        echoBlurPx: 14,
        echoScale: 1.02,
        subOpacity: 0,
        subBlurPx: 6,
      };
    }
    if (remain < exitWindow) {
      const ep = clamp(1 - remain / exitWindow, 0, 1);
      const fade = Math.pow(1 - ep, 1.5);
      fgOpacity *= fade;
      echoOpacity *= fade;
      subOpacity *= fade;
      return {
        visible: fgOpacity > 0.005 || echoOpacity > 0.005,
        fgOpacity,
        fgBlurPx: fgBlurPx + ep * 10.5,
        fgLetterSpacingEm: fgLetterSpacingEm + ep * 0.02,
        fgScaleX,
        fgScaleY: 1,
        echoText,
        echoOpacity,
        echoBlurPx: echoBlurPx + ep * 8.5,
        echoScale: echoScale + ep * 0.025,
        subOpacity,
        subBlurPx: subBlurPx + ep * 6,
      };
    }
  }

  // 停留期极克制的鼓点微呼吸（<=0.6%，不破坏阅读稳定度）
  const microBreath = p >= 0.95 ? 1 + clamp(beatPulse, 0, 1) * 0.006 : 1;

  return {
    visible: fgOpacity > 0.004 || echoOpacity > 0.004,
    fgOpacity,
    fgBlurPx,
    fgLetterSpacingEm,
    fgScaleX: fgScaleX * microBreath,
    fgScaleY: microBreath,
    echoText,
    echoOpacity,
    echoBlurPx,
    echoScale: echoScale * (1 + clamp(beatPulse, 0, 1) * 0.015),
    subOpacity,
    subBlurPx,
  };
}

// ==================== settings.js ====================
/**
 * 皮肤设置 Schema、默认值、范围归一化与 EchoMusic 校验器
 */
const VALID_COLOR_MODES = Object.freeze([
  "cover",
  "amber",
  "crimson",
  "indigo",
  "emerald",
  "violet",
  "gold",
  "custom",
]);
const VALID_ECHO_MODES = Object.freeze(["prefix", "full", "off"]);
const DEFAULT_SKIN_SETTINGS = Object.freeze({
  colorMode: "cover",
  customHue: 25,
  audioReactive: true,
  audioSensitivity: 75,
  waveSpeed: 100,
  rippleIntensity: 100,
  causticIntensity: 100,
  grainIntensity: 65,
  fontSize: 56,
  echoMode: "prefix",
  echoOpacity: 62,
  showSubLyric: true,
  autoHideControls: true,
});

const clampInt = (value, min, max, fallback) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
};
function normalizeSkinSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const colorMode = VALID_COLOR_MODES.includes(src.colorMode)
    ? src.colorMode
    : DEFAULT_SKIN_SETTINGS.colorMode;
  const echoMode = VALID_ECHO_MODES.includes(src.echoMode)
    ? src.echoMode
    : DEFAULT_SKIN_SETTINGS.echoMode;

  return {
    colorMode,
    customHue: clampInt(src.customHue, 0, 360, DEFAULT_SKIN_SETTINGS.customHue),
    audioReactive:
      typeof src.audioReactive === "boolean"
        ? src.audioReactive
        : DEFAULT_SKIN_SETTINGS.audioReactive,
    audioSensitivity: clampInt(
      src.audioSensitivity,
      0,
      160,
      DEFAULT_SKIN_SETTINGS.audioSensitivity,
    ),
    waveSpeed: clampInt(src.waveSpeed, 30, 200, DEFAULT_SKIN_SETTINGS.waveSpeed),
    rippleIntensity: clampInt(
      src.rippleIntensity,
      20,
      160,
      DEFAULT_SKIN_SETTINGS.rippleIntensity,
    ),
    causticIntensity: clampInt(
      src.causticIntensity,
      0,
      160,
      DEFAULT_SKIN_SETTINGS.causticIntensity,
    ),
    grainIntensity: clampInt(
      src.grainIntensity,
      0,
      150,
      DEFAULT_SKIN_SETTINGS.grainIntensity,
    ),
    fontSize: clampInt(src.fontSize, 28, 84, DEFAULT_SKIN_SETTINGS.fontSize),
    echoMode,
    echoOpacity: clampInt(src.echoOpacity, 0, 100, DEFAULT_SKIN_SETTINGS.echoOpacity),
    showSubLyric:
      typeof src.showSubLyric === "boolean"
        ? src.showSubLyric
        : DEFAULT_SKIN_SETTINGS.showSubLyric,
    autoHideControls:
      typeof src.autoHideControls === "boolean"
        ? src.autoHideControls
        : DEFAULT_SKIN_SETTINGS.autoHideControls,
  };
}

/**
 * 供 EchoMusic `lyricsPage.register({ settings: { validate } })` 使用的严格校验函数。
 */
function validateSkinSettings(values) {
  if (!values || typeof values !== "object") {
    return { errors: ["设置对象无效"] };
  }
  const errors = [];
  if (!VALID_COLOR_MODES.includes(values.colorMode)) {
    errors.push("无效的配色模式");
  }
  if (!VALID_ECHO_MODES.includes(values.echoMode)) {
    errors.push("无效的背景重影字模式");
  }
  const checks = [
    ["customHue", 0, 360, "自定义色相"],
    ["audioSensitivity", 0, 160, "音频律动灵敏度"],
    ["waveSpeed", 30, 200, "波纹扩散速度"],
    ["rippleIntensity", 20, 160, "波纹立体强度"],
    ["causticIntensity", 0, 160, "内圈高光细线强度"],
    ["grainIntensity", 0, 150, "胶片颗粒质感"],
    ["fontSize", 28, 84, "主歌词字号"],
    ["echoOpacity", 0, 100, "重影字浓度"],
  ];
  for (const [key, min, max, label] of checks) {
    const n = Number(values[key]);
    if (!Number.isFinite(n) || n < min || n > max) {
      errors.push(`${label}必须在 ${min} 到 ${max} 之间`);
    }
  }
  for (const key of ["audioReactive", "showSubLyric", "autoHideControls"]) {
    if (typeof values[key] !== "boolean") {
      errors.push(`${key} 必须是布尔值`);
    }
  }
  return errors.length === 0 ? true : { errors };
}

// ==================== plugin-entry.js ====================
/**
 * EchoMusic 插件入口：声波回响 · 双侧声波同心环歌词页皮肤 (echo-sonic-ripple)
 *
 * 完整接入 EchoMusic 宿主 API：
 * - `ctx.ui.lyricsPage.register(...)`（完整歌词页皮肤 + 换肤预览图 + 专属设置抽屉）
 * - `ctx.audio.spectrum.subscribe(...)`（实时 FFT 音频频谱驱动，支持平滑兜底）
 * - 宿主 `LyricPlayerControls` & `BarrageControls` 复用 + 极简沉浸鼠标自动显隐
 * - 桌面壁纸模式契约（`view.wallpaper` / `view.clearBackground` / `view.frame.fps` / `view.frame.frozen` / `echomusic:wallpaper-mode`）
 */





const PLUGIN_CSS_ID = "echo-sonic-ripple-skin";
const SETTINGS_CSS_ID = "echo-sonic-ripple-settings";

/**
 * 换肤面板 16:9 预览图：直观呈现左暗右亮暖琥珀光场、双侧 3D 椭圆同心波纹与居中宋体模糊重影歌词。
 */
export function createSkinPreviewSvg() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" width="320" height="180">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#3c1f0d"/>
      <stop offset="50%" stop-color="#915223"/>
      <stop offset="100%" stop-color="#e07c37"/>
    </linearGradient>
    <radialGradient id="vig" cx="50%" cy="50%" r="72%">
      <stop offset="50%" stop-color="#000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#1a0900" stop-opacity="0.35"/>
    </radialGradient>
    <filter id="blurEcho" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="2.6"/>
    </filter>
    <filter id="softGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="1.4" result="g"/>
      <feMerge><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect width="320" height="180" fill="url(#bg)"/>
  <g fill="none">
    <ellipse cx="0" cy="90" rx="88" ry="190" stroke="#2d1507" stroke-width="11" opacity="0.34"/>
    <ellipse cx="0" cy="90" rx="64" ry="140" stroke="#7d431b" stroke-width="8" opacity="0.44"/>
    <ellipse cx="0" cy="90" rx="44" ry="96" stroke="#2b1306" stroke-width="7" opacity="0.58"/>
    <ellipse cx="0" cy="90" rx="26" ry="58" stroke="#c8814a" stroke-width="1.3" opacity="0.65"/>
    <ellipse cx="320" cy="90" rx="90" ry="194" stroke="#f0954b" stroke-width="11" opacity="0.36"/>
    <ellipse cx="320" cy="90" rx="66" ry="142" stroke="#b55d22" stroke-width="8" opacity="0.34"/>
    <ellipse cx="320" cy="90" rx="44" ry="96" stroke="#ffba7a" stroke-width="6" opacity="0.42"/>
    <ellipse cx="320" cy="90" rx="25" ry="56" stroke="#ffdfc0" stroke-width="1.4" opacity="0.82"/>
  </g>
  <rect width="320" height="180" fill="url(#vig)"/>
  <text x="160" y="106" text-anchor="middle" font-family="'Noto Serif SC','Songti SC','STSong',serif" font-size="48" font-weight="700" fill="#471e03" opacity="0.62" filter="url(#blurEcho)">声波</text>
  <text x="160" y="96" text-anchor="middle" font-family="'Noto Serif SC','Songti SC','STSong',serif" font-size="18" font-weight="600" letter-spacing="1.4" fill="#fbb78d" filter="url(#softGlow)">声波回响 · 沉浸歌词</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const SKIN_CSS = `
.esr-skin {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  user-select: none;
  background: var(--esr-bg-fallback, #6b3b18);
  color: var(--esr-lyric-color, #fbb78d);
  font-family: "Source Han Serif SC", "Noto Serif SC", "Songti SC", "STSong", "FZShuSong-Z01", "SimSun", Georgia, serif;
}

.esr-skin.is-clear-wallpaper {
  background: transparent !important;
}

.esr-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
}

.esr-stage {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 64px 10% 88px;
  pointer-events: none;
  overflow: hidden;
}

.esr-lyric-viewport {
  position: relative;
  width: 100%;
  min-height: 220px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.esr-lyric-layer {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  will-change: opacity, filter, transform;
}

.esr-echo-text {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%) scale(var(--esr-echo-scale, 1));
  font-size: calc(var(--esr-font-size, 56px) * 2.72);
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: 0.04em;
  white-space: nowrap;
  color: var(--esr-echo-color, rgba(58, 24, 3, 0.62));
  mix-blend-mode: multiply;
  text-align: center;
  pointer-events: none;
  will-change: opacity, filter, transform;
}

.esr-skin.is-clear-wallpaper .esr-echo-text {
  mix-blend-mode: normal;
  color: rgba(0, 0, 0, 0.35);
}

.esr-fg-text {
  position: relative;
  z-index: 2;
  font-size: var(--esr-font-size, 56px);
  font-weight: 600;
  line-height: 1.32;
  text-align: center;
  color: var(--esr-lyric-color, #fbb78d);
  text-shadow:
    0 2px 10px var(--esr-lyric-shadow, rgba(38, 14, 2, 0.42)),
    0 0 22px var(--esr-lyric-glow, rgba(255, 192, 142, 0.32));
  white-space: nowrap;
  word-break: keep-all;
  max-width: none;
  padding: 0 12px;
  /* 补偿末尾 letter-spacing 让视觉重心严格居中 */
  text-indent: var(--esr-fg-spacing, 0.06em);
  will-change: opacity, filter, transform, letter-spacing;
}

.esr-fg-text.is-long {
  white-space: pre-wrap;
  max-width: 90%;
}

.esr-sub-text {
  position: relative;
  z-index: 2;
  margin-top: 14px;
  font-size: clamp(14px, calc(var(--esr-font-size, 56px) * 0.34), 24px);
  font-weight: 400;
  line-height: 1.45;
  letter-spacing: 0.08em;
  text-align: center;
  color: var(--esr-sub-color, rgba(251, 195, 158, 0.72));
  text-shadow: 0 1px 8px rgba(24, 9, 0, 0.48);
  max-width: 78%;
  will-change: opacity, filter;
}

.esr-empty-hint {
  font-size: clamp(18px, calc(var(--esr-font-size, 56px) * 0.45), 28px);
  font-weight: 500;
  letter-spacing: 0.14em;
  color: var(--esr-meta-color, rgba(246, 190, 150, 0.56));
  text-shadow: 0 2px 12px rgba(24, 9, 0, 0.42);
  text-align: center;
}

.esr-track-meta {
  position: absolute;
  left: 50%;
  bottom: 13%;
  transform: translateX(-50%);
  z-index: 3;
  font-size: clamp(13px, 1.55vw, 20px);
  font-style: italic;
  font-weight: 400;
  letter-spacing: 0.08em;
  color: var(--esr-meta-color, rgba(246, 190, 150, 0.56));
  text-shadow: 0 1px 10px rgba(24, 9, 0, 0.45);
  white-space: nowrap;
  max-width: 76%;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
  transition: opacity 0.85s ease, transform 0.85s ease;
}

.esr-track-meta.is-hidden {
  opacity: 0;
  transform: translate(-50%, 6px);
}

.esr-controls-shell {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  padding-top: 28px;
  background: linear-gradient(180deg, rgba(16, 7, 2, 0) 0%, rgba(16, 7, 2, 0.34) 60%, rgba(16, 7, 2, 0.54) 100%);
  transition: opacity 0.45s ease, transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}

.esr-skin.is-idle .esr-controls-shell {
  opacity: 0;
  transform: translateY(10px);
  pointer-events: none;
}

/* 仅当声波回响皮肤处于空闲沉浸态时，平滑隐藏宿主歌词页顶栏与右侧工具按钮；停用或切走皮肤后零残留 */
.lyric-page:has(.esr-skin.is-idle) > .overlay-header {
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.45s ease;
}

.lyric-page:has(.esr-skin:not(.is-idle)) > .overlay-header {
  opacity: 1;
  transition: opacity 0.28s ease;
}

.lyric-page:has(.esr-skin.is-idle) .lyric-page-tools {
  opacity: 0 !important;
  pointer-events: none !important;
  transition: opacity 0.4s ease;
}

@media (prefers-reduced-motion: reduce) {
  .esr-controls-shell,
  .esr-track-meta {
    transition: none;
  }
}
`;

const SETTINGS_CSS = `
.esr-settings {
  display: grid;
  gap: 16px;
  color: var(--color-text-main);
}

.esr-settings-section {
  display: grid;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid color-mix(in srgb, var(--color-text-main) 10%, transparent);
}

.esr-settings-section:last-of-type {
  border-bottom: 0;
  padding-bottom: 0;
}

.esr-settings-heading {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-text-secondary);
}

.esr-settings-row {
  display: grid;
  gap: 7px;
}

.esr-settings-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.esr-settings-title {
  font-size: 13px;
  font-weight: 600;
}

.esr-settings-value {
  font-size: 12px;
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
}

.esr-settings-hint {
  font-size: 12px;
  line-height: 1.45;
  color: var(--color-text-secondary);
}

.esr-hue-preview {
  height: 10px;
  border-radius: 999px;
  background: linear-gradient(90deg, #d9534f, #e07c37, #d4af37, #3cb371, #38bdf8, #7c6cff, #d946ef, #d9534f);
  opacity: 0.85;
}

.esr-settings-actions {
  display: flex;
  justify-content: flex-end;
  padding-top: 4px;
}
`;

/**
 * 构建完整 EchoMusic 歌词页皮肤组件。
 */
function createLyricSkinComponent(ctx) {
  const {
    defineComponent,
    defineAsyncComponent,
    h,
    ref,
    reactive,
    computed,
    watch,
    onMounted,
    onUnmounted,
  } = ctx.vue;

  const LyricPlayerControls = defineAsyncComponent(
    ctx.ui.components.LyricPlayerControls,
  );
  const BarrageControls = defineAsyncComponent(
    ctx.ui.components.BarrageControls,
  );

  return defineComponent({
    name: "EchoSonicRippleSkin",
    props: {
      page: { type: Object, required: true },
    },
    setup(props) {
      const skin = ctx.ui.lyricsPage.useSkin();
      const settings = computed(() => normalizeSkinSettings(skin.settings.value));

      const rootRef = ref(null);
      const canvasRef = ref(null);

      // 鼠标沉浸自动隐控状态
      const isIdle = ref(false);
      const isControlsHovered = ref(false);
      let idleTimer = null;

      // 封面动态取色状态与平滑过渡色
      const extractedPalette = ref(null);
      const activePalette = computed(() =>
        resolveConfiguredPalette(settings.value, extractedPalette.value),
      );
      let coverAbort = null;
      let lastCoverKey = "";

      // 实时渲染内部 RGB 向量（切歌时做丝滑渐变）
      const liveColors = {
        left: [...ORIGINAL_AMBER_PALETTE.left],
        mid: [...ORIGINAL_AMBER_PALETTE.mid],
        right: [...ORIGINAL_AMBER_PALETTE.right],
        caustic: [...ORIGINAL_AMBER_PALETTE.caustic],
      };

      // 歌曲片头署名显示控制（切歌后短显 4.2s 或鼠标活动时显现）
      const trackIntroVisible = ref(true);
      let introTimer = null;

      // 歌词渲染双缓冲（当前行 + 正在柔化退场的上一行）
      const activeVisual = reactive({
        visible: false,
        text: "",
        subText: "",
        fgOpacity: 0,
        fgBlurPx: 0,
        fgLetterSpacingEm: 0.06,
        fgScaleX: 1,
        fgScaleY: 1,
        echoText: "",
        echoOpacity: 0,
        echoBlurPx: 9,
        echoScale: 1,
        subOpacity: 0,
        subBlurPx: 0,
      });

      const exitingVisual = reactive({
        visible: false,
        text: "",
        subText: "",
        fgOpacity: 0,
        fgBlurPx: 0,
        fgLetterSpacingEm: 0.06,
        fgScaleX: 1,
        fgScaleY: 1,
        echoText: "",
        echoOpacity: 0,
        echoBlurPx: 9,
        echoScale: 1,
        subOpacity: 0,
        subBlurPx: 0,
      });

      let trackedLineIndex = -1;
      let trackedLineStartWall = performance.now();
      let trackedLineStartTimelineMs = 0;
      let exitingStartWall = 0;
      let exitingLineText = "";
      let exitingSubText = "";

      const isWallpaper = computed(
        () => props.page.state.value.view?.wallpaper === true,
      );
      const isClearWallpaper = computed(
        () =>
          isWallpaper.value &&
          props.page.state.value.view?.clearBackground === true,
      );
      const frameContract = computed(
        () =>
          props.page.state.value.view?.frame || { fps: 0, frozen: false },
      );

      const reducedMotionQuery =
        typeof window !== "undefined" && window.matchMedia
          ? window.matchMedia("(prefers-reduced-motion: reduce)")
          : null;
      const reducedMotion = ref(Boolean(reducedMotionQuery?.matches));
      const onReducedMotionChange = (event) => {
        reducedMotion.value = Boolean(event.matches);
      };

      const scheduleIdleHide = () => {
        if (idleTimer !== null) {
          clearTimeout(idleTimer);
          idleTimer = null;
        }
        if (isWallpaper.value) {
          isIdle.value = true;
          return;
        }
        if (!settings.value.autoHideControls || isControlsHovered.value) {
          isIdle.value = false;
          return;
        }
        idleTimer = setTimeout(() => {
          idleTimer = null;
          if (settings.value.autoHideControls && !isControlsHovered.value) {
            isIdle.value = true;
          }
        }, 2800);
      };

      const markUserActive = () => {
        if (isWallpaper.value) return;
        isIdle.value = false;
        scheduleIdleHide();
      };

      const triggerTrackIntro = () => {
        if (introTimer !== null) clearTimeout(introTimer);
        trackIntroVisible.value = true;
        introTimer = setTimeout(() => {
          introTimer = null;
          trackIntroVisible.value = false;
        }, 4200);
      };

      // 提取当前歌曲封面主色（若跨域受限则回退到宿主主题色或视频原版暖琥珀）
      const refreshCoverColor = async () => {
        const track = props.page.state.value.track;
        const coverUrl = normalizeCoverUrl(track?.coverUrl);
        const key = `${track?.id || ""}|${coverUrl}`;
        if (key === lastCoverKey) return;
        lastCoverKey = key;

        if (coverAbort) {
          coverAbort.abort();
          coverAbort = null;
        }
        if (!coverUrl) {
          extractedPalette.value = null;
          return;
        }
        const controller = new AbortController();
        coverAbort = controller;
        const result = await extractPaletteFromCoverUrl(
          coverUrl,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (result) {
          extractedPalette.value = result;
        } else {
          // 封面跨域受限时的优雅兜底：尝试读取 EchoMusic 当前封面氛围强调色
          const accent = ctx.appearance?.getSnapshot?.()?.accentColor;
          extractedPalette.value = accent
            ? buildPaletteFromHexAccent(accent)
            : null;
        }
      };

      const resolveSubLyric = (line) => {
        if (!line || !settings.value.showSubLyric) return "";
        const ly = props.page.state.value.lyrics;
        const parts = [];
        if (ly?.wantTranslation && line.translated) {
          parts.push(String(line.translated).trim());
        }
        if (ly?.wantRomanization && line.romanized) {
          parts.push(String(line.romanized).trim());
        }
        return parts.filter(Boolean).join("  ·  ");
      };

      const applyVisualState = (target, text, subText, v) => {
        target.visible = v.visible;
        target.text = text;
        target.subText = subText;
        target.fgOpacity = v.fgOpacity;
        target.fgBlurPx = v.fgBlurPx;
        target.fgLetterSpacingEm = v.fgLetterSpacingEm;
        target.fgScaleX = v.fgScaleX;
        target.fgScaleY = v.fgScaleY;
        target.echoText = v.echoText;
        target.echoOpacity = v.echoOpacity;
        target.echoBlurPx = v.echoBlurPx;
        target.echoScale = v.echoScale;
        target.subOpacity = v.subOpacity;
        target.subBlurPx = v.subBlurPx;
      };

      // 音频引擎与 WebGL2 渲染器
      const audioEngine = createAudioMotionEngine();
      let renderer = null;
      let resizeObserver = null;
      let unsubscribeSpectrum = null;
      let rafId = 0;
      let timerId = 0;
      let lastTickAt = performance.now();
      let unmounted = false;

      // 订阅 / 退订 EchoMusic 实时音频频谱
      const syncSpectrumSubscription = () => {
        const shouldSubscribe =
          settings.value.audioReactive &&
          !frameContract.value.frozen &&
          Boolean(ctx.audio?.spectrum?.subscribe);

        if (!shouldSubscribe) {
          if (unsubscribeSpectrum) {
            unsubscribeSpectrum();
            unsubscribeSpectrum = null;
          }
          audioEngine.reset();
          return;
        }
        if (unsubscribeSpectrum) return;

        try {
          unsubscribeSpectrum = ctx.audio.spectrum.subscribe(
            {
              fps: 30,
              binCount: 64,
              fftSize: 2048,
              smoothing: 0.65,
              minFrequency: 24,
              maxFrequency: 16000,
              scale: "log",
              includeWaveform: false,
            },
            (frame) => {
              audioEngine.pushSpectrumFrame(frame, performance.now());
            },
          );
        } catch (err) {
          console.warn("[echo-sonic-ripple] audioSpectrum subscribe failed:", err);
          unsubscribeSpectrum = null;
        }
      };

      // 更新一帧歌词编排状态
      const updateLyricFrame = (nowMs, beatPulse) => {
        const ly = props.page.state.value.lyrics;
        const lines = Array.isArray(ly?.lines) ? ly.lines : [];
        const currentIndex = Number.isInteger(ly?.currentIndex)
          ? ly.currentIndex
          : -1;

        let timelineMs = 0;
        try {
          timelineMs = Number(props.page.lyrics?.getTimelineMs?.() ?? 0);
        } catch {
          timelineMs = Number(props.page.state.value.currentTime || 0) * 1000;
        }

        // 检测行切换（或切歌重置）
        if (currentIndex !== trackedLineIndex) {
          const prevLine =
            trackedLineIndex >= 0 && trackedLineIndex < lines.length
              ? lines[trackedLineIndex]
              : null;
          if (prevLine?.text && activeVisual.visible && activeVisual.fgOpacity > 0.08) {
            exitingLineText = prevLine.text;
            exitingSubText = resolveSubLyric(prevLine);
            exitingStartWall = nowMs;
          } else {
            exitingLineText = "";
            exitingVisual.visible = false;
          }
          trackedLineIndex = currentIndex;
          trackedLineStartWall = nowMs;
          const win = resolveLyricLineWindowMs(lines, currentIndex);
          trackedLineStartTimelineMs = win.startMs;
        }

        // 处理正在退场的上一行
        if (exitingLineText) {
          const exitElapsed = nowMs - exitingStartWall;
          const ev = evaluateLyricVisualState({
            text: exitingLineText,
            elapsedMs: 1000,
            lineDurationMs: 3000,
            gapAfterMs: 0,
            isExiting: true,
            exitElapsedMs: exitElapsed,
            echoMode: settings.value.echoMode,
            echoMaxOpacity: settings.value.echoOpacity / 100,
            reducedMotion: reducedMotion.value,
            beatPulse: 0,
          });
          applyVisualState(exitingVisual, exitingLineText, exitingSubText, ev);
          if (!ev.visible) {
            exitingLineText = "";
          }
        } else if (exitingVisual.visible) {
          exitingVisual.visible = false;
        }

        // 处理当前激活行
        const activeLine =
          currentIndex >= 0 && currentIndex < lines.length
            ? lines[currentIndex]
            : null;
        if (!activeLine || !String(activeLine.text || "").trim()) {
          activeVisual.visible = false;
          return;
        }

        const win = resolveLyricLineWindowMs(lines, currentIndex);
        // 入场使用 wall-clock（避免播放器时钟离散更新导致卡顿），句尾退场结合时间轴精准卡点
        const wallElapsed = Math.max(0, nowMs - trackedLineStartWall);
        const timelineElapsed = Math.max(0, timelineMs - win.startMs);
        // 如果用户拖动进度条跳入某句中间，取较大值以立刻到位；正常顺序播放优先丝滑 wallElapsed
        const effectiveElapsed =
          Math.abs(timelineElapsed - wallElapsed) > 650
            ? timelineElapsed
            : wallElapsed;

        const av = evaluateLyricVisualState({
          text: activeLine.text,
          elapsedMs: effectiveElapsed,
          lineDurationMs: Math.max(700, win.endMs - win.startMs),
          gapAfterMs: win.gapAfterMs,
          isExiting: false,
          echoMode: settings.value.echoMode,
          echoMaxOpacity: settings.value.echoOpacity / 100,
          reducedMotion: reducedMotion.value,
          beatPulse,
        });
        applyVisualState(
          activeVisual,
          activeLine.text,
          resolveSubLyric(activeLine),
          av,
        );
      };

      const stopLoop = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (timerId) {
          clearTimeout(timerId);
          timerId = 0;
        }
      };

      const scheduleNextFrame = (frameStartMs) => {
        if (unmounted || frameContract.value.frozen) return;
        const targetFps = Number(frameContract.value.fps || 0);
        if (targetFps > 0 && targetFps < 120) {
          const interval = 1000 / targetFps;
          const wait = Math.max(0, interval - (performance.now() - frameStartMs));
          if (wait > 2) {
            timerId = setTimeout(() => {
              timerId = 0;
              rafId = requestAnimationFrame(tick);
            }, wait);
            return;
          }
        }
        rafId = requestAnimationFrame(tick);
      };

      const tick = (nowMs) => {
        rafId = 0;
        if (unmounted || frameContract.value.frozen) return;
        const dt = Math.min(0.1, Math.max(0, (nowMs - lastTickAt) / 1000));
        lastTickAt = nowMs;

        const s = settings.value;
        const motion = audioEngine.step(dt, {
          isPlaying: props.page.state.value.isPlaying,
          waveSpeed: s.waveSpeed,
          audioSensitivity: s.audioSensitivity,
          audioReactive: s.audioReactive,
          reducedMotion: reducedMotion.value,
        });

        // 丝滑过渡调色板
        const target = activePalette.value;
        const lerpRate = 1 - Math.exp(-dt * 3.2);
        lerpVec3(liveColors.left, liveColors.left, target.left, lerpRate);
        lerpVec3(liveColors.mid, liveColors.mid, target.mid, lerpRate);
        lerpVec3(liveColors.right, liveColors.right, target.right, lerpRate);
        lerpVec3(liveColors.caustic, liveColors.caustic, target.caustic, lerpRate);

        if (renderer && !isClearWallpaper.value) {
          renderer.render({
            time: motion.ambientTime,
            wavePhase: motion.wavePhase,
            causticPhase: motion.causticPhase,
            bass: motion.bass,
            pulse: motion.pulse,
            spark: motion.spark,
            rippleIntensity: s.rippleIntensity / 100,
            causticIntensity: s.causticIntensity / 100,
            grainIntensity: s.grainIntensity / 100,
            colorLeft: liveColors.left,
            colorMid: liveColors.mid,
            colorRight: liveColors.right,
            colorCaustic: liveColors.caustic,
            bands: motion.bands,
          });
        }

        updateLyricFrame(nowMs, motion.pulse);
        scheduleNextFrame(nowMs);
      };

      const startLoop = () => {
        stopLoop();
        if (unmounted || frameContract.value.frozen) return;
        lastTickAt = performance.now();
        rafId = requestAnimationFrame(tick);
      };

      // 壁纸模式歌词接管契约监听
      const handleWallpaperModeEvent = () => {
        if (!isWallpaper.value) return;
        window.dispatchEvent(
          new CustomEvent("echomusic:wallpaper-lyrics", {
            detail: { available: true },
          }),
        );
      };

      onMounted(() => {
        const canvas = canvasRef.value;
        const root = rootRef.value;
        if (canvas && root) {
          renderer = createRippleRenderer(canvas);
          const syncSize = () => {
            if (!root || !renderer) return;
            const rect = root.getBoundingClientRect();
            renderer.resize(
              Math.max(1, rect.width),
              Math.max(1, rect.height),
              window.devicePixelRatio || 1,
            );
          };
          syncSize();
          resizeObserver = new ResizeObserver(syncSize);
          resizeObserver.observe(root);
        }

        // 初始化色彩为当前配置目标，避免首帧闪烁
        const initPal = activePalette.value;
        liveColors.left = [...initPal.left];
        liveColors.mid = [...initPal.mid];
        liveColors.right = [...initPal.right];
        liveColors.caustic = [...initPal.caustic];

        reducedMotionQuery?.addEventListener?.("change", onReducedMotionChange);
        window.addEventListener(
          "echomusic:wallpaper-mode",
          handleWallpaperModeEvent,
        );
        if (isWallpaper.value) {
          window.electron?.wallpaper?.reportPluginFrameSupport?.(true);
          handleWallpaperModeEvent();
        }

        void refreshCoverColor();
        triggerTrackIntro();
        syncSpectrumSubscription();
        scheduleIdleHide();
        startLoop();
      });

      onUnmounted(() => {
        unmounted = true;
        stopLoop();
        if (idleTimer !== null) clearTimeout(idleTimer);
        if (introTimer !== null) clearTimeout(introTimer);
        if (coverAbort) coverAbort.abort();
        if (unsubscribeSpectrum) {
          unsubscribeSpectrum();
          unsubscribeSpectrum = null;
        }
        resizeObserver?.disconnect();
        renderer?.dispose();
        renderer = null;
        reducedMotionQuery?.removeEventListener?.(
          "change",
          onReducedMotionChange,
        );
        window.removeEventListener(
          "echomusic:wallpaper-mode",
          handleWallpaperModeEvent,
        );
      });

      watch(
        () => [
          props.page.state.value.track?.id,
          props.page.state.value.track?.coverUrl,
        ],
        () => {
          trackedLineIndex = -1;
          exitingLineText = "";
          exitingVisual.visible = false;
          triggerTrackIntro();
          void refreshCoverColor();
        },
      );

      watch(
        () => [settings.value.audioReactive, frameContract.value.frozen],
        () => {
          syncSpectrumSubscription();
        },
      );

      watch(
        () => [frameContract.value.frozen, frameContract.value.fps],
        ([frozen]) => {
          if (frozen) stopLoop();
          else startLoop();
        },
      );

      watch(
        () => settings.value.autoHideControls,
        () => {
          scheduleIdleHide();
        },
      );

      const openQueue = () => props.page.panels.open("queue");
      const openComment = () => props.page.panels.open("comments");
      const openAddToPlaylist = () =>
        props.page.panels.open("add-to-playlist");

      const barrageResource = computed(() => {
        const track = props.page.state.value.track;
        return {
          type: "song-barrage",
          hash: track?.hash || "",
          name: track?.name || "",
        };
      });

      const barrageEnabled = computed({
        get: () => Boolean(props.page.barrage?.enabled),
        set: (value) => {
          if (props.page.barrage) props.page.barrage.enabled = value;
        },
      });

      const handleBarrageSent = (content) =>
        props.page.barrage?.send?.(content);

      const trackMetaText = computed(() => {
        const track = props.page.state.value.track;
        if (!track) return "";
        const name = String(track.name || "").trim();
        const artist = String(track.artist || "").trim();
        if (!name && !artist) return "";
        if (name && artist) return `《${name}》 / ${artist}`;
        return name ? `《${name}》` : artist;
      });

      const hasAnyLyrics = computed(
        () => (props.page.state.value.lyrics?.lines?.length || 0) > 0,
      );

      const renderLyricLayer = (vis, keyName) => {
        if (!vis.visible) return null;
        return h("div", { key: keyName, class: "esr-lyric-layer" }, [
          vis.echoText && vis.echoOpacity > 0.004
            ? h(
                "div",
                {
                  class: "esr-echo-text",
                  "aria-hidden": "true",
                  style: {
                    opacity: vis.echoOpacity.toFixed(3),
                    filter: `blur(${vis.echoBlurPx.toFixed(2)}px)`,
                    "--esr-echo-scale": vis.echoScale.toFixed(4),
                  },
                },
                vis.echoText,
              )
            : null,
          h(
            "div",
            {
              class: [
                "esr-fg-text",
                Array.from(vis.text || "").length > 16 ? "is-long" : "",
              ],
              style: {
                opacity: vis.fgOpacity.toFixed(3),
                filter:
                  vis.fgBlurPx > 0.08
                    ? `blur(${vis.fgBlurPx.toFixed(2)}px)`
                    : "none",
                letterSpacing: `${vis.fgLetterSpacingEm.toFixed(3)}em`,
                "--esr-fg-spacing": `${vis.fgLetterSpacingEm.toFixed(3)}em`,
                transform: `scale(${vis.fgScaleX.toFixed(4)}, ${vis.fgScaleY.toFixed(4)})`,
              },
            },
            vis.text,
          ),
          vis.subText && vis.subOpacity > 0.004
            ? h(
                "div",
                {
                  class: "esr-sub-text",
                  style: {
                    opacity: vis.subOpacity.toFixed(3),
                    filter:
                      vis.subBlurPx > 0.08
                        ? `blur(${vis.subBlurPx.toFixed(2)}px)`
                        : "none",
                  },
                },
                vis.subText,
              )
            : null,
        ]);
      };

      return () => {
        const s = settings.value;
        const pal = activePalette.value;
        const showMeta =
          Boolean(trackMetaText.value) &&
          (trackIntroVisible.value || !hasAnyLyrics.value || !isIdle.value) &&
          !isWallpaper.value;

        const rootStyle = {
          "--esr-font-size": `clamp(24px, min(${s.fontSize}px, 6.2vw), ${s.fontSize}px)`,
          "--esr-lyric-color": pal.lyricHex,
          "--esr-lyric-glow": pal.lyricGlow,
          "--esr-lyric-shadow": pal.lyricStrokeShadow,
          "--esr-echo-color": pal.echoRgba,
          "--esr-sub-color": pal.subLyricRgba,
          "--esr-meta-color": pal.metaRgba,
          "--esr-bg-fallback": `rgb(${Math.round(pal.mid[0] * 255)}, ${Math.round(pal.mid[1] * 255)}, ${Math.round(pal.mid[2] * 255)})`,
        };

        return h(
          "div",
          {
            ref: rootRef,
            class: [
              "esr-skin",
              isIdle.value ? "is-idle" : "",
              isClearWallpaper.value ? "is-clear-wallpaper" : "",
            ],
            style: rootStyle,
            onMousemove: markUserActive,
            onMousedown: markUserActive,
            onTouchstart: markUserActive,
          },
          [
            isClearWallpaper.value
              ? null
              : h("canvas", {
                  ref: canvasRef,
                  class: "esr-canvas",
                  "aria-hidden": "true",
                }),

            h("div", { class: "esr-stage" }, [
              h("div", { class: "esr-lyric-viewport" }, [
                renderLyricLayer(exitingVisual, "exiting"),
                renderLyricLayer(activeVisual, "active"),
                !hasAnyLyrics.value && !activeVisual.visible
                  ? h(
                      "div",
                      { class: "esr-empty-hint" },
                      props.page.state.value.track?.name || "暂无歌词",
                    )
                  : null,
              ]),
            ]),

            trackMetaText.value
              ? h(
                  "div",
                  {
                    class: ["esr-track-meta", showMeta ? "" : "is-hidden"],
                  },
                  trackMetaText.value,
                )
              : null,

            !isWallpaper.value
              ? h(
                  "div",
                  {
                    class: "esr-controls-shell",
                    onMouseenter: () => {
                      isControlsHovered.value = true;
                      isIdle.value = false;
                      if (idleTimer !== null) {
                        clearTimeout(idleTimer);
                        idleTimer = null;
                      }
                    },
                    onMouseleave: () => {
                      isControlsHovered.value = false;
                      scheduleIdleHide();
                    },
                  },
                  [
                    h(
                      LyricPlayerControls,
                      {
                        onOpenQueue: openQueue,
                        onOpenComment: openComment,
                        onOpenAddToPlaylist: openAddToPlaylist,
                        onOpenSkins: () => ctx.ui.lyricsPage.openSkins(),
                      },
                      {
                        "song-actions": () =>
                          h(BarrageControls, {
                            modelValue: barrageEnabled.value,
                            "onUpdate:modelValue": (v) => {
                              barrageEnabled.value = Boolean(v);
                            },
                            resource: barrageResource.value,
                            variant: "lyric",
                            onSent: handleBarrageSent,
                          }),
                      },
                    ),
                  ],
                )
              : null,
          ],
        );
      };
    },
  });
}

/**
 * 构建 EchoMusic 皮肤专属设置面板。
 */
function createSettingsComponent(ctx) {
  const { defineComponent, defineAsyncComponent, h, computed } = ctx.vue;
  const Button = defineAsyncComponent(ctx.ui.components.Button);
  const Slider = defineAsyncComponent(ctx.ui.components.Slider);
  const Switch = defineAsyncComponent(ctx.ui.components.Switch);
  const Select = defineAsyncComponent(ctx.ui.components.Select);

  const colorOptions = [
    { label: "跟随歌曲封面（自动保持左暗右亮光场）", value: "cover" },
    { label: "视频原版 · 暖琥珀橙", value: "amber" },
    { label: "鎏金黑胶", value: "gold" },
    { label: "绯红落日", value: "crimson" },
    { label: "深海靛蓝", value: "indigo" },
    { label: "翡翠林雾", value: "emerald" },
    { label: "暮光紫韵", value: "violet" },
    { label: "自定义色相", value: "custom" },
  ];

  const echoOptions = [
    { label: "开篇词组（1:1 视频复刻）", value: "prefix" },
    { label: "完整歌词重影", value: "full" },
    { label: "关闭背后重影", value: "off" },
  ];

  return defineComponent({
    name: "EchoSonicRippleSettings",
    setup() {
      const skin = ctx.ui.lyricsPage.useSkin();
      const s = computed(() => normalizeSkinSettings(skin.settings.value));

      const patch = (next) => skin.patch(next);

      const sliderRow = (label, key, min, max, unit, hint) =>
        h("div", { class: "esr-settings-row" }, [
          h("div", { class: "esr-settings-line" }, [
            h("span", { class: "esr-settings-title" }, label),
            h("span", { class: "esr-settings-value" }, `${s.value[key]}${unit}`),
          ]),
          h(Slider, {
            modelValue: s.value[key],
            min,
            max,
            step: 1,
            "onUpdate:modelValue": (v) => patch({ [key]: Number(v) }),
          }),
          hint ? h("div", { class: "esr-settings-hint" }, hint) : null,
        ]);

      const switchRow = (label, key, hint) =>
        h("div", { class: "esr-settings-row" }, [
          h("div", { class: "esr-settings-line" }, [
            h("span", { class: "esr-settings-title" }, label),
            h(Switch, {
              modelValue: s.value[key],
              size: "sm",
              "onUpdate:modelValue": (v) => patch({ [key]: Boolean(v) }),
            }),
          ]),
          hint ? h("div", { class: "esr-settings-hint" }, hint) : null,
        ]);

      const selectRow = (label, key, options, hint) =>
        h("div", { class: "esr-settings-row" }, [
          h("div", { class: "esr-settings-line" }, [
            h("span", { class: "esr-settings-title" }, label),
          ]),
          h(Select, {
            modelValue: s.value[key],
            options,
            size: "sm",
            "onUpdate:modelValue": (v) => patch({ [key]: String(v) }),
          }),
          hint ? h("div", { class: "esr-settings-hint" }, hint) : null,
        ]);

      return () =>
        h("div", { class: "esr-settings" }, [
          h("div", { class: "esr-settings-section" }, [
            h("div", { class: "esr-settings-heading" }, "色彩光场"),
            selectRow(
              "配色模式",
              "colorMode",
              colorOptions,
              "默认按专辑封面主色调自适应，并严格复刻左侧暗影到右侧暖光的渐变关系。",
            ),
            s.value.colorMode === "custom"
              ? h("div", { class: "esr-settings-row" }, [
                  h("div", { class: "esr-settings-line" }, [
                    h("span", { class: "esr-settings-title" }, "自定义色相"),
                    h(
                      "span",
                      { class: "esr-settings-value" },
                      `${s.value.customHue}°`,
                    ),
                  ]),
                  h("div", { class: "esr-hue-preview" }),
                  h(Slider, {
                    modelValue: s.value.customHue,
                    min: 0,
                    max: 360,
                    step: 1,
                    "onUpdate:modelValue": (v) =>
                      patch({ customHue: Number(v) }),
                  }),
                ])
              : null,
          ]),

          h("div", { class: "esr-settings-section" }, [
            h("div", { class: "esr-settings-heading" }, "双侧 3D 声波"),
            switchRow(
              "实时音频频谱律动",
              "audioReactive",
              "接入 EchoMusic 频谱捕获，低频鼓点驱动波纹冲涌加速与内圈高光细线震荡。",
            ),
            s.value.audioReactive
              ? sliderRow(
                  "律动灵敏度",
                  "audioSensitivity",
                  0,
                  160,
                  "%",
                  "调节鼓点对波纹速度与亮度的推动幅度。",
                )
              : null,
            sliderRow(
              "波纹扩散速度",
              "waveSpeed",
              30,
              200,
              "%",
              "100% 对应原视频实测扩散速率。",
            ),
            sliderRow(
              "波纹立体深度",
              "rippleIntensity",
              20,
              160,
              "%",
              "控制两侧椭圆同心波纹的 3D 凹凸折射与光影对比。",
            ),
            sliderRow(
              "内圈声波亮线",
              "causticIntensity",
              0,
              160,
              "%",
              "控制边缘核心处的细锐高光轮廓环亮度。",
            ),
            sliderRow(
              "复古胶片颗粒",
              "grainIntensity",
              0,
              150,
              "%",
              "为画面增加细腻胶片微颗粒质感。",
            ),
          ]),

          h("div", { class: "esr-settings-section" }, [
            h("div", { class: "esr-settings-heading" }, "歌词与沉浸体验"),
            sliderRow(
              "主歌词字号",
              "fontSize",
              28,
              84,
              "px",
              "窗口较窄时自动等比缩放防止截断。",
            ),
            selectRow("背后大字虚化重影", "echoMode", echoOptions),
            s.value.echoMode !== "off"
              ? sliderRow("重影字浓度", "echoOpacity", 0, 100, "%")
              : null,
            switchRow(
              "显示翻译 / 音译副歌词",
              "showSubLyric",
              "配合宿主歌词翻译/音译开关在主句下方展示小字。",
            ),
            switchRow(
              "极简沉浸自动隐控",
              "autoHideControls",
              "鼠标静止约 3 秒后平滑隐藏顶栏与底部播放栏，移动鼠标立即浮现。",
            ),
          ]),

          h("div", { class: "esr-settings-actions" }, [
            h(
              Button,
              {
                variant: "outline",
                size: "xs",
                onClick: () => skin.reset(),
              },
              { default: () => "恢复默认" },
            ),
          ]),
        ]);
    },
  });
}

export async function activate(ctx) {
  ctx.css.inject(SKIN_CSS, { id: PLUGIN_CSS_ID });
  ctx.css.inject(SETTINGS_CSS, { id: SETTINGS_CSS_ID });

  ctx.ui.lyricsPage.register({
    id: "sonic-ripple",
    title: "声波回响",
    preview: createSkinPreviewSvg(),
    component: createLyricSkinComponent(ctx),
    titlebar: "host",
    tools: "host",
    settings: {
      defaults: { ...DEFAULT_SKIN_SETTINGS },
      validate: validateSkinSettings,
      component: createSettingsComponent(ctx),
    },
  });
}

export function deactivate() {
  // 宿主会自动清理已注册的 lyricsPage、注入样式和受管音频频谱订阅
}
