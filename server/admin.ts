import type { DatabaseSync } from 'node:sqlite';
import { equal } from './auth.ts';
import { transaction } from './db.ts';
import { isKind } from './rewards.ts';

export function adminAllowed(params: URLSearchParams, token: string) {
  return !!token && equal(params.get('token') || '', token);
}

export function addCodes(db: DatabaseSync, kind: unknown, body: string) {
  const codes = body.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (!isKind(kind) || !codes.length) return null;
  return transaction(db, () => {
    const insert = db.prepare('INSERT INTO codes VALUES(?,?) ON CONFLICT(code) DO NOTHING');
    let added = 0;
    for (const code of codes) added += Number(insert.run(code, kind).changes);
    return { added };
  });
}

export function adminPage(db: DatabaseSync, hidden: readonly string[] = []) {
  // Тестовые аккаунты в статистику не попадают.
  const where = hidden.length ? ` WHERE id NOT IN (${hidden.map(() => '?').join(',')})` : '';
  const stats = db.prepare(`SELECT count(*) players,
    count(*) FILTER(WHERE json_array_length(state,'$.endings')>0) finished,
    (SELECT count(*) FROM referrals) invited FROM players${where}`).get(...hidden)!;
  const pools = ['basic', 'secret'].map(kind => {
    const row = db.prepare(`SELECT count(*) total,count(g.player) issued FROM codes c
      LEFT JOIN gifts g ON c.code=g.code WHERE c.kind=?`).get(kind)!;
    return `<li>${kind}: выдано ${row.issued} из ${row.total}</li>`;
  });
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><title>Статистика</title>
    <h1>Спаси Новый год</h1>
    <p>Игроков: ${stats.players}. Нашли концовку: ${stats.finished}. Приглашено: ${stats.invited}.</p>
    <ul>${pools.join('')}</ul><a id="csv">Скачать CSV</a>
    <h2>Загрузка промокодов</h2>
    <form><select name="kind"><option>basic</option><option>secret</option></select>
    <label>По одному на строку <textarea name="codes" required></textarea></label>
    <button>Загрузить</button></form><output></output>
    <script>
      document.querySelector('#csv').href='/admin/export.csv'+location.search;
      document.querySelector('form').onsubmit=async function(e){
        e.preventDefault();
        const params=new URLSearchParams(location.search);
        params.set('kind',this.elements.kind.value);
        const out=document.querySelector('output');
        out.textContent='Ошибка загрузки';
        const response=await fetch('/admin/codes?'+params,{method:'POST',body:this.elements.codes.value});
        if(response.ok){
          out.textContent='Добавлено: '+(await response.json()).added;
          this.elements.codes.value='';
        }
      };
    </script></html>`;
}

export function exportCsv(db: DatabaseSync, hidden: readonly string[] = []) {
  const where = hidden.length ? ` WHERE id NOT IN (${hidden.map(() => '?').join(',')})` : '';
  const rows = db.prepare(`SELECT id, json_extract(state,'$.sparks') sparks,
    json_extract(state,'$.runs') runs, json_array_length(state,'$.endings') endings,
    json_extract(state,'$.referrals') referrals,
    EXISTS(SELECT 1 FROM gifts WHERE player=id AND kind='basic') basic,
    EXISTS(SELECT 1 FROM gifts WHERE player=id AND kind='secret') secret
    FROM players${where} ORDER BY id`).all(...hidden);
  return ['id,sparks,runs,endings,referrals,basic,secret', ...rows.map(r => Object.values(r).join(','))].join('\r\n');
}
