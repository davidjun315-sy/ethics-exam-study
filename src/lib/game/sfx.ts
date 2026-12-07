"use client";

/**
 * 배틀 효과음 (브라우저 Web Audio 로 그때그때 합성: 소리 파일 · 외부 요청 없음).
 * - 브라우저는 사용자가 한 번 누르기 전엔 소리를 막으므로, 첫 누르기에 소리 장치를 깨운다
 * - 끄기/켜기는 이 브라우저에 저장 (ees:sfx = off). 기본은 켜짐
 */
export type Sfx =
  | "swing"
  | "hit"
  | "crit"
  | "skill"
  | "multi"
  | "enemy"
  | "smash"
  | "shield"
  | "heal"
  | "guard"
  | "focus"
  | "boss"
  | "phase"
  | "drain"
  | "ko"
  | "victory"
  | "defeat"
  | "step";

const KEY = "ees:sfx";
export const SFX_EVENT = "ethos:sfx-toggle";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let unlockBound = false;

export function sfxEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}
export function setSfxEnabled(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "off");
  } catch {
    /* 저장 못 해도 이번 화면에서는 적용 */
  }
  if (on) ensure();
  window.dispatchEvent(new CustomEvent(SFX_EVENT, { detail: on }));
}

function ensure(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    try {
      ctx = new AC();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = 0.32;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

/** 첫 누르기에 소리 장치를 깨움 (배틀 화면이 열릴 때 한 번 부르면 됨) */
export function primeSfx() {
  if (typeof window === "undefined" || unlockBound) return;
  unlockBound = true;
  const wake = () => {
    if (sfxEnabled()) ensure();
  };
  window.addEventListener("pointerdown", wake, { passive: true });
  window.addEventListener("keydown", wake);
}

// ---------------------------------------------------------------------
// 합성 재료
// ---------------------------------------------------------------------
function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}
function tone(c: AudioContext, t: number, o: { type?: OscillatorType; f: number; f2?: number; dur: number; vol: number; attack?: number }) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.f, t);
  if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
  env(g, t, o.vol, o.attack ?? 0.005, o.dur);
  osc.connect(g).connect(master!);
  osc.start(t);
  osc.stop(t + (o.attack ?? 0.005) + o.dur + 0.05);
}
function noise(c: AudioContext, t: number, o: { dur: number; vol: number; type?: BiquadFilterType; f: number; f2?: number; q?: number; attack?: number }) {
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const flt = c.createBiquadFilter();
  flt.type = o.type ?? "bandpass";
  flt.frequency.setValueAtTime(o.f, t);
  if (o.f2) flt.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
  flt.Q.value = o.q ?? 1;
  const g = c.createGain();
  env(g, t, o.vol, o.attack ?? 0.004, o.dur);
  src.connect(flt).connect(g).connect(master!);
  src.start(t, Math.random() * 0.5);
  src.stop(t + (o.attack ?? 0.004) + o.dur + 0.05);
}
const notes = (c: AudioContext, t: number, fs: number[], gap: number, o: { type?: OscillatorType; dur: number; vol: number }) => fs.forEach((f, i) => tone(c, t + i * gap, { ...o, f }));

