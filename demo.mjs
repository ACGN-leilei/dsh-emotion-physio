/** 婕旂ず锛氭ā鎷熶竴澶┾€斺€旇捣搴婂伐浣溿€乨eadline銆佸挅鍟°€佽鎸戣銆佷紤鎭€佺潯瑙夈€?*/
import { PersonaState } from './lib/\.mjs';

const p = new PersonaState();
const fmt = (label, s) => console.log(String(label).padEnd(24) + ' ' + s);

fmt('鍒濆鐘舵€?, p.statusLine());
p.feed('praise', { intensity: 0.8 });
fmt('琚じ鍚?, p.statusLine());
p.tick(3600, 0.8);
p.feed('deadline');
fmt('1h 楂樿礋鑽?+ deadline', p.statusLine());
p.feed('caffeine', { mg: 200 });
fmt('鍜栧暋 200mg 鍚?, p.statusLine());
p.tick(1800, 0.9);
fmt('鍐?30min 楂樿礋鑽?, p.statusLine());
p.tick(3600, 0);
fmt('浼戞伅 1h', p.statusLine());
p.feed('insult');
fmt('琚寫琛呭悗', p.statusLine());
p.tick(600);
fmt('10min 鍐烽潤', p.statusLine());
p.feed('sleep', { hours: 7 });
fmt('鐫?7h 鍚?, p.statusLine());

console.log('\n鏈€缁堝揩鐓?', JSON.stringify({ physio: p.physio.snapshot(), emotion: p.emotion.snapshot() }, null, 2));

