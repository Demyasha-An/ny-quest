import { illustrations as groupA } from './art-a.ts';
import { illustrations as groupB } from './art-b.ts';
import { illustrations as groupC } from './art-c.ts';
import { endingArt, headerScene, sceneArt } from './art.ts';

export { headerScene };

const extra: Record<string, () => string> = { ...groupA, ...groupB, ...groupC };

/** Иллюстрация по ключу из контента; неизвестный ключ — пустая строка. */
export function illustration(key: string): string {
  return sceneArt(key) || endingArt(key) || extra[key]?.() || '';
}
