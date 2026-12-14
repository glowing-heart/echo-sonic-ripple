import {
  ORIGINAL_AMBER_PALETTE,
  lerpVec3,
  resolveConfiguredPalette,
} from "../src/palette.js";
import { createAudioMotionEngine } from "../src/audio-engine.js";
import { createRippleRenderer } from "../src/ripple-renderer.js";
import {
  evaluateLyricVisualState,
  resolveLyricLineWindowMs,
} from "../src/lyric-engine.js";
import { DEFAULT_SKIN_SETTINGS, normalizeSkinSettings } from "../src/settings.js";

/**
 * 原视频《爱河》DJ版 / 蒋雪儿Snow.J 精确时间轴歌词（用于 1:1 视觉与节拍复现校验）
 */
const REFERENCE_LYRICS = [
  { time: 0.35, end: 2.9, text: "难道分手就不能做朋友" },
  { time: 3.05, end: 4.95, text: "为什么" },
  { time: 5.0, end: 6.95, text: "你要远走" },
  { time: 7.55, end: 10.65, text: "难道这就是你分手的借口" },
  { time: 10.95, end: 13.75, text: "如果让你重新来过" },
  { time: 14.0, end: 16.95, text: "你会不会爱我" },
  { time: 17.65, end: 20.85, text: "爱情让人拥有快乐" },
  { time: 21.6, end: 24.4, text: "也会带来折磨" },
].map((item) => ({
  time: item.time,
  text: item.text,
  characters: [
    {
      text: item.text,
      startTime: Math.round(item.time * 1000),
      endTime: Math.round(item.end * 1000),
      highlighted: false,
    },
  ],
}));

const TOTAL_DURATION_SEC = 24.5;

const params = new URLSearchParams(window.location.search);
const isClean = params.get("clean") === "1";
const isSnap = params.get("snap") === "1";
const fixedTimeSec = params.has("t") ? Number(params.get("t")) : null;
const initialColorMode = params.get("mode") || "amber";
const initialPhase = params.has("phase") ? Number(params.get("phase")) : null;

const settings = normalizeSkinSettings({
  ...DEFAULT_SKIN_SETTINGS,
  colorMode: initialColorMode,
});

const skinEl = document.getElementById("skin");
const canvas = document.getElementById("rippleCanvas");
const hud = document.getElementById("hud");
const hudBadge = document.getElementById("hudBadge");
const trackMeta = document.getElementById("trackMeta");
const playBtn = document.getElementById("playBtn");
const beatBtn = document.getElementById("beatBtn");
const fileInput = document.getElementById("fileInput");
const scrub = document.getElementById("scrub");
const timeLabel = document.getElementById("timeLabel");
const colorModeSel = document.getElementById("colorMode");
const hueSlider = document.getElementById("hueSlider");
const rippleSlider = document.getElementById("rippleSlider");
const sensSlider = document.getElementById("sensSlider");
const echoModeSel = document.getElementById("echoMode");

const activeEls = {
  layer: document.getElementById("activeLayer"),
  echo: document.getElementById("activeEcho"),
  fg: document.getElementById("activeFg"),
  sub: document.getElementById("activeSub"),
};
const exitingEls = {
  layer: document.getElementById("exitingLayer"),
  echo: document.getElementById("exitingEcho"),
  fg: document.getElementById("exitingFg"),
  sub: document.getElementById("exitingSub"),
};

colorModeSel.value = settings.colorMode;
if (isClean) {
  hud.classList.add("is-hidden");
  hudBadge.classList.add("is-hidden");
}

const renderer = createRippleRenderer(canvas);
const audioEngine = createAudioMotionEngine();

hudBadge.textContent = `${renderer.backend.toUpperCase()} · 按 H 隐藏/显示控制栏`;

function syncSize() {
  renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
}
syncSize();
window.addEventListener("resize", syncSize);

