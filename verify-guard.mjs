/** 守卫回归：损坏配置（{} / null / Date / NaN）不得污染 PersonaState。 */
import { PersonaState } from './lib/\.mjs';

let fails = 0;
const check = (name, cond, extra = '') => {
  if (cond) console.log(`PASS ${name}`);
  else { fails++; console.log(`FAIL ${name} ${extra}`); }
};

const corruptState = {
  physio: { fatigue: 0, stress: 0.3898, sleepDebt: 8, caffeine: 0, restBaseHR: {} },
  emotion: { mood: null, decayTauSec: {}, active: [] },
  menstrual: { enabled: true, startDate: {}, cycleLength: 28 },
  clockSec: 146978.686,
  lastWallMs: 1798784772092,
};
const ps = PersonaState.fromJSON(corruptState, {
  physio: { restBaseHR: 62 }, emotion: { decayTauSec: 1800 },
  menstrual: { enabled: true, startDate: '2026-12-30', cycleLength: 28 },
});
check('corrupt-state restBaseHR=62', ps.physio.restBaseHR === 62, `got ${ps.physio.restBaseHR}`);
check('corrupt-state decayTauSec=1800', ps.emotion.decayTauSec === 1800, `got ${ps.emotion.decayTauSec}`);
check('corrupt-state mood finite', Number.isFinite(ps.emotion.mood), `got ${ps.emotion.mood}`);
const line = ps.statusLine();
check('statusLine no NaN', !line.includes('NaN'), line);
const snap = ps.physio.snapshot();
check('snapshot hr finite', Number.isFinite(snap.hr), `hr=${snap.hr}`);
check('snapshot hrv finite', Number.isFinite(snap.hrv), `hrv=${snap.hrv}`);

const ps2 = PersonaState.fromJSON({}, {
  physio: { restBaseHR: {} }, emotion: { decayTauSec: {} },
  menstrual: { enabled: true, startDate: {}, cycleLength: 'abc' },
});
check('garbage-config restBaseHR=62', ps2.physio.restBaseHR === 62, `got ${ps2.physio.restBaseHR}`);
check('garbage-config tau=1800', ps2.emotion.decayTauSec === 1800, `got ${ps2.emotion.decayTauSec}`);
check('garbage-config cycleLength=28', ps2.menstrual.cycleLength === 28, `got ${ps2.menstrual.cycleLength}`);
check('garbage-config startDate=null', ps2.menstrual.startDate === null, `got ${ps2.menstrual.startDate}`);
check('garbage-config statusLine no NaN', !ps2.statusLine().includes('NaN'));

const ps3 = PersonaState.fromJSON({}, { menstrual: { enabled: true, startDate: new Date('2026-12-30T00:00:00'), cycleLength: 28 } });
check('Date startDate normalized', typeof ps3.menstrual.startDate === 'string', `got ${typeof ps3.menstrual.startDate}`);

const j = ps.toJSON();
check('toJSON restBaseHR finite', Number.isFinite(j.physio.restBaseHR), `got ${j.physio.restBaseHR}`);
check('toJSON mood finite', Number.isFinite(j.emotion.mood), `got ${j.emotion.mood}`);
check('toJSON no NaN in string', !JSON.stringify(j).includes('NaN'));

const ps4 = PersonaState.fromJSON({}, { physio: { restBaseHR: 70 }, emotion: { decayTauSec: 900 } });
check('normal restBaseHR=70', ps4.physio.restBaseHR === 70);
check('normal tau=900', ps4.emotion.decayTauSec === 900);


// --- volatile Ref unwrap guard (cordis .volatile() fields arrive as {get()} refs) ---
const refWrap = (val) => ({ get: () => val });
const unwrapVolatile = (value) => {
  if (value && typeof value === "object" && typeof value.get === "function") return unwrapVolatile(value.get());
  if (Array.isArray(value)) return value.map(unwrapVolatile);
  if (value && typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      const out = {};
      for (const [key, child] of Object.entries(value)) out[key] = unwrapVolatile(child);
      return out;
    }
  }
  return value;
};
const refCfg = unwrapVolatile({
  menstrual: { enabled: refWrap(true), startDate: refWrap("2026-12-30"), cycleLength: refWrap(28) },
  physio: { restBaseHR: refWrap(70) },
  emotion: { decayTauSec: refWrap(900) },
});
const ps5 = PersonaState.fromJSON({ menstrual: { enabled: true, startDate: null, cycleLength: 28 } }, refCfg);
check("volatile Ref startDate unwrapped", ps5.menstrual.startDate === "2026-12-30", "got " + ps5.menstrual.startDate);
check("volatile Ref enabled unwrapped", ps5.menstrual.enabled === true, "got " + ps5.menstrual.enabled);
check("volatile Ref restBaseHR unwrapped", ps5.physio.restBaseHR === 70, "got " + ps5.physio.restBaseHR);
check("volatile Ref tau unwrapped", ps5.emotion.decayTauSec === 900, "got " + ps5.emotion.decayTauSec);
const ps6 = PersonaState.fromJSON({}, unwrapVolatile({ menstrual: { startDate: refWrap("2026-12-30") } }));
check("volatile Ref fresh heal", ps6.menstrual.startDate === "2026-12-30", "got " + ps6.menstrual.startDate);
console.log(fails === 0 ? '\nALL GUARD CHECKS PASSED' : `\n${fails} CHECK(S) FAILED`);
process.exit(fails === 0 ? 0 : 1);

