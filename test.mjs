/** 鑷锛歯ode test.mjs 鈥斺€?鍏ㄩ儴鏂█閫氳繃杈撳嚭 all tests passed锛岄€€鍑虹爜 0銆?*/
import assert from 'node:assert';
import { EmotionModule } from './lib/\.mjs';
import { PhysioModule, circadianAlertness } from './lib/\.mjs';
import { PersonaState } from './lib/\.mjs';
import { analyzeText } from './lib/\.mjs';

// 1. 鎯呮劅琛板噺锛?0 涓椂闂村父鏁板悗搴斿洖鍒颁腑鎬?const em = new EmotionModule({ decayTauSec: 60 });
em.feed('praise', { intensity: 1 });
assert.equal(em.getDominant().family, 'joy');
em.tick(600);
assert.equal(em.getDominant().family, null, 'decay to neutral after 10 tau');

// 2. 鍚屾棌娣峰悎灏侀《
const em2 = new EmotionModule();
for (let i = 0; i < 50; i++) em2.feed('praise', { intensity: 1 });
assert.ok(em2.getDominant().intensity <= 1, 'blended intensity capped at 1');

// 3. 鍘嬪姏锛氬績鐜囧崌銆丠RV 闄嶃€乤rousalBias 涓烘
const ph = new PhysioModule();
const hr0 = ph.heartRate(), hrv0 = ph.hrv();
ph.feed('deadline');
ph.feed('work', { intensity: 1 });
assert.ok(ph.heartRate() > hr0, 'stress raises heart rate');
assert.ok(ph.hrv() < hrv0, 'stress lowers HRV');
assert.ok(ph.modulation().arousalBias > 0, 'stress raises arousal bias');

// 4. 鐤插姵锛氶挐鍖栧己搴︺€佹媺璐熸晥浠?const ph2 = new PhysioModule({ fatigue: 0.9 });
assert.ok(ph2.modulation().intensityScale < 1, 'fatigue dulls intensity');
assert.ok(ph2.modulation().valenceBias > 0, 'fatigue drags valence negative');

// 5. 鐫＄湢杩樻竻鐫＄湢鍊?const ph3 = new PhysioModule({ sleepDebt: 5 });
ph3.feed('sleep', { hours: 7 });
assert.equal(ph3.sleepDebt, 0, 'sleep repays debt');

// 6. 鏁村悎鍏ュ彛锛歵hreat 鈫?fear
const ps = new PersonaState();
const r = ps.feed('threat', { intensity: 0.9 });
assert.equal(r.emotion.family, 'fear');
assert.ok(ps.statusLine().includes('fear'));

// 7. 鏄煎鑺傚緥锛氬崍鍚庤胺浣庝簬鏅ㄥ嘲锛涙繁澶滀綆璋?assert.ok(circadianAlertness(13) < circadianAlertness(11), 'post-lunch dip');
assert.ok(circadianAlertness(3) < 0.3, 'night trough');

// 8. 鎯呮劅 鈫?鐢熺悊鍙嶅悜鑰﹀悎
const ph4 = new PhysioModule({ stress: 0.1 });
ph4.applyEmotionFeedback({ family: 'anger', intensity: 1 });
assert.ok(ph4.stress > 0.1, 'anger raises stress');
const ph5 = new PhysioModule({ stress: 0.5 });
ph5.applyEmotionFeedback({ family: 'joy', intensity: 1 });
assert.ok(ph5.stress < 0.5, 'joy lowers stress');

// 9. 鑱婂ぉ妗ュ叧閿瘝鍒嗘瀽
assert.ok(analyzeText('浠婂ぉ鐪熷帀瀹?).includes('praise'));
assert.ok(analyzeText('鏈変釜 bug 鎸備簡').includes('error'));
assert.deepEqual(analyzeText('瀹屽叏骞抽潤鐨勪竴鍙ヨ瘽'), []);

// 10. 鐘舵€佸簭鍒楀寲寰€杩?const ps2 = new PersonaState();
ps2.feed('praise', { intensity: 0.9 });
const rt = PersonaState.fromJSON(JSON.parse(JSON.stringify(ps2.toJSON())));
assert.equal(rt.emotion.getDominant().family, 'joy');

console.log('all tests passed');

