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

export const ORIGINAL_AMBER_PALETTE = Object.freeze({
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

export const PRESET_PALETTES = Object.freeze({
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

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function rgbToHsl(r, g, b) {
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

export function hslToRgb01(h, s, l) {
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

export function rgb01ToHex([r, g, b]) {
  const ch = (v) =>
    clamp(Math.round(v * 255), 0, 255)
      .toString(16)
      .padStart(2, "0");
  return `#${ch(r)}${ch(g)}${ch(b)}`;
}

export function rgb01ToRgba([r, g, b], alpha) {
  return `rgba(${Math.round(clamp(r, 0, 1) * 255)}, ${Math.round(clamp(g, 0, 1) * 255)}, ${Math.round(clamp(b, 0, 1) * 255)}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

export function hexToRgb255(hex) {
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
export function buildPaletteFromHsl(hue, rawSat = 0.65) {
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

export function resolveConfiguredPalette(settings, extractedPalette) {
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

export function lerpVec3(out, from, to, t) {
  const k = clamp(t, 0, 1);
  out[0] = from[0] + (to[0] - from[0]) * k;
  out[1] = from[1] + (to[1] - from[1]) * k;
  out[2] = from[2] + (to[2] - from[2]) * k;
  return out;
}

/**
 * 修正酷狗/宿主封面 URL 的 `{size}` 模板。
 */
export function normalizeCoverUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  return raw.replace(/\{size\}/g, "240");
}

/**
 * 从图片像素（RGBA Uint8ClampedArray）按色彩权重桶提取最具氛围感的主色（跳过纯黑/纯白/极低饱和噪点）。
 */
export function extractDominantHslFromPixels(pixels) {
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
export function extractPaletteFromCoverUrl(url, signal) {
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

export function buildPaletteFromHexAccent(hex) {
  const rgb = hexToRgb255(hex);
  if (!rgb) return ORIGINAL_AMBER_PALETTE;
  const { h, s } = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  if (s < 0.08) return ORIGINAL_AMBER_PALETTE;
  return buildPaletteFromHsl(h, s);
}
