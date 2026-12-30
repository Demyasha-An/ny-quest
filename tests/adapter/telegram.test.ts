import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../../src/adapter/http.ts';
import type { ApiClient } from '../../src/adapter/http.ts';
import { createTelegramAdapter, readInitData, readStartRef, shareUrl } from '../../src/adapter/telegram.ts';
import type { TelegramWindow } from '../../src/adapter/telegram.ts';

interface FakeApi extends ApiClient {
  sessionCalls: { initData: string; ref?: string }[];
  bootstrapCalls: number;
  /** Статус, которым должен упасть bootstrap по токену; null — успех. */
  failBootstrap: number | null;
}

function fakeApi(): FakeApi {
  const api: FakeApi = {
    sessionCalls: [],
    async subscription() { return { status: 'disabled' }; },
    bootstrapCalls: 0,
    failBootstrap: null,
    hasSession: () => api.sessionCalls.length > 0,
    async session(initData, ref) {
      api.sessionCalls.push({ initData, ...(ref ? { ref } : {}) });
      return { token: 't', bootstrap: { player: { id: '1', name: 'A' }, content: {}, state: {}, rewards: {}, config: {} } as never };
    },
    async sessionDev() {
      return { token: 't', bootstrap: {} as never };
    },
    async bootstrap() {
      api.bootstrapCalls += 1;
      if (api.failBootstrap !== null) throw new ApiError(api.failBootstrap, 'unauthorized');
      return { player: { id: '1', name: 'A' }, content: {}, state: {}, rewards: {}, config: { inviteUrl: 'https://t.me/bot?start=ref_x' } } as never;
    },
    async send() {
      return {} as never;
    },
    async leaderboard() { return { me: null, top: [], total: 0 }; },
    async prizes() { return { list: [], drawAt: '', drawn: false, mine: null }; },
    async reset() {
      return {} as never;
    },
  };
  return api;
}

function windowWith(webApp: Record<string, unknown> = {}): TelegramWindow {
  return {
    Telegram: { WebApp: { initData: '', ...webApp } as never },
    location: { hash: '' },
    open: () => null,
  };
}

test('readInitData берёт данные из SDK', () => {
  assert.equal(readInitData(windowWith({ initData: 'query_id=1&hash=abc' })), 'query_id=1&hash=abc');
});

test('readInitData падает на параметры адреса, если SDK не загрузился', () => {
  const win: TelegramWindow = { location: { hash: '#tgWebAppData=query_id%3D1%26hash%3Dabc&tgWebAppVersion=7.0' } };
  assert.equal(readInitData(win), 'query_id=1&hash=abc');
});

test('readInitData возвращает пустую строку вне Telegram', () => {
  assert.equal(readInitData({ location: { hash: '' } }), '');
});

test('readStartRef принимает только ref_', () => {
  assert.equal(readStartRef(windowWith({ initDataUnsafe: { start_param: 'ref_ABC' } })), 'ref_ABC');
  assert.equal(readStartRef(windowWith({ initDataUnsafe: { start_param: 'promo' } })), undefined);
  assert.equal(readStartRef(windowWith({ initDataUnsafe: {} })), undefined);
  assert.equal(readStartRef({ location: { hash: '' } }), undefined);
});

test('shareUrl кодирует текст и ссылку', () => {
  assert.equal(
    shareUrl('С Новым годом!', 'https://t.me/bot?start=ref_1'),
    'https://t.me/share/url?url=https%3A%2F%2Ft.me%2Fbot%3Fstart%3Dref_1&text=%D0%A1%20%D0%9D%D0%BE%D0%B2%D1%8B%D0%BC%20%D0%B3%D0%BE%D0%B4%D0%BE%D0%BC!',
  );
});

test('первый bootstrap открывает сессию, повторный идёт по токену', async () => {
  const api = fakeApi();
  const adapter = createTelegramAdapter(api, windowWith({ initData: 'data', initDataUnsafe: { start_param: 'ref_X' } }));
  assert.equal(adapter.kind, 'telegram');

  await adapter.bootstrap();
  assert.deepEqual(api.sessionCalls, [{ initData: 'data', ref: 'ref_X' }]);

  await adapter.bootstrap();
  assert.equal(api.sessionCalls.length, 1);
  assert.equal(api.bootstrapCalls, 1);
});

test('истёкший токен: повторный bootstrap открывает сессию заново', async () => {
  const api = fakeApi();
  const adapter = createTelegramAdapter(api, windowWith({ initData: 'data' }));
  await adapter.bootstrap();
  api.failBootstrap = 401;

  await adapter.bootstrap();
  assert.equal(api.sessionCalls.length, 2);
});

test('сбой связи при обновлении по токену не открывает новую сессию', async () => {
  const api = fakeApi();
  const adapter = createTelegramAdapter(api, windowWith({ initData: 'data' }));
  await adapter.bootstrap();
  api.failBootstrap = 0;

  await assert.rejects(adapter.bootstrap(), (error: unknown) => error instanceof ApiError && error.status === 0);
  assert.equal(api.sessionCalls.length, 1);
});

test('адаптер вызывает ready и expand, если они есть', () => {
  let ready = 0;
  let expand = 0;
  createTelegramAdapter(fakeApi(), windowWith({ initData: 'd', ready: () => { ready += 1; }, expand: () => { expand += 1; } }));
  assert.equal(ready, 1);
  assert.equal(expand, 1);
});

test('шаринг и ссылки идут через SDK, а без него — через window.open', () => {
  const shared: string[] = [];
  const links: string[] = [];
  const sdkAdapter = createTelegramAdapter(fakeApi(), windowWith({
    initData: 'd',
    openTelegramLink: (url: string) => { shared.push(url); },
    openLink: (url: string) => { links.push(url); },
  }));
  sdkAdapter.share('текст', 'https://t.me/bot');
  sdkAdapter.openUrl('https://cabinet.example.com/events');
  assert.equal(shared.length, 1);
  assert.equal(links[0], 'https://cabinet.example.com/events');

  const opened: string[] = [];
  const withoutSdk: TelegramWindow = { location: { hash: '' }, open: (url: string) => { opened.push(url); return null; } };
  const plainAdapter = createTelegramAdapter(fakeApi(), withoutSdk);
  plainAdapter.share('текст', 'https://t.me/bot');
  plainAdapter.openUrl('https://cabinet.example.com/wheel');
  assert.equal(opened.length, 2);
  assert.equal(opened[1], 'https://cabinet.example.com/wheel');
});
