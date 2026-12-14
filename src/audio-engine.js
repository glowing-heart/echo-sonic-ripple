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

import { clamp } from "./palette.js";

export function createAudioMotionEngine() {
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
