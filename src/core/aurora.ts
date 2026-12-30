export interface AuroraHit { id: number; time: number; x: number; y: number }

// Доли ширины и высоты игрового поля, независимо от размеров экрана.
export function auroraTargets(seed: number, time: number) {
  const targets: Omit<AuroraHit, 'time'>[] = [];
  let n = seed >>> 0;
  const random = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let id = 0, at = 0; at <= time && at < 30; id++, at += 0.94 - at * 0.015) {
    const age = time - at;
    const right = random() < 0.5;
    const distance = (id ? -0.10 : 0.23) + age * (0.20 + at * 0.005 + random() * 0.04);
    const x = right ? distance : 1 - distance;
    const y = 0.18 + random() * 0.64 + 0.065 * Math.sin(age * 2.5 + random() * Math.PI * 2);
    if (distance <= 1.1) targets.push({ id, x, y });
  }
  return targets;
}

export function validAuroraHits(seed: number, hits: AuroraHit[]) {
  if (!Array.isArray(hits) || hits.length !== 10) return false;
  const seen = new Set<number>();
  let last = 0;
  for (const hit of hits) {
    if (!hit || !Number.isFinite(hit.time) || hit.time < last || hit.time >= 30 ||
      !Number.isFinite(hit.x) || !Number.isFinite(hit.y) || seen.has(hit.id)) return false;
    const target = auroraTargets(seed, hit.time).find(t => t.id === hit.id);
    if (!target || Math.abs(target.x - hit.x) > 0.001 || Math.abs(target.y - hit.y) > 0.001) return false;
    last = hit.time;
    seen.add(hit.id);
  }
  return true;
}
