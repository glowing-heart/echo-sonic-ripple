/**
 * 皮肤设置 Schema、默认值、范围归一化与 EchoMusic 校验器
 */

export const VALID_COLOR_MODES = Object.freeze([
  "cover",
  "amber",
  "crimson",
  "indigo",
  "emerald",
  "violet",
  "gold",
  "custom",
]);

export const VALID_ECHO_MODES = Object.freeze(["prefix", "full", "off"]);

export const DEFAULT_SKIN_SETTINGS = Object.freeze({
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

export function normalizeSkinSettings(raw) {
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
export function validateSkinSettings(values) {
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
