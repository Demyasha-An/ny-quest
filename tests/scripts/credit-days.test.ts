import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import assert from 'node:assert/strict';

const { parseDays, transfer } = await import(new URL('../../scripts/credit-days.mjs', import.meta.url).href);
const csv = 'id,player,days,ref,created\n1,123,3,2027-01-02,1798894800000';
const [row] = parseDays(csv);

function fixture() {
  const db = new DatabaseSync(':memory:');
  const sub = { id:'sub', remnawaveId:'linked', status:'ACTIVE', isTrial:false, expiresAt:'2099-01-01T00:00:00.000Z' };
  const stats = { writes:0, marked:0 };
  const ops = {
    game:'test',
    read: async () => ({ telegramId:'123', subscriptions:[{...sub}] }),
    extend: async (id:string, days:number) => {
      stats.writes++;
      assert.equal(id, sub.id);
      assert.equal(days, 3);
      sub.expiresAt = '2099-01-04T00:00:00.000Z';
      return {...sub};
    },
    mark: async () => ({marked:++stats.marked}),
  };
  return { db, sub, stats, ops };
}

test('перенос дней: после сбоя отметки повторяется только mark', async t => {
  const {db, stats, ops} = fixture();
  t.after(() => db.close());
  await assert.rejects(transfer(db,row,{...ops,mark: async () => { throw Error('offline'); }}), /offline/);
  await transfer(db,row,ops);
  assert.deepEqual(stats, {writes:1,marked:1});
});

test('перенос дней: таймаут PATCH блокирует повторную выдачу', async t => {
  const {db, stats, ops} = fixture();
  t.after(() => db.close());
  await assert.rejects(transfer(db,row,{...ops,extend: async () => { throw Error('timeout'); }}), /timeout/);
  await assert.rejects(transfer(db,row,ops), /PATCH/);
  assert.deepEqual(stats,{writes:0,marked:0});
});

test('перенос дней: запрет триала, бессрочной и неоднозначной подписки, повторной строки и подмены дней', async t => {
  const {db, stats, sub, ops} = fixture();
  t.after(() => db.close());
  for (const subscriptions of [[{...sub,isTrial:true}], [{...sub,expiresAt:null}], [sub,sub]]) {
    await assert.rejects(transfer(db,row,{...ops,read: async () => ({ telegramId:'123', subscriptions })}));
  }
  assert.throws(() => parseDays(csv + '\n' + csv.split('\n')[1]));
  assert.throws(() => parseDays(csv.replace(',3,',',30,')));
  assert.deepEqual(stats,{writes:0,marked:0});
});
