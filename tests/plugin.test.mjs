import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  ORIGINAL_AMBER_PALETTE,
  buildPaletteFromHsl,
  extractDominantHslFromPixels,
  normalizeCoverUrl,
  resolveConfiguredPalette,
} from "../src/palette.js";
import { createAudioMotionEngine } from "../src/audio-engine.js";
import {
  evaluateLyricVisualState,
  extractEchoPhrase,
  resolveLyricLineWindowMs,
} from "../src/lyric-engine.js";
import {
  DEFAULT_SKIN_SETTINGS,
  normalizeSkinSettings,
  validateSkinSettings,
} from "../src/settings.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pluginDir = path.join(rootDir, "echo-sonic-ripple");

test("manifest.json satisfies EchoMusic plugin descriptor contract", () => {
  const manifestPath = path.join(pluginDir, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

  assert.equal(manifest.id, "echo-sonic-ripple");
  assert.ok(manifest.name && manifest.name.trim().length > 0);
  assert.match(manifest.version, /^\d+\.\d+\.\d+/);
  assert.equal(manifest.main, "index.js");
  assert.equal(manifest.icon, "icon.svg");
  assert.equal(manifest.capabilities?.lyricsPage, true);
  assert.equal(manifest.capabilities?.audioSpectrum, true);
  assert.ok(manifest.requires?.echoMusicVersion);

  assert.equal(fs.existsSync(path.join(pluginDir, manifest.main)), true);
  assert.equal(fs.existsSync(path.join(pluginDir, manifest.icon)), true);
});

test("bundled echo-sonic-ripple/index.js is a self-contained ESM with zero relative imports", () => {
  const code = fs.readFileSync(path.join(pluginDir, "index.js"), "utf8");
  assert.equal(
    /^\s*import\s+[\s\S]*?from\s+["']\.\/[^"']+["']/m.test(code),
    false,
    "Blob-loaded EchoMusic plugins must not contain relative imports",
  );
  assert.match(code, /export\s+async\s+function\s+activate/);
  assert.match(code, /export\s+function\s+deactivate/);
});

test("bundled plugin activates cleanly against EchoMusic host ctx contract", async () => {
  const mod = await import(pathToFileURL(path.join(pluginDir, "index.js")).href);
  assert.equal(typeof mod.activate, "function");
  assert.equal(typeof mod.deactivate, "function");

  const injectedCss = [];
  const registeredSkins = [];

  const mockCtx = {
    vue: {
      defineComponent: (def) => def,
      defineAsyncComponent: (loader) => loader,
      h: () => null,
      ref: (v) => ({ value: v }),
      reactive: (v) => v,
      computed: (fn) => ({ get value() { return fn(); } }),
      watch: () => {},
      onMounted: () => {},
      onUnmounted: () => {},
    },
    css: {
      inject: (css, opts) => injectedCss.push({ css, opts }),
    },
    ui: {
      components: {
        LyricPlayerControls: async () => ({}),
        BarrageControls: async () => ({}),
        Button: async () => ({}),
        Slider: async () => ({}),
        Switch: async () => ({}),
        Select: async () => ({}),
      },
      lyricsPage: {
        register: (entry) => {
          registeredSkins.push(entry);
          return () => {};
        },
        useSkin: () => ({
          settings: { value: { ...DEFAULT_SKIN_SETTINGS } },
          patch: () => ({ ok: true }),
          reset: () => {},
        }),
        openSkins: () => {},
      },
    },
  };

  await mod.activate(mockCtx);
  assert.equal(injectedCss.length, 2);
  assert.equal(registeredSkins.length, 1);

  const skin = registeredSkins[0];
  assert.equal(skin.id, "sonic-ripple");
  assert.equal(skin.title, "声波回响");
  assert.equal(skin.titlebar, "host");
  assert.equal(skin.tools, "host");
  assert.ok(skin.preview.startsWith("data:image/svg+xml;utf8,"));
  assert.equal(typeof skin.component, "object");
  assert.equal(typeof skin.settings?.component, "object");
  assert.equal(skin.settings.validate(skin.settings.defaults), true);

  // Verify both skin component setup() and settings component setup() render cleanly
  // in normal host mode AND in read-only wallpaper mode without throwing!
  const mockPageNormal = {
    state: {
      value: {
        track: { id: "t1", hash: "abc", name: "爱河 (DJ版)", artist: "蒋雪儿Snow.J", coverUrl: "" },
        isPlaying: true,
        currentTime: 5.8,
        view: { wallpaper: false, clearBackground: false, frame: { fps: 0, frozen: false } },
        lyrics: {
          lines: [{ time: 5.0, text: "你要远走", translated: "You are leaving", characters: [] }],
          currentIndex: 0,
          wantTranslation: true,
          wantRomanization: false,
        },
      },
    },
    panels: { open: () => {}, close: () => {} },
    barrage: { enabled: false, send: () => {} },
    lyrics: { getTimelineMs: () => 5800 },
  };
  const normalRender = skin.component.setup({ page: mockPageNormal });
  assert.equal(typeof normalRender, "function");
  normalRender();

  const mockPageWallpaper = {
    ...mockPageNormal,
    state: {
      value: {
        ...mockPageNormal.state.value,
        view: { wallpaper: true, clearBackground: true, frame: { fps: 30, frozen: true } },
      },
    },
  };
  const wpRender = skin.component.setup({ page: mockPageWallpaper });
  assert.equal(typeof wpRender, "function");
  wpRender();

  const settingsRender = skin.settings.component.setup();
  assert.equal(typeof settingsRender, "function");
  settingsRender();

  mod.deactivate();
});

test("skin settings normalization and validation guard all bounds", () => {
  assert.equal(validateSkinSettings(DEFAULT_SKIN_SETTINGS), true);

  const clamped = normalizeSkinSettings({
    colorMode: "nonexistent",
    customHue: 999,
    waveSpeed: -20,
    fontSize: 500,
    echoOpacity: -5,
    echoMode: "bad",
  });
  assert.equal(clamped.colorMode, "cover");
  assert.equal(clamped.customHue, 360);
  assert.equal(clamped.waveSpeed, 30);
  assert.equal(clamped.fontSize, 84);
  assert.equal(clamped.echoOpacity, 0);
  assert.equal(clamped.echoMode, "prefix");
  assert.equal(validateSkinSettings(clamped), true);

  const invalid = validateSkinSettings({ ...DEFAULT_SKIN_SETTINGS, fontSize: 12 });
  assert.equal(typeof invalid, "object");
  assert.ok(Array.isArray(invalid.errors) && invalid.errors.length > 0);
});

test("palette preserves reference left-dark to right-bright luminance curve across all hues", () => {
  const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  assert.ok(luma(ORIGINAL_AMBER_PALETTE.left) < luma(ORIGINAL_AMBER_PALETTE.mid));
  assert.ok(luma(ORIGINAL_AMBER_PALETTE.mid) < luma(ORIGINAL_AMBER_PALETTE.right));

  for (let hue = 0; hue < 360; hue += 30) {
    const pal = buildPaletteFromHsl(hue, 0.7);
    assert.ok(
      luma(pal.left) < luma(pal.mid) && luma(pal.mid) < luma(pal.right),
      `Luminance gradient broken at hue=${hue}`,
    );
    assert.match(pal.lyricHex, /^#[0-9a-f]{6}$/);
  }

  // Test cover dominant color extraction on pure blue pixels
  const bluePixels = new Uint8ClampedArray(16 * 16 * 4);
  for (let i = 0; i < bluePixels.length; i += 4) {
    bluePixels[i] = 30;
    bluePixels[i + 1] = 110;
    bluePixels[i + 2] = 220;
    bluePixels[i + 3] = 255;
  }
  const dom = extractDominantHslFromPixels(bluePixels);
  assert.ok(dom && dom.h > 200 && dom.h < 230 && !dom.isNeutral);

  // Cover URL {size} replacement
  assert.equal(
    normalizeCoverUrl("https://img.example.com/{size}/cover.jpg"),
    "https://img.example.com/240/cover.jpg",
  );
  assert.equal(
    resolveConfiguredPalette({ colorMode: "amber" }, buildPaletteFromHsl(210, 0.7)),
    ORIGINAL_AMBER_PALETTE,
  );
});

test("audio motion engine advances monotonically and accelerates on bass beats", () => {
  const engine = createAudioMotionEngine();
  let prevPhase = -1;

  // Idle baseline
  let idleDelta = 0;
  for (let i = 0; i < 30; i++) {
    const m = engine.step(1 / 60, { isPlaying: true, audioReactive: true });
    assert.ok(Number.isFinite(m.wavePhase) && m.wavePhase >= prevPhase);
    if (prevPhase >= 0) idleDelta += m.wavePhase - prevPhase;
    prevPhase = m.wavePhase;
  }

  // Feed strong kick-drum bass spike
  const bassBins = Array.from({ length: 64 }, (_, i) => (i < 10 ? 0.92 : 0.18));
  let beatDelta = 0;
  let maxPulse = 0;
  const now = performance.now();
  for (let i = 0; i < 30; i++) {
    engine.pushSpectrumFrame(
      { source: "player", state: "playing", bins: bassBins, rms: 0.75, peak: 0.95 },
      now + i * 16,
    );
    const m = engine.step(1 / 60, {
      isPlaying: true,
      audioReactive: true,
      audioSensitivity: 100,
    });
    assert.ok(m.wavePhase >= prevPhase);
    beatDelta += m.wavePhase - prevPhase;
    maxPulse = Math.max(maxPulse, m.pulse);
    prevPhase = m.wavePhase;
  }

  assert.ok(beatDelta > idleDelta * 1.15, "Live bass should accelerate ripple propagation");
  assert.ok(maxPulse > 0.2, "Bass onset should trigger beat pulse");
});

test("lyric engine replicates entry blur-contraction, echo prefix, and breathing gaps", () => {
  assert.equal(extractEchoPhrase("难道分手就不能做朋友", "prefix"), "难道分手");
  assert.equal(extractEchoPhrase("为什么", "prefix"), "为什么");
  assert.equal(extractEchoPhrase("你要远走", "prefix"), "你");
  assert.equal(extractEchoPhrase("也会带来折磨", "prefix"), "也会");
  assert.equal(extractEchoPhrase("Take me back to the night we met", "prefix"), "Take me");
  assert.equal(extractEchoPhrase("你要远走", "off"), "");
  assert.equal(extractEchoPhrase("你要远走", "full"), "你要远走");

  const t0 = evaluateLyricVisualState({
    text: "你要远走",
    elapsedMs: 60,
    lineDurationMs: 1950,
    gapAfterMs: 600,
  });
  const tMid = evaluateLyricVisualState({
    text: "你要远走",
    elapsedMs: 360,
    lineDurationMs: 1950,
    gapAfterMs: 600,
  });
  const tCrisp = evaluateLyricVisualState({
    text: "你要远走",
    elapsedMs: 950,
    lineDurationMs: 1950,
    gapAfterMs: 600,
  });
  const tGap = evaluateLyricVisualState({
    text: "你要远走",
    elapsedMs: 2100,
    lineDurationMs: 1950,
    gapAfterMs: 600,
  });

  assert.ok(t0.fgLetterSpacingEm > tMid.fgLetterSpacingEm);
  assert.ok(tMid.fgLetterSpacingEm > tCrisp.fgLetterSpacingEm);
  assert.ok(t0.fgBlurPx > tMid.fgBlurPx && tCrisp.fgBlurPx === 0);
  assert.equal(tCrisp.fgOpacity, 1);
  assert.equal(tGap.visible, false);

  const reduced = evaluateLyricVisualState({
    text: "你要远走",
    elapsedMs: 200,
    lineDurationMs: 1950,
    gapAfterMs: 600,
    reducedMotion: true,
  });
  assert.equal(reduced.fgBlurPx, 0);
  assert.equal(reduced.fgLetterSpacingEm, 0.06);

  const win = resolveLyricLineWindowMs(
    [
      {
        time: 5.0,
        text: "你要远走",
        characters: [{ text: "你要远走", startTime: 5000, endTime: 6950 }],
      },
      {
        time: 7.55,
        text: "难道这就是你分手的借口",
        characters: [{ text: "难道这就是你分手的借口", startTime: 7550, endTime: 10650 }],
      },
    ],
    0,
  );
  assert.equal(win.startMs, 5000);
  assert.equal(win.endMs, 6950);
  assert.equal(win.gapAfterMs, 600);
});
