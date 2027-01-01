/**
 * 生理模块 — 疲劳 / 压力 / 睡眠债 / 咖啡因代谢 / 心率与 HRV 模拟 + 昼夜节律
 * 输出调制因子供情绪模块消费；applyEmotionFeedback() 实现情绪 → 生理反向耦合。
 * 月经周期耦合字段：cycleEnergyDelta（精力增减）/ cycleStressSens（压力敏感缓增）/ cycleHrDelta（心率增量），由 PersonaState.applyCycle 每轮写入。
 * 零依赖 ESM。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, dflt, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, lo, hi) : dflt; };

/** 昼夜警觉度曲线 (0..1)：晨峰、午后谷、傍晚次峰、深夜低调。分段线性插值。 */
const CIRCADIAN_ANCHORS = [
  [0, 0.25], [5, 0.20], [6, 0.40], [9, 0.80], [11, 0.90],
  [13, 0.55], [15, 0.60], [17, 0.75], [19, 0.70], [21, 0.45], [23, 0.25], [24, 0.25],
];
export function circadianAlertness(hour) {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 0; i < CIRCADIAN_ANCHORS.length - 1; i++) {
    const [h0, a0] = CIRCADIAN_ANCHORS[i];
    const [h1, a1] = CIRCADIAN_ANCHORS[i + 1];
    if (h >= h0 && h <= h1) return +(a0 + (a1 - a0) * ((h - h0) / (h1 - h0))).toFixed(3);
  }
  return 0.25;
}

export class PhysioModule {
  constructor(opts = {}) {
    this.fatigue = num(opts.fatigue, 0, 0, 1);             // 0..1
    this.stress = num(opts.stress, 0.2, 0, 1);             // 0..1
    this.sleepDebt = num(opts.sleepDebt, 0, 0, 8);         // 睡眠债（小时）
    this.caffeine = num(opts.caffeine, 0, 0, 1200);        // 咖啡因体内含量（mg，300 ≈ 满提神）
    this.restBaseHR = num(opts.restBaseHR, 62, 30, 140);   // 静息心率 bpm
    this.workMinutes = 0;
    this.cycleEnergyDelta = num(opts.cycleEnergyDelta, 0, -0.5, 0.5); // 月经周期精力修正
    this.cycleStressSens = num(opts.cycleStressSens, 0, 0, 2);        // 月经周期压力敏感度
    this.cycleHrDelta = num(opts.cycleHrDelta, 0, -10, 10);           // 月经周期心率修正（bpm）
  }

  /** 时间演化：dtSec 秒；workLoad 0..1 用脑负荷；opts.hour 给定则应用昼夜节律。 */
  tick(dtSec, workLoad = 0, opts = {}) {
    const dtH = dtSec / 3600;
    const caffeineDamp = 1 - clamp(this.caffeine / 300, 0, 0.6);
    const alert = opts.hour != null ? circadianAlertness(opts.hour) : 1;
    const fatigueGain = 1.25 - alert * 0.5; // 低警觉时段疲劳积累更快 (×0.75~1.15)
    if (workLoad > 0) this.fatigue = clamp(this.fatigue + workLoad * caffeineDamp * fatigueGain * dtH / 2, 0, 1);
    else this.fatigue = clamp(this.fatigue - dtH * 0.25, 0, 1);
    if (workLoad <= 0) this.stress = clamp(this.stress - dtH * 0.3, 0, 1);
    if (this.cycleStressSens > 0) this.stress = clamp(this.stress + this.cycleStressSens * dtH * 0.03, 0, 1);
    this.sleepDebt = clamp(this.sleepDebt + dtH * 0.5 * (1.1 - alert * 0.2), 0, 8);
    this.caffeine *= Math.exp(-dtH / 4);
    this.workMinutes += dtSec / 60;
    return this.snapshot();
  }

