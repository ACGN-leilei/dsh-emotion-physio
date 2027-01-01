/**
 * 情感模拟模块 — Plutchik 8 情感族 + PAD (valence/arousal/dominance)
 * 零依赖 ESM。
 *
 * - feed(type, opts): 事件驱动情感注入（type 经 EVENT_MAP 自动映射到情感族）
 * - tick(dtSec, modulation): 时间衰减 + 生理调制（arousalBias/intensityScale/valenceBias/volatility）
 * - getDominant(modulation): 当前主导情感与表达提示
 */

export const FAMILIES = ['joy', 'trust', 'fear', 'surprise', 'sadness', 'disgust', 'anger', 'anticipation'];

export const FAMILY_DEFAULTS = {
  joy:          { valence:  0.8, arousal: 0.6, dominance: 0.6 },
  trust:        { valence:  0.7, arousal: 0.3, dominance: 0.5 },
  fear:         { valence: -0.7, arousal: 0.9, dominance: 0.3 },
  surprise:     { valence:  0.1, arousal: 0.9, dominance: 0.2 },
  sadness:      { valence: -0.8, arousal: 0.2, dominance: 0.2 },
  disgust:      { valence: -0.8, arousal: 0.5, dominance: 0.7 },
  anger:        { valence: -0.6, arousal: 0.8, dominance: 0.9 },
  anticipation: { valence:  0.4, arousal: 0.7, dominance: 0.4 },
};

export const EVENT_MAP = {
  praise: 'joy', success: 'joy', compliment: 'joy', win: 'joy',
  help: 'trust', bond: 'trust', promise: 'trust',
  threat: 'fear', error: 'fear', danger: 'fear',
  news: 'surprise', novelty: 'surprise', reveal: 'surprise',
  loss: 'sadness', rejection: 'sadness', farewell: 'sadness',
  insult: 'disgust', wrong: 'disgust', rot: 'disgust',
  challenge: 'anger', obstacle: 'anger', provocation: 'anger',
  goal: 'anticipation', plan: 'anticipation', hope: 'anticipation',
};

export const EXPRESSION = {
  joy:          { hint: '语气明快、能量高', emoji: '😄' },
  trust:        { hint: '平和、可靠', emoji: '🤝' },
  fear:         { hint: '谨慎、警惕', emoji: '😨' },
  surprise:     { hint: '反应快、带感叹', emoji: '😮' },
  sadness:      { hint: '语速慢、能量低', emoji: '😢' },
  disgust:      { hint: '嫌弃、皱眉', emoji: '🤢' },
  anger:        { hint: '尖锐、对抗', emoji: '😠' },
  anticipation: { hint: '期待、筹划下一步', emoji: '🤔' },
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class EmotionModule {
  constructor(opts = {}) {
    const moodN = Number(opts.mood);
    this.mood = Number.isFinite(moodN) ? clamp(moodN, -1, 1) : 0;         // 基线 valence [-1,1]
    const tauN = Number(opts.decayTauSec);
    this.decayTauSec = Number.isFinite(tauN) && tauN >= 60 ? tauN : 1800; // 衰减时间常数（秒）
    this.active = [];                            // {family,intensity,valence,ageSec}
  }

  /** 事件注入：同族合并（强度叠加、上限 1），mood 随之漂移。 */
  feed(type, opts = {}) {
    const family = EVENT_MAP[type] ?? 'surprise';
    const d = FAMILY_DEFAULTS[family];
    const intensity = clamp(opts.intensity ?? 0.7, 0, 1);
    const valence = opts.valence ?? d.valence;
    const existing = this.active.find(e => e.family === family);
    if (existing) {
      existing.intensity = clamp(existing.intensity + intensity * 0.5, 0, 1);
      existing.valence = (existing.valence + valence) / 2;
      existing.ageSec = 0;
    } else {
      this.active.push({ family, intensity, valence, ageSec: 0 });
    }
    this.mood = clamp(this.mood + valence * intensity * 0.12, -1, 1);
    return this.getDominant();
  }

  /** 时间演化：情感指数衰减，mood 回归中性，应用生理调制。 */
  tick(dtSec, modulation = {}) {
    const k = Math.exp(-dtSec / this.decayTauSec);
    for (const e of this.active) { e.ageSec += dtSec; e.intensity *= k; }
    this.active = this.active.filter(e => e.intensity > 0.05);
    this.mood *= Math.exp(-dtSec / (this.decayTauSec * 4));
    const vol = modulation.volatility ?? 0;
    if (vol > 0) for (const e of this.active) e.valence *= 1 - vol * 0.4; // 高波动把效价拉负（易怒）
    return this.getDominant(modulation);
  }

  /** 当前主导情感：强度最高者胜出；生理调制调整强度/效价。 */
  getDominant(modulation = {}) {
    if (this.active.length === 0) {
      return { family: null, intensity: 0, valence: +this.mood.toFixed(3), hint: '中性', emoji: '😐', mood: +this.mood.toFixed(3), blended: [] };
    }
    let best = this.active[0];
    for (const e of this.active) if (e.intensity > best.intensity) best = e;
    let intensity = best.intensity;
    if (modulation.arousalBias) intensity = clamp(intensity * (1 + modulation.arousalBias), 0, 1);
    if (modulation.intensityScale != null) intensity = clamp(intensity * modulation.intensityScale, 0, 1);
    const valence = clamp(best.valence - (modulation.valenceBias ?? 0), -1, 1);
    const expr = EXPRESSION[best.family];
    return {
      family: best.family,
      intensity: +intensity.toFixed(3),
      valence: +valence.toFixed(3),
      hint: expr.hint,
      emoji: expr.emoji,
      mood: +this.mood.toFixed(3),
      blended: this.active.map(e => e.family),
    };
  }

  snapshot() {
    return {
      mood: +this.mood.toFixed(3),
      active: this.active.map(e => ({ family: e.family, intensity: +e.intensity.toFixed(3), ageSec: Math.round(e.ageSec) })),
    };
  }
}