// ---------------------------------------------------------------------
// 소리
// ---------------------------------------------------------------------
const RECIPES: Record<Sfx, (c: AudioContext, t: number, power: number) => void> = {
  // 휘두름
  swing: (c, t) => noise(c, t, { dur: 0.16, vol: 0.55, type: "bandpass", f: 900, f2: 3200, q: 0.8 }),
  // 맞음: 짧은 타격 + 낮은 쿵
  hit: (c, t, p) => {
    noise(c, t, { dur: 0.09, vol: 0.55 + p * 0.3, type: "lowpass", f: 2600, f2: 600 });
    tone(c, t, { type: "sine", f: 150, f2: 55, dur: 0.16, vol: 0.7 });
  },
  // 치명 · 빠른 일격: 타격 + 쨍
  crit: (c, t) => {
    RECIPES.hit(c, t, 1);
    tone(c, t + 0.01, { type: "triangle", f: 1760, f2: 1320, dur: 0.22, vol: 0.18 });
    tone(c, t + 0.01, { type: "square", f: 2640, f2: 2200, dur: 0.12, vol: 0.05 });
  },
  // 필살기: 모이는 소리 → 폭발
  skill: (c, t) => {
    // 터지기 0.4초 전부터 모이는 소리 (그만큼 앞서 부른 경우만)
    if (t - 0.42 > c.currentTime) {
      tone(c, t - 0.42, { type: "sawtooth", f: 180, f2: 720, dur: 0.4, vol: 0.08, attack: 0.3 });
      noise(c, t - 0.4, { dur: 0.38, vol: 0.12, type: "bandpass", f: 500, f2: 4000, q: 2, attack: 0.3 });
    }
    noise(c, t, { dur: 0.45, vol: 0.8, type: "lowpass", f: 3000, f2: 200 });
    tone(c, t, { type: "sine", f: 110, f2: 38, dur: 0.5, vol: 0.9 });
    notes(c, t + 0.02, [1046, 1318, 1568], 0.05, { type: "triangle", dur: 0.25, vol: 0.07 });
  },
  // 연타
  multi: (c, t) => [0, 0.17, 0.34].forEach((d, i) => RECIPES.hit(c, t + d, 0.4 + i * 0.2)),
  // 적의 공격 (아군이 맞음)
  enemy: (c, t) => {
    noise(c, t, { dur: 0.14, vol: 0.6, type: "lowpass", f: 1400, f2: 300 });
    tone(c, t, { type: "square", f: 95, f2: 45, dur: 0.2, vol: 0.22 });
  },
  // 보스 패턴 강타
  smash: (c, t) => {
    noise(c, t, { dur: 0.5, vol: 0.9, type: "lowpass", f: 1800, f2: 120 });
    tone(c, t, { type: "sine", f: 80, f2: 30, dur: 0.6, vol: 1 });
    tone(c, t, { type: "sawtooth", f: 60, f2: 40, dur: 0.35, vol: 0.12 });
  },
  // 막음: 금속성 쨍
  shield: (c, t) => {
    tone(c, t, { type: "triangle", f: 820, dur: 0.35, vol: 0.25 });
    tone(c, t, { type: "triangle", f: 1235, dur: 0.28, vol: 0.16 });
    noise(c, t, { dur: 0.05, vol: 0.3, type: "highpass", f: 3000 });
  },
  // 회복: 올라가는 화음
  heal: (c, t) => notes(c, t, [523, 659, 784, 1046], 0.07, { type: "sine", dur: 0.35, vol: 0.26 }),
  // 보호막: 웅 + 반짝
  guard: (c, t) => {
    tone(c, t, { type: "sine", f: 330, f2: 440, dur: 0.4, vol: 0.18, attack: 0.05 });
    tone(c, t + 0.05, { type: "triangle", f: 1320, dur: 0.25, vol: 0.07 });
  },
  // 사유력 · 유물: 맑은 방울
  focus: (c, t) => {
    tone(c, t, { type: "sine", f: 1568, dur: 0.18, vol: 0.1 });
    tone(c, t + 0.06, { type: "sine", f: 2093, dur: 0.22, vol: 0.08 });
  },
  // 보스 행동 (방벽 · 회복 등)
  boss: (c, t) => {
    tone(c, t, { type: "sawtooth", f: 110, f2: 98, dur: 0.6, vol: 0.12, attack: 0.08 });
    tone(c, t, { type: "sine", f: 55, dur: 0.7, vol: 0.4, attack: 0.05 });
  },
  // 단계 변화 · 폭주: 낮은 뿔피리
  phase: (c, t) => {
    [0, 0.28].forEach((d) => {
      tone(c, t + d, { type: "sawtooth", f: 98, f2: 92, dur: 0.32, vol: 0.14, attack: 0.04 });
      tone(c, t + d, { type: "sawtooth", f: 147, f2: 139, dur: 0.32, vol: 0.09, attack: 0.04 });
    });
    noise(c, t, { dur: 0.6, vol: 0.18, type: "lowpass", f: 400 });
  },
  // 사유력 흡수 · 봉인: 내려가는 소리
  drain: (c, t) => tone(c, t, { type: "triangle", f: 880, f2: 220, dur: 0.45, vol: 0.14 }),
  // 쓰러짐
  ko: (c, t) => {
    tone(c, t, { type: "sine", f: 200, f2: 50, dur: 0.45, vol: 0.6 });
    noise(c, t, { dur: 0.25, vol: 0.3, type: "lowpass", f: 800, f2: 100 });
  },
  // 승리 · 층 돌파: 팡파르
  victory: (c, t) => {
    notes(c, t, [523, 659, 784], 0.11, { type: "square", dur: 0.14, vol: 0.1 });
    tone(c, t + 0.34, { type: "square", f: 1046, dur: 0.5, vol: 0.12 });
    notes(c, t + 0.34, [523, 659, 784], 0, { type: "triangle", dur: 0.55, vol: 0.12 });
  },
  // 패배
  defeat: (c, t) => notes(c, t, [392, 349, 311, 262], 0.18, { type: "triangle", dur: 0.3, vol: 0.22 }),
  // 다음 층으로 걸음
  step: (c, t) => [0, 0.18, 0.36].forEach((d) => noise(c, t + d, { dur: 0.05, vol: 0.18, type: "lowpass", f: 500 })),
};

/** 소리 내기 (delayMs 뒤 · power 0~1 = 세기). 꺼져 있거나 소리 장치를 못 쓰면 조용히 넘어감 */
export function playSfx(name: Sfx, delayMs = 0, power = 0.5) {
  if (typeof window === "undefined" || !sfxEnabled()) return;
  const c = ensure();
  if (!c || !master || c.state !== "running") return;
  try {
    RECIPES[name](c, c.currentTime + delayMs / 1000 + 0.01, Math.max(0, Math.min(1, power)));
  } catch {
    /* 효과음 실패는 무시 */
  }
}