// 实时颜色状态
const liveColors = {
  left: [...ORIGINAL_AMBER_PALETTE.left],
  mid: [...ORIGINAL_AMBER_PALETTE.mid],
  right: [...ORIGINAL_AMBER_PALETTE.right],
  caustic: [...ORIGINAL_AMBER_PALETTE.caustic],
};

function applyPaletteCss(pal) {
  skinEl.style.setProperty("--esr-font-size", `clamp(26px, min(${settings.fontSize}px, 6.2vw), ${settings.fontSize}px)`);
  skinEl.style.setProperty("--esr-lyric-color", pal.lyricHex);
  skinEl.style.setProperty("--esr-lyric-glow", pal.lyricGlow);
  skinEl.style.setProperty("--esr-lyric-shadow", pal.lyricStrokeShadow);
  skinEl.style.setProperty("--esr-echo-color", pal.echoRgba);
  skinEl.style.setProperty("--esr-sub-color", pal.subLyricRgba);
  skinEl.style.setProperty("--esr-meta-color", pal.metaRgba);
}

const initPal = resolveConfiguredPalette(settings, null);
liveColors.left = [...initPal.left];
liveColors.mid = [...initPal.mid];
liveColors.right = [...initPal.right];
liveColors.caustic = [...initPal.caustic];
applyPaletteCss(initPal);

// 可选：Web Audio 128 BPM DJ 合成鼓点 / 本地音频实时 FFT 频谱输入
let audioCtx = null;
let analyser = null;
let mediaEl = null;
let synthTimer = null;
let synthOn = false;
const freqBuf = new Uint8Array(128);

function ensureAudioAnalyser() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.72;
    analyser.connect(audioCtx.destination);
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
}

function triggerKick() {
  if (!audioCtx || !analyser) return;
  const t = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(145, t);
  osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
  gain.gain.setValueAtTime(0.55, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
  osc.connect(gain);
  gain.connect(analyser);
  osc.start(t);
  osc.stop(t + 0.36);
}

beatBtn.addEventListener("click", () => {
  ensureAudioAnalyser();
  synthOn = !synthOn;
  if (synthOn) {
    triggerKick();
    synthTimer = setInterval(triggerKick, Math.round((60 / 128) * 1000));
    beatBtn.textContent = "关闭 DJ 鼓点音频";
  } else {
    if (synthTimer) clearInterval(synthTimer);
    synthTimer = null;
    beatBtn.textContent = "开启 DJ 鼓点音频";
  }
});

fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  ensureAudioAnalyser();
  if (synthTimer) {
    clearInterval(synthTimer);
    synthTimer = null;
    synthOn = false;
    beatBtn.textContent = "开启 DJ 鼓点音频";
  }
  if (mediaEl) {
    mediaEl.pause();
    mediaEl.remove();
  }
  mediaEl = document.createElement("audio");
  mediaEl.src = URL.createObjectURL(file);
  mediaEl.loop = true;
  const src = audioCtx.createMediaElementSource(mediaEl);
  src.connect(analyser);
  mediaEl.play();
  isPlaying = true;
  playBtn.textContent = "暂停";
  trackMeta.textContent = file.name.replace(/\.[^.]+$/, "");
});

// 时间线与歌词播放状态
let isPlaying = fixedTimeSec === null;
let currentSec = fixedTimeSec !== null && Number.isFinite(fixedTimeSec) ? fixedTimeSec : 0;
let lastLineIndex = -1;
let exitingText = "";
let exitingStartSec = 0;

playBtn.textContent = isPlaying ? "暂停" : "播放";
playBtn.addEventListener("click", () => {
  isPlaying = !isPlaying;
  playBtn.textContent = isPlaying ? "暂停" : "播放";
  if (mediaEl) {
    if (isPlaying) mediaEl.play();
    else mediaEl.pause();
  }
});

scrub.addEventListener("input", () => {
  currentSec = Number(scrub.value);
  if (mediaEl && Number.isFinite(mediaEl.duration)) {
    mediaEl.currentTime = Math.min(mediaEl.duration, currentSec);
  }
  lastLineIndex = -1;
  exitingText = "";
});