  /** 事件注入：work / deadline / rest / caffeine / meal / sleep / cramp（痛经）/ pms（经前综合征） */
  feed(type, opts = {}) {
    switch (type) {
      case 'work':
        this.stress = clamp(this.stress + (opts.intensity ?? 0.5) * 0.3, 0, 1);
        this.fatigue = clamp(this.fatigue + 0.05, 0, 1);
        break;
      case 'deadline':
        this.stress = clamp(this.stress + 0.4, 0, 1);
        break;
      case 'rest':
        this.stress = clamp(this.stress - 0.25, 0, 1);
        this.fatigue = clamp(this.fatigue - 0.05, 0, 1);
        break;
      case 'caffeine':
        this.caffeine += opts.mg ?? 100;
        break;
      case 'meal':
        this.fatigue = clamp(this.fatigue - 0.1, 0, 1);
        break;
      case 'sleep': {
        const hours = opts.hours ?? 7;
        this.sleepDebt = clamp(this.sleepDebt - hours, 0, 8);
        this.fatigue = clamp(this.fatigue - hours / 8, 0, 1);
        break;
      }
      case 'cramp':
        this.stress = clamp(this.stress + 0.25, 0, 1);
        this.fatigue = clamp(this.fatigue + 0.08, 0, 1);
        break;
      case 'pms':
        this.stress = clamp(this.stress + 0.15, 0, 1);
        break;
      default: break;
    }
    return this.snapshot();
  }

  /** 情绪 → 生理反向耦合：高唤醒情感加压力、悲伤积疲劳、joy/trust 减压力。 */
  applyEmotionFeedback(dom) {
    if (!dom || !dom.family) return this.snapshot();
    const AROUSAL = { fear: 1, anger: 1, disgust: 0.6, surprise: 0.6, joy: 0.4, anticipation: 0.4 };
    const k = dom.intensity ?? 0;
    if (AROUSAL[dom.family]) this.stress = clamp(this.stress + k * 0.05 * AROUSAL[dom.family], 0, 1);
    if (dom.family === 'sadness') this.fatigue = clamp(this.fatigue + k * 0.04, 0, 1);
    if (dom.family === 'joy' || dom.family === 'trust') this.stress = clamp(this.stress - k * 0.04, 0, 1);
    return this.snapshot();
  }

  /** 心率模拟：静息基线 + 压力唤醒 + 咖啡因 + 疲劳 + 周期修正；HRV(RMSSD 近似) 随压力/疲劳下降。 */
  heartRate() {
    const hr = (Number.isFinite(this.restBaseHR) ? this.restBaseHR : 62)
      + this.stress * 38
      + clamp(this.caffeine / 300, 0, 1) * 8
      + this.fatigue * 6
      + this.cycleHrDelta
      - (this.sleepDebt > 4 ? 3 : 0);
    return Math.round(clamp(hr, 45, 140));
  }

  hrv() {
    const v = 70 - this.stress * 45 - this.fatigue * 12 + clamp(this.caffeine / 300, 0, 1) * 5;
    return Math.round(clamp(v, 12, 90));
  }

  energy() {
    return +clamp(1 - this.fatigue * 0.7 - this.sleepDebt / 16 + this.cycleEnergyDelta, 0, 1).toFixed(3);
  }

  /** 生理 → 情绪调制因子 */
  modulation() {
    return {
      arousalBias: +(this.stress * 0.4 - this.fatigue * 0.3).toFixed(3),
      intensityScale: +(1 - this.fatigue * 0.4).toFixed(3),
      valenceBias: +(this.fatigue > 0.5 ? (this.fatigue - 0.5) * 0.6 : 0).toFixed(3),
      volatility: +clamp(this.stress * 0.5 + this.fatigue * 0.5, 0, 1).toFixed(3),
    };
  }

  snapshot() {
    return {
      fatigue: +this.fatigue.toFixed(3),
      stress: +this.stress.toFixed(3),
      sleepDebt: +this.sleepDebt.toFixed(2),
      caffeine: Math.round(this.caffeine),
      hr: this.heartRate(),
      hrv: this.hrv(),
      energy: this.energy(),
    };
  }
}