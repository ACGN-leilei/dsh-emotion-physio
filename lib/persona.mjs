/**
 * 人格状态整合层 — 生理 + 情感 + 月经周期三模块耦合，统一 tick / feed / statusLine 入口。
 * 支持 JSON 序列化（PersonaState.toJSON / fromJSON），供聊天桥跨调用持久化。
 * fromJSON(json, opts) 第二参为设置项（settings.json）：restBaseHR / decayTauSec 覆盖持久化值；menstrual 配置恒从 settings 构建。
 */
import { EmotionModule } from './emotion.mjs';
import { PhysioModule } from './physio.mjs';
import { MenstrualModule } from './menstrual.mjs';

export class PersonaState {
  constructor(opts = {}) {
    this.physio = new PhysioModule(opts.physio);
    this.emotion = new EmotionModule(opts.emotion);
    this.menstrual = new MenstrualModule(opts.menstrual ?? {});
    this.clockSec = 0;
    this.lastWallMs = opts.lastWallMs ?? null;
  }

  /** 模拟时间推进 dtSec 秒；opts.hour 给定则应用昼夜节律。情绪→生理反向耦合在 tick 内自动执行。 */
  tick(dtSec, workLoad = 0, opts = {}) {
    this.clockSec += dtSec;
    this.physio.tick(dtSec, workLoad, opts);
    this.applyCycle();
    const dom = this.emotion.tick(dtSec, this.physio.modulation());
    this.physio.applyEmotionFeedback(dom);
    return { physio: this.physio.snapshot(), emotion: dom };
  }

  /** 实时推进：按距上次调用的墙钟差值演化（聊天桥用；单次最多推进 4 小时）。 */
  tickRealtime(nowMs = Date.now(), workLoad = 0) {
    const dtSec = this.lastWallMs ? Math.min((nowMs - this.lastWallMs) / 1000, 4 * 3600) : 0;
    this.lastWallMs = nowMs;
    if (dtSec <= 0) {
      this.applyCycle(nowMs);
      return { physio: this.physio.snapshot(), emotion: this.emotion.getDominant(this.physio.modulation()) };
    }
    const hour = new Date(nowMs).getHours();
    return this.tick(dtSec, workLoad, { hour });
  }

  /** 月经周期耦合：把当前阶段的精力/压力敏感/心率增量写入 PhysioModule。 */
  applyCycle(nowMs = Date.now()) {
    if (!this.menstrual || !this.menstrual.enabled) return null;
    const s = this.menstrual.status(nowMs);
    if (!s || !s.active) return s;
    this.physio.cycleEnergyDelta = s.energyDelta ?? 0;
    this.physio.cycleStressSens = s.stressSens ?? 0;
    this.physio.cycleHrDelta = s.phase === 'menstrual' ? 2 : 0;
    return s;
  }

  feed(type, opts = {}) {
    const physio = this.physio.feed(type, opts);
    const emotion = this.emotion.feed(type, opts);
    return { physio, emotion };
  }

  statusLine() {
    const p = this.physio.snapshot();
    const e = this.emotion.getDominant(this.physio.modulation());
    let s = `[${e.emoji} ${e.family ?? 'neutral'} i=${e.intensity} v=${e.valence}] HR=${p.hr} HRV=${p.hrv} 疲劳=${p.fatigue} 压力=${p.stress} 精力=${p.energy}`;
    try {
      const cyc = this.menstrual ? this.menstrual.status() : null;
      if (cyc && cyc.active) s += ` 周期=D${cyc.day}/${cyc.cycleLength} ${cyc.phaseLabel} E=${cyc.estrogen} P=${cyc.progesterone}`;
    } catch { /* 周期模块失败不影响主状态行 */ }
    return s;
  }

  toJSON() {
    return {
      physio: {
        fatigue: this.physio.fatigue, stress: this.physio.stress,
        sleepDebt: this.physio.sleepDebt, caffeine: this.physio.caffeine,
        restBaseHR: this.physio.restBaseHR,
      },
      emotion: { mood: this.emotion.mood, decayTauSec: this.emotion.decayTauSec, active: this.emotion.active },
      menstrual: this.menstrual ? this.menstrual.toJSON() : null,
      clockSec: this.clockSec,
      lastWallMs: this.lastWallMs,
    };
  }

  static fromJSON(json = {}, opts = {}) {
    const ps = new PersonaState(opts);
    // 类型守卫：只回灌有限数值，拒绝 {} / NaN / Date 等损坏值（损坏来源：旧版配置 envelope + YAML 日期）
    const jp = json.physio ?? {};
    const clampMap = { fatigue: [0, 1], stress: [0, 1], sleepDebt: [0, 8], caffeine: [0, 1200], restBaseHR: [30, 140] };
    for (const k of Object.keys(clampMap)) {
      const n = Number(jp[k]);
      if (Number.isFinite(n)) { const [lo, hi] = clampMap[k]; ps.physio[k] = Math.min(hi, Math.max(lo, n)); }
    }
    const optHR = Number(opts.physio?.restBaseHR);
    if (Number.isFinite(optHR)) ps.physio.restBaseHR = Math.min(140, Math.max(30, optHR));
    const je = json.emotion ?? {};
    const moodN = Number(je.mood);
    if (Number.isFinite(moodN)) ps.emotion.mood = Math.min(1, Math.max(-1, moodN));
    const tauJ = Number(je.decayTauSec);
    if (Number.isFinite(tauJ) && tauJ >= 60) ps.emotion.decayTauSec = tauJ;
    const tauO = Number(opts.emotion?.decayTauSec);
    if (Number.isFinite(tauO) && tauO >= 60) ps.emotion.decayTauSec = tauO;
    ps.emotion.active = Array.isArray(je.active) ? je.active : [];
    const clock = Number(json.clockSec);
    ps.clockSec = Number.isFinite(clock) ? clock : 0;
    const wall = Number(json.lastWallMs);
    ps.lastWallMs = Number.isFinite(wall) ? wall : null;
    return ps;
  }
}