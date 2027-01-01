/**
 * 月经周期模拟模块 — 28 天周期四阶段 + 雌孕激素曲线 + 阶段效应
 * 耦合：energyDelta→PhysioModule.cycleEnergyDelta；stressSens→cycleStressSens；月经期→cycleHrDelta(+2bpm)
 * 零依赖 ESM。周期以墙钟推算：startDate 起算，dayInCycle 按 (now-start)/86400000 取模 cycleLength。
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function clampInt(v, lo, hi, dflt) { const n = Math.round(Number(v)); return Number.isFinite(n) ? clamp(n, lo, hi) : dflt; }
/** startDate 规范化：'YYYY-MM-DD' 字符串或 Date → 字符串；其余（{}、乱码、非法日期）→ null。防 YAML Date / 损坏配置污染状态。 */
function normalizeStartDate(v) {
  if (v instanceof Date && Number.isFinite(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === 'string') { const t = v.trim(); return /^\d{4}-\d{2}-\d{2}$/.test(t) && Number.isFinite(Date.parse(t)) ? t : null; }
  return null;
}

export const PHASE_LABEL = { menstrual: '月经期', follicular: '卵泡期', ovulatory: '排卵期', luteal: '黄体期' };

export class MenstrualModule {
  constructor(opts = {}) {
    this.enabled = !!opts.enabled;
    this.startDate = normalizeStartDate(opts.startDate);      // 'YYYY-MM-DD'
    this.cycleLength = clampInt(opts.cycleLength, 20, 40, 28);
  }

  /** 当前周期第几天（1..cycleLength）；未配置 startDate 返回 null。 */
  dayInCycle(nowMs = Date.now()) {
    if (!this.startDate) return null;
    const t = Date.parse(this.startDate + 'T00:00:00');
    if (!Number.isFinite(t)) return null;
    const days = Math.floor((nowMs - t) / 86400000) + 1;
    if (days < 1) return null;
    return ((days - 1) % this.cycleLength) + 1;
  }

  /** 阶段判定（以 L=28 为基准的通用公式）：月经 1-5；卵泡 6..L-16；排卵 L-15..L-13；黄体 L-12..L。 */
  phaseOf(day) {
    const L = this.cycleLength;
    if (day <= 5) return 'menstrual';
    if (day <= L - 16) return 'follicular';
    if (day <= L - 13) return 'ovulatory';
    return 'luteal';
  }

  /** 雌孕激素相对曲线（0..1，模拟值）：雌激素月经期低→卵泡期爬升→排卵峰值→黄体二次峰→经前回落；孕激素卵泡期低→排卵后升→黄体峰→经前骤降。 */
  hormones(day) {
    const L = this.cycleLength;
    const ovDay = L - 14;
    let e;
    if (day <= 5) e = 0.25 + day * 0.02;
    else if (day < ovDay) e = 0.3 + 0.65 * ((day - 5) / (ovDay - 5));
    else if (day <= ovDay + 1) e = 0.95;
    else if (day <= L - 7) e = 0.95 - 0.3 * ((day - ovDay - 1) / (L - 7 - ovDay - 1));
    else e = 0.65 - 0.4 * ((day - (L - 7)) / 7);
    let p;
    if (day <= ovDay) p = 0.1 + 0.05 * (day / L);
    else if (day <= L - 7) p = 0.2 + 0.7 * ((day - ovDay) / (L - 7 - ovDay));
    else p = 0.9 - 0.75 * ((day - (L - 7)) / 7);
    return { estrogen: +clamp(e, 0, 1).toFixed(3), progesterone: +clamp(p, 0, 1).toFixed(3) };
  }

  /** 阶段效应：精力增减、压力敏感度、症状概率（cramp=痛经,pms=经前综合征）。 */
  effects(day) {
    const L = this.cycleLength;
    const phase = this.phaseOf(day);
    const late = day > L - 5;
    const table = {
      menstrual: { energyDelta: -0.08, stressSens: 0.1, symptom: 'cramp', symptomChance: 0.4 },
      follicular: { energyDelta: 0.06, stressSens: -0.05, symptom: null, symptomChance: 0 },
      ovulatory: { energyDelta: 0.12, stressSens: -0.08, symptom: null, symptomChance: 0 },
      luteal: { energyDelta: late ? -0.1 : 0.02, stressSens: late ? 0.15 : 0, symptom: late ? 'pms' : null, symptomChance: late ? 0.35 : 0 },
    };
    return { ...(table[phase] || table.follicular), phase };
  }

  /** 汇总状态：{enabled,active,day,cycleLength,phase,phaseLabel,estrogen,progesterone,energyDelta,stressSens,symptom,symptomChance}。 */
  status(nowMs = Date.now()) {
    if (!this.enabled) return { enabled: false, active: false };
    const day = this.dayInCycle(nowMs);
    if (day == null) return { enabled: true, active: false };
    const h = this.hormones(day);
    const eff = this.effects(day);
    return {
      enabled: true, active: true, day, cycleLength: this.cycleLength,
      phase: eff.phase, phaseLabel: PHASE_LABEL[eff.phase],
      estrogen: h.estrogen, progesterone: h.progesterone,
      energyDelta: eff.energyDelta, stressSens: eff.stressSens,
      symptom: eff.symptom, symptomChance: eff.symptomChance,
    };
  }

  toJSON() { return { enabled: this.enabled, startDate: this.startDate, cycleLength: this.cycleLength }; }
  static fromJSON(j = {}) { return new MenstrualModule(j); }
}