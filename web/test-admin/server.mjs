import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const LOOPBACK = '127.0.0.1';
const SESSION_MS = 30 * 60_000;
const PREFLIGHT_MS = 5 * 60_000;
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
]);
const uuid = value => typeof value === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value);

export function validateConfig(url, key) {
  let endpoint;
  try { endpoint = new URL(url); } catch { throw Error('Supabase URL을 확인하세요.'); }
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
    (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && endpoint.hostname === LOOPBACK))) {
    throw Error('Supabase URL을 확인하세요.');
  }
  let publicKey = typeof key === 'string' && key.startsWith('sb_publishable_');
  if (!publicKey && typeof key === 'string') {
    try { publicKey = JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'anon'; } catch { /* reject */ }
  }
  if (!publicKey) throw Error('Supabase publishable/anon 키만 사용하세요. Secret/service_role 키는 사용할 수 없습니다.');
}

function json(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}
class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
async function body(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new RequestError(415, '잘못된 요청입니다.');
  const chunks = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > 8192) throw new RequestError(413, '입력값이 너무 깁니다.');
    chunks.push(part);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || Array.isArray(value) || typeof value !== 'object') throw Error();
    return value;
  } catch { throw new RequestError(400, '잘못된 요청입니다.'); }
}
function cookie(req) {
  return req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith('rp_admin='))?.slice(9);
}
function cookieHeader(res, id, seconds) {
  res.setHeader('set-cookie', 'rp_admin=' + id + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + seconds);
}
function checked(result, message) {
  if (result.error) throw new RequestError(403, message);
  return result.data;
}