colorModeSel.addEventListener("change", () => {
  settings.colorMode = colorModeSel.value;
  hueSlider.style.display = settings.colorMode === "custom" ? "inline-block" : "none";
  applyPaletteCss(resolveConfiguredPalette(settings, null));
});

hueSlider.addEventListener("input", () => {
  settings.customHue = Number(hueSlider.value);
  applyPaletteCss(resolveConfiguredPalette(settings, null));
});

rippleSlider.addEventListener("input", () => {
  settings.rippleIntensity = Number(rippleSlider.value);
});

sensSlider.addEventListener("input", () => {
  settings.audioSensitivity = Number(sensSlider.value);
});

echoModeSel.addEventListener("change", () => {
  settings.echoMode = echoModeSel.value;
});

window.addEventListener("keydown", (e) => {
  if (e.key === "h" || e.key === "H") {
    hud.classList.toggle("is-hidden");
    hudBadge.classList.toggle("is-hidden");
  } else if (e.code === "Space") {
    e.preventDefault();
    playBtn.click();
  }
});

function findActiveIndex(timeMs) {
  let idx = -1;
  for (let i = 0; i < REFERENCE_LYRICS.length; i++) {
    if (REFERENCE_LYRICS[i].time * 1000 <= timeMs) idx = i;
    else break;
  }
  return idx;
}

function paintLayer(els, text, v) {
  if (!v.visible || !text) {
    els.layer.style.display = "none";
    return;
  }
  els.layer.style.display = "flex";
  if (v.echoText && v.echoOpacity > 0.004) {
    els.echo.style.display = "block";
    els.echo.textContent = v.echoText;
    els.echo.style.opacity = v.echoOpacity.toFixed(3);
    els.echo.style.filter = `blur(${v.echoBlurPx.toFixed(2)}px)`;
    els.echo.style.setProperty("--esr-echo-scale", v.echoScale.toFixed(4));
  } else {
    els.echo.style.display = "none";
  }

  els.fg.textContent = text;
  els.fg.style.opacity = v.fgOpacity.toFixed(3);
  els.fg.style.filter = v.fgBlurPx > 0.08 ? `blur(${v.fgBlurPx.toFixed(2)}px)` : "none";
  els.fg.style.letterSpacing = `${v.fgLetterSpacingEm.toFixed(3)}em`;
  els.fg.style.setProperty("--esr-fg-spacing", `${v.fgLetterSpacingEm.toFixed(3)}em`);
  els.fg.style.transform = `scale(${v.fgScaleX.toFixed(4)}, ${v.fgScaleY.toFixed(4)})`;
  els.sub.style.display = "none";
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, "0");
  return `${String(m).padStart(2, "0")}:${s}`;
}

let lastNow = performance.now();

