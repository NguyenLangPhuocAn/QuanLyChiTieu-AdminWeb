import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/services/api.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture(status) {
  const storage = new Map([
    ['token', 'e30.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64') + '.fixture'],
    ['refreshToken', 'fixture-only'],
  ]);
  const redirects = [];
  const box = {
    exports: {}, process: { env: { NEXT_PUBLIC_API_URL: 'http://127.0.0.1:3304' } },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    window: { location: { pathname: '/users', replace: value => redirects.push(value) } },
    atob: value => Buffer.from(value, 'base64').toString('utf8'), Headers, FormData,
    fetch: async () => new Response(JSON.stringify({ message: 'Không có quyền thực hiện thao tác này.' }), { status, headers: { 'Content-Type': 'application/json' } }),
  };
  vm.runInNewContext(compiled, box);
  return { api: box.exports, storage, redirects };
}

for (const operation of ['request', 'upload']) {
  test('R2-11 forbidden ' + operation + ' preserves the valid session and reports permission failure', async () => {
    const f = fixture(403);
    const result = operation === 'request' ? f.api.api('/users/detail/7', 'PUT', { full_name: 'Nguyễn Ngọc Linh' }) : f.api.apiUploadFile('/users/avatar', new File(['synthetic'], 'hoa-don.jpg'));
    await assert.rejects(result, /Không có quyền/);
    assert.equal(f.storage.has('token'), true);
    assert.equal(f.storage.has('refreshToken'), true);
    assert.deepEqual(f.redirects, []);
  });
}
test('R2-11 an unauthorized session still clears credentials and redirects', async () => {
  const f = fixture(401);
  await assert.rejects(f.api.api('/users/detail/7'), /Phiên đăng nhập/);
  assert.equal(f.storage.has('token'), false);
  assert.equal(f.storage.has('refreshToken'), false);
  assert.ok(f.redirects.includes('/login?expired=1'));
});