export function createAdminServer({ createClient, url, key }) {
  validateConfig(url, key);
  const sessions = new Map();
  const client = () => createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init = {}) => fetch(input, {
      ...init, signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
    }) },
  });
  const remove = id => { if (id) sessions.delete(id); };
  function store(res, state, ttl) {
    const id = randomBytes(32).toString('hex');
    sessions.set(id, { ...state, expires: Date.now() + ttl });
    cookieHeader(res, id, Math.floor(ttl / 1000));
  }
  const server = createServer(async (req, res) => {
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('referrer-policy', 'same-origin');
    res.setHeader('x-robots-tag', 'noindex, nofollow, noarchive');
    res.setHeader('content-security-policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    const host = LOOPBACK + ':' + server.address()?.port;
    if (req.headers.host !== host) return json(res, 403, { error: '접근이 제한되었습니다.' });
    const origin = 'http://' + host;
    if (req.headers.origin && req.headers.origin !== origin) return json(res, 403, { error: '접근이 제한되었습니다.' });
    if (req.method === 'GET' && assets.has(req.url)) {
      const [name, type] = assets.get(req.url);
      res.writeHead(200, { 'content-type': type });
      return res.end(await readFile(new URL('./' + name, import.meta.url)));
    }
    // Some loopback browsers omit Origin on same-origin JSON POSTs. Accept only
    // a browser-confirmed same-origin navigation with an exact root referrer.
    const sameOrigin = req.headers.origin === origin ||
      (!req.headers.origin && req.headers['sec-fetch-site'] === 'same-origin' && req.headers.referer === origin + '/');
    if (req.method !== 'POST' || !sameOrigin || !req.url?.startsWith('/api/')) {
      return json(res, 403, { error: '접근이 제한되었습니다.' });
    }
    const id = cookie(req);
    for (const [sid, state] of sessions) if (state.expires <= Date.now()) remove(sid);
    const state = sessions.get(id);
    try {
      const data = await body(req);
      if (req.url === '/api/login') {
        if (typeof data.email !== 'string' || typeof data.password !== 'string' || !data.email || !data.password) {
          throw new RequestError(400, '이메일과 비밀번호를 입력하세요.');
        }
        remove(id);
        const supabase = client();
        checked(await supabase.auth.signInWithPassword({ email: data.email.trim(), password: data.password }), '로그인 정보를 확인하세요.');
        try {
          if (checked(await supabase.rpc('closed_test_admin_allowed'), '관리자 권한을 확인할 수 없습니다.') !== true) {
            throw new RequestError(403, '허용된 관리자 계정이 아닙니다.');
          }
          const factors = checked(await supabase.auth.mfa.listFactors(), '2단계 인증을 확인할 수 없습니다.');
          const verified = factors.totp.find(f => f.status === 'verified');
          if (verified) {
            store(res, { supabase, factorId: verified.id, verified: false }, PREFLIGHT_MS);
            return json(res, 200, { mfa: true });
          }
          const factor = checked(await supabase.auth.mfa.enroll({ factorType: 'totp' }), '2단계 인증 등록에 실패했습니다.');
          store(res, { supabase, factorId: factor.id, verified: false }, PREFLIGHT_MS);
          return json(res, 200, { mfa: true, secret: factor.totp.secret });
        } catch (err) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
          throw err;
        }
      }
      if (req.url === '/api/logout') {
        remove(id);
        cookieHeader(res, '', 0);
        if (state) await state.supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        return json(res, 200, { ok: true });
      }
      if (req.url === '/api/session') return json(res, 200, { authenticated: state?.verified === true });
      if (!state) throw new RequestError(401, '관리자 로그인 시간이 만료되었습니다.');
      if (req.url === '/api/verify') {
        if (state.verified || typeof data.code !== 'string' || !/^\d{6}$/.test(data.code)) throw new RequestError(400, '6자리 인증 코드를 입력하세요.');
        checked(await state.supabase.auth.mfa.challengeAndVerify({ factorId: state.factorId, code: data.code }), '인증 코드를 확인하세요.');
        // The database independently enforces AAL2 and expiry in every privileged RPC.
        const level = checked(await state.supabase.auth.mfa.getAuthenticatorAssuranceLevel(), '2단계 인증을 확인할 수 없습니다.');
        if (level.currentLevel !== 'aal2') throw new RequestError(403, '2단계 인증이 필요합니다.');
        remove(id);
        store(res, { supabase: state.supabase, verified: true }, SESSION_MS);
        return json(res, 200, { ok: true });
      }
      if (!state.verified) throw new RequestError(401, '2단계 인증이 필요합니다.');
      let rpc, args = {};
      if (req.url === '/api/users') rpc = 'closed_test_admin_users';
      else if (req.url === '/api/inquiries') rpc = 'closed_test_admin_inquiries';
      else if (req.url === '/api/inquiry') {
        if (!uuid(data.owner_id) || !uuid(data.id)) throw new RequestError(400, '문의 번호를 확인하세요.');
        rpc = 'closed_test_admin_inquiry';
        args = { p_owner: data.owner_id, p_id: data.id };
      } else if (req.url === '/api/grant') {
        const validAmount = n => Number.isInteger(n) && n >= 0 && n <= 1000000;
        if (!uuid(data.request_id) || !uuid(data.owner_id) || !validAmount(data.generation) || !validAmount(data.saves) ||
            data.generation + data.saves === 0 || typeof data.reason !== 'string' || !data.reason.trim() ||
            [...data.reason.trim()].length > 200) throw new RequestError(400, '지급 수량과 사유를 확인하세요.');
        rpc = 'closed_test_admin_grant';
        args = { p_request_id: data.request_id, p_owner: data.owner_id, p_generation: data.generation, p_saves: data.saves, p_reason: data.reason.trim() };
      } else throw new RequestError(404, '지원하지 않는 기능입니다.');
      const result = await state.supabase.rpc(rpc, args);
      if (result.error) {
        if (result.error.message === 'admin_access_denied' || result.status === 401) {
          remove(id); cookieHeader(res, '', 0);
          throw new RequestError(401, '관리자 권한이 만료되었습니다.');
        }
        if (result.error.message === 'account_unavailable') throw new RequestError(409, '지급할 수 없는 사용자입니다.');
        if (result.error.code === 'P0002') throw new RequestError(404, '삭제되었거나 존재하지 않는 문의입니다.');
        if (['22023','23514','22003'].includes(result.error.code)) throw new RequestError(400, '요청 값 또는 지급 한도를 확인하세요.');
        throw new RequestError(502, '요청 결과를 확인할 수 없습니다. 다시 시도하세요.');
      }
      return json(res, 200, result.data);
    } catch (err) {
      return json(res, err instanceof RequestError ? err.status : 502, { error: err instanceof RequestError ? err.message : '요청 결과를 확인할 수 없습니다. 다시 시도하세요.' });
    }
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { createClient } = await import('@supabase/supabase-js');
  const url = process.env.RUNPEN_ADMIN_SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.RUNPEN_ADMIN_SUPABASE_PUBLISHABLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const port = Number(process.env.RUNPEN_ADMIN_PORT || 4317);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('포트 번호를 확인하세요.');
  createAdminServer({ createClient, url, key }).listen(port, LOOPBACK, () => {
    console.log('RunPen 비공개 테스트 관리자: http://' + LOOPBACK + ':' + port);
  });
}
