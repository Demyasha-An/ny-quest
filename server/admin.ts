import type { DatabaseSync } from 'node:sqlite';
import type { Content } from '../src/core/types.ts';
import { equal } from './auth.ts';
import { transaction } from './db.ts';
import { isReward, stock } from './rewards.ts';

export function adminAllowed(params: URLSearchParams, token: string) {
  return !!token && equal(params.get('token') || '', token);
}

export function addCodes(db: DatabaseSync, content: Content, kind: unknown, body: string) {
  const codes = body.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const reward = typeof kind === 'string' ? content.rewards.find(item => item.id === kind) : undefined;
  if (!reward || !codes.length) return null;
  if (reward.benefit?.type === 'points') return null;
  return transaction(db, () => {
    const insert = db.prepare('INSERT INTO codes VALUES(?,?) ON CONFLICT(code,kind) DO NOTHING');
    let added = 0;
    let total = Number(db.prepare('SELECT count(*) n FROM codes WHERE kind=?').get(reward.id)!.n);
    // Лимит награды — потолок и для загруженного пула: лишние коды не сохраняются.
    for (const code of codes) {
      if (total >= reward.limit) break;
      const changed = Number(insert.run(code, reward.id).changes);
      added += changed;
      if (changed) total += 1;
    }
    return { added };
  });
}

function escape(value: string): string {
  return value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
}

export function adminPage(db: DatabaseSync, content: Content, hidden: readonly string[] = []) {
  // Тестовые аккаунты в статистику не попадают.
  const marks = hidden.map(() => '?').join(',');
  const where = hidden.length ? ` WHERE id NOT IN (${marks})` : '';
  const invited = hidden.length
    ? `SELECT count(*) n FROM referrals WHERE host NOT IN (${marks}) AND guest NOT IN (${marks})`
    : 'SELECT count(*) n FROM referrals';
  const stats = db.prepare(`SELECT count(*) players,
    count(*) FILTER(WHERE json_extract(state,'$.clicker.unlocked')=1) finished,
    count(*) FILTER(WHERE json_extract(state,'$.battle.wins')>0) duelists,
    coalesce(sum(json_extract(state,'$.battle.wins')),0) wins,
    count(*) FILTER(WHERE json_extract(state,'$.battle.cup')=1) cups,
    (${invited}) invited FROM players${where}`).get(...hidden, ...hidden)!;
  const promoRewards = content.rewards.filter(r => r.benefit?.type !== 'points');
  const limited = stock(db, content, false);
  const pools = promoRewards.map(reward => {
    const row = db.prepare(`SELECT (SELECT count(*) FROM codes WHERE kind=?) total,
      (SELECT count(*) FROM gifts WHERE kind=?) issued`).get(reward.id, reward.id)!;
    const empty = Number(row.total) === 0 ? ' — пул пуст, загрузите коды' : '';
    const quota = limited[reward.id];
    const note = quota ? ` · лимит ${quota.limit}, доступно ${quota.left}` : '';
    return `<li>${escape(reward.title)} (${reward.id}): выдано ${row.issued} из ${row.total}${note}${empty}</li>`;
  });
  const options = promoRewards.map(reward =>
    `<option value="${escape(reward.id)}">${escape(reward.title)} — ${reward.price} искр</option>`).join('');
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><title>Статистика</title>
    <h1>Игровой центр d3mvpn</h1>
    <p>Игроков: ${stats.players}. Зарядили сферу: ${stats.finished}. Приглашено: ${stats.invited}.</p>
    <p>Победили в поединке: ${stats.duelists}. Побед в поединках: ${stats.wins}. Кубков: ${stats.cups}.</p>
    <ul>${pools.join('')}</ul><a id="csv">Скачать CSV</a>
    <h2>Загрузка промокодов</h2>
    <form><select name="kind">${options}</select>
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

export function exportCsv(db: DatabaseSync, content: Content, hidden: readonly string[] = []) {
  const where = hidden.length ? ` WHERE id NOT IN (${hidden.map(() => '?').join(',')})` : '';
  // id наград проверены валидатором контента: только [a-z0-9-].
  const ids = content.rewards.map(reward => reward.id);
  const columns = ids.map(id => `EXISTS(SELECT 1 FROM gifts WHERE player=id AND kind='${id}') AS "${id}"`).join(',');
  const rows = db.prepare(`SELECT id, json_extract(state,'$.sparks') sparks,
    coalesce(json_extract(state,'$.clicker.count'),0) taps, coalesce(json_extract(state,'$.clicker.unlocked'),0) charged,
    coalesce(json_array_length(state,'$.achievements'),0) achievements,
    coalesce(json_extract(state,'$.battle.wins'),0) wins,
    json_extract(state,'$.referrals') referrals, ${columns}
    FROM players${where} ORDER BY id`).all(...hidden);
  return [['id', 'sparks', 'taps', 'charged', 'achievements', 'wins', 'referrals', ...ids].join(','),
    ...rows.map(row => Object.values(row).join(','))].join('\r\n');
}
