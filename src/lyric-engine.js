/**
 * 1:1 歌词编排引擎（前景宽字距模糊收拢 + 背后超大深色虚化重影 + 柔化退场）
 *
 * 严格匹配原视频 kymograph 实测曲线：
 * - 入场 860ms：宽字距 + 高斯模糊 + 轻微水平拉伸，以 1-(1-p)^3.6 曲线向中心收拢变清晰
 * - 停留期：清晰宋体居中展示，保持极简呼吸感
 * - 退场 420ms：水平不动，轻柔模糊化并平滑淡出，留出电影级句间留白
 * - 背后大字重影：约 2.55x 字号，取开篇核心短语（自动保证宽度落于主歌词内侧），深色乘底虚化
 */

import { clamp } from "./palette.js";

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
export function extractEchoPhrase(rawText, mode = "prefix") {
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
export function resolveLyricLineWindowMs(lines, index) {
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
export function evaluateLyricVisualState({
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