function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;

  if (analyser && isPlaying) {
    analyser.getByteFrequencyData(freqBuf);
    const bins = Array.from(freqBuf.slice(0, 64), (v) => v / 255);
    const rms = Math.sqrt(bins.reduce((a, b) => a + b * b, 0) / bins.length);
    const peak = Math.max(...bins);
    audioEngine.pushSpectrumFrame(
      { source: "player", state: "playing", bins, rms, peak },
      now,
    );
  }

  if (isPlaying) {
    if (mediaEl && !mediaEl.paused) {
      currentSec = mediaEl.currentTime % TOTAL_DURATION_SEC;
    } else {
      currentSec = (currentSec + dt) % TOTAL_DURATION_SEC;
    }
  }

  scrub.value = currentSec.toFixed(2);
  timeLabel.textContent = formatTime(currentSec);

  const motion = audioEngine.step(dt, {
    isPlaying,
    waveSpeed: settings.waveSpeed,
    audioSensitivity: settings.audioSensitivity,
    audioReactive: settings.audioReactive,
    reducedMotion: false,
  });

  const targetPal = resolveConfiguredPalette(settings, null);
  const lerpRate = fixedTimeSec !== null ? 1 : 1 - Math.exp(-dt * 3.5);
  lerpVec3(liveColors.left, liveColors.left, targetPal.left, lerpRate);
  lerpVec3(liveColors.mid, liveColors.mid, targetPal.mid, lerpRate);
  lerpVec3(liveColors.right, liveColors.right, targetPal.right, lerpRate);
  lerpVec3(liveColors.caustic, liveColors.caustic, targetPal.caustic, lerpRate);

  const renderPhase =
    initialPhase !== null && Number.isFinite(initialPhase)
      ? initialPhase
      : fixedTimeSec !== null
        ? currentSec * 0.92
        : motion.wavePhase;

  renderer.render({
    time: fixedTimeSec !== null ? currentSec : motion.ambientTime,
    wavePhase: renderPhase,
    causticPhase: fixedTimeSec !== null ? currentSec * 1.15 : motion.causticPhase,
    bass: fixedTimeSec !== null ? 0.35 : motion.bass,
    pulse: fixedTimeSec !== null ? 0.25 : motion.pulse,
    spark: fixedTimeSec !== null ? 0.32 : motion.spark,
    rippleIntensity: settings.rippleIntensity / 100,
    causticIntensity: settings.causticIntensity / 100,
    grainIntensity: settings.grainIntensity / 100,
    colorLeft: liveColors.left,
    colorMid: liveColors.mid,
    colorRight: liveColors.right,
    colorCaustic: liveColors.caustic,
    bands: motion.bands,
  });

  // 歌词状态更新
  const timeMs = currentSec * 1000;
  const idx = findActiveIndex(timeMs);
  if (idx !== lastLineIndex) {
    if (lastLineIndex >= 0 && lastLineIndex < REFERENCE_LYRICS.length && fixedTimeSec === null) {
      exitingText = REFERENCE_LYRICS[lastLineIndex].text;
      exitingStartSec = currentSec;
    } else {
      exitingText = "";
    }
    lastLineIndex = idx;
  }

  if (exitingText) {
    const exitMs = Math.max(0, (currentSec - exitingStartSec) * 1000);
    const ev = evaluateLyricVisualState({
      text: exitingText,
      elapsedMs: 1000,
      lineDurationMs: 2500,
      gapAfterMs: 0,
      isExiting: true,
      exitElapsedMs: exitMs,
      echoMode: settings.echoMode,
      echoMaxOpacity: settings.echoOpacity / 100,
    });
    paintLayer(exitingEls, exitingText, ev);
    if (!ev.visible) exitingText = "";
  } else {
    exitingEls.layer.style.display = "none";
  }

  if (idx >= 0) {
    const line = REFERENCE_LYRICS[idx];
    const win = resolveLyricLineWindowMs(REFERENCE_LYRICS, idx);
    const av = evaluateLyricVisualState({
      text: line.text,
      elapsedMs: Math.max(0, timeMs - win.startMs),
      lineDurationMs: Math.max(700, win.endMs - win.startMs),
      gapAfterMs: win.gapAfterMs,
      isExiting: false,
      echoMode: settings.echoMode,
      echoMaxOpacity: settings.echoOpacity / 100,
      beatPulse: fixedTimeSec !== null ? 0 : motion.pulse,
    });
    paintLayer(activeEls, line.text, av);
  } else {
    activeEls.layer.style.display = "none";
  }

  // 片头歌名/歌手（0s..2.9s 与视频一致）
  const showMeta = currentSec < 2.95;
  trackMeta.classList.toggle("is-hidden", !showMeta);

  if (isSnap && fixedTimeSec !== null) {
    let snapImg = document.getElementById("snapBackdrop");
    if (!snapImg) {
      snapImg = document.createElement("img");
      snapImg.id = "snapBackdrop";
      snapImg.className = "esr-canvas";
      canvas.insertAdjacentElement("afterend", snapImg);
      canvas.style.display = "none";
    }
    snapImg.src = canvas.toDataURL("image/png");
  }

  if (fixedTimeSec === null) {
    requestAnimationFrame(frame);
  }
}

requestAnimationFrame(frame);
