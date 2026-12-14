/**
 * EchoMusic 插件入口：声波回响 · 双侧声波同心环歌词页皮肤 (echo-sonic-ripple)
 *
 * 完整接入 EchoMusic 宿主 API：
 * - `ctx.ui.lyricsPage.register(...)`（完整歌词页皮肤 + 换肤预览图 + 专属设置抽屉）
 * - `ctx.audio.spectrum.subscribe(...)`（实时 FFT 音频频谱驱动，支持平滑兜底）
 * - 宿主 `LyricPlayerControls` & `BarrageControls` 复用 + 极简沉浸鼠标自动显隐
 * - 桌面壁纸模式契约（`view.wallpaper` / `view.clearBackground` / `view.frame.fps` / `view.frame.frozen` / `echomusic:wallpaper-mode`）
 */

import {
  ORIGINAL_AMBER_PALETTE,
  buildPaletteFromHexAccent,
  extractPaletteFromCoverUrl,
  lerpVec3,
  normalizeCoverUrl,
  resolveConfiguredPalette,
} from "./palette.js";
import { createAudioMotionEngine } from "./audio-engine.js";
import { createRippleRenderer } from "./ripple-renderer.js";
import {
  evaluateLyricVisualState,
  resolveLyricLineWindowMs,
} from "./lyric-engine.js";
import {
  DEFAULT_SKIN_SETTINGS,
  normalizeSkinSettings,
  validateSkinSettings,
} from "./settings.js";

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
