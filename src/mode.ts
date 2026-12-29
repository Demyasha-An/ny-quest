export type Mode = 'dev-local' | 'dev-server' | 'telegram' | 'gate';

/**
 * devBuild — признак отладочной сборки (__DEV__).
 * В боевой сборке локальные режимы недоступны, даже если параметр есть в адресе.
 */
export function resolveMode(params: URLSearchParams, initData: string, devBuild: boolean): Mode {
  const dev = params.get('dev');
  if (devBuild && dev === '1') return 'dev-local';
  if (devBuild && dev === 'server') return 'dev-server';
  return initData ? 'telegram' : 'gate';
}
