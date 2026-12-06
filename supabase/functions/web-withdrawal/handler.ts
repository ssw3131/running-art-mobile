import type { SupabaseClient } from '@supabase/supabase-js';

type Args = Record<string, unknown>;
export interface WebWithdrawalBackend {
  rpc(name: string, args: Args): Promise<unknown>;
  socialOwner(token: string, provider: string): Promise<string | null>;
  rateBucket(request: Request): Promise<string>;
}
const secret = /^[0-9a-f]{64}$/;
const ticket = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const providers = ['google', 'kakao', 'custom:naver'];
const matches = (value: unknown, pattern: RegExp): value is string => typeof value === 'string' && pattern.test(value);
export async function digest(value: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
    n => n.toString(16).padStart(2, '0')).join('');
}
export async function recentSocialOwner(auth: Pick<SupabaseClient['auth'],'getUser'>, token: string, provider: string) {
  const {data,error} = await auth.getUser(token);
  if (error) {
    if ([400,401,403].includes(error.status ?? 0)) return null;
    throw error;
  }
  const user = data.user;
  if (!user || user.is_anonymous) return null;
  const identities = (user.identities ?? []).filter(i => i.provider !== 'email' && i.provider !== 'phone');
  const matched = identities.find(i => i.provider === provider);
  if (!matched) return null;

  // Auth validated this exact bearer. Require recent social login, with an
  // unambiguous provider timestamp when multiple social identities are linked.
  const payload = token.split('.')[1]?.replaceAll('-','+').replaceAll('_','/');
  if (!payload) return null;
  const claims = JSON.parse(atob(payload)) as {sub?: string; amr?: {method: string; timestamp: number}[]};
  if (claims.sub !== user.id) return null;
  const now = Date.now()/1000;
  const login = claims.amr?.find(entry => entry.method === 'oauth' && entry.timestamp >= now-900 && entry.timestamp <= now+30);
  if (!login) return null;
  if (identities.length > 1) {
    const signedInAt = Date.parse(matched.last_sign_in_at ?? '')/1000;
    if (!Number.isFinite(signedInAt) || Math.abs(signedInAt-login.timestamp) > 5 ||
      !identities.every(i => i === matched || Date.parse(i.last_sign_in_at ?? '')/1000 < signedInAt-5)) return null;
  }
  return user.id;
}

async function readForm(request: Request): Promise<Args | null> {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json' || !request.body) return null;
  const reader = request.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0, raw = '';
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 4096) { await reader.cancel(); return null; }
      raw += decoder.decode(value, {stream:true});
    }
    const parsed = JSON.parse(raw + decoder.decode());
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch { return null; } finally { reader.releaseLock(); }
}
export function webWithdrawalHandler(backend: WebWithdrawalBackend, origin: string) {
  return async (request: Request) => {
    const headers = { 'Access-Control-Allow-Origin':origin, 'Access-Control-Allow-Methods':'POST, OPTIONS',
      'Access-Control-Allow-Headers':'content-type, apikey, authorization', 'Cache-Control':'no-store', 'Vary':'Origin',
      'X-Content-Type-Options':'nosniff' };
    const json = (status: number, body: unknown) => Response.json(body, {status, headers});
    if (request.headers.has('origin') && request.headers.get('origin') !== origin) return json(403, {error:'forbidden'});
    if (request.method === 'OPTIONS') return new Response(null, {status:204, headers});
    if (request.method !== 'POST') return json(405, {error:'method'});
    const form = await readForm(request);
    if (!form) return json(400, {error:'invalid_form'});
    try {
      if (form.action === 'submit') {
        if (form.confirm !== true || !providers.includes(String(form.provider)) || !matches(form.lookup, secret) ||
          !matches(form.proof, secret) || form.proof === form.lookup || typeof form.reason !== 'string' ||
          form.reason.length > 500 || typeof form.email !== 'string' || form.email.length > 254 ||
          (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))) return json(400, {error:'invalid_form'});
        const id = await backend.rpc('web_withdraw_submit', {p_lookup:await digest(form.lookup),p_proof:await digest(form.proof),
          p_provider:form.provider,p_reason:form.reason.trim() || null,p_email:form.email.trim() || null,
          p_bucket:await backend.rateBucket(request)});
        return json(200, {ticket:id});
      }
      if (form.action === 'status' && matches(form.lookup, secret)) {
        const result = await backend.rpc('web_withdraw_status', {p_lookup:await digest(form.lookup)});
        return result ? json(200, result) : json(404, {error:'unavailable'});
      }
      if (form.action !== 'verify' && form.action !== 'choose') return json(400, {error:'invalid_form'});
      if (!matches(form.ticket,ticket) || !matches(form.proof,secret) || !providers.includes(String(form.provider)) ||
        (form.action === 'choose' && (!matches(form.quoteId,ticket) || !['refund','without_refund'].includes(String(form.choice))))) {
        return json(400, {error:'invalid_form'});
      }
      const token = /^Bearer ([^\s]+)$/.exec(request.headers.get('authorization') || '')?.[1];
      const owner = token && await backend.socialOwner(token, String(form.provider));
      if (!owner) return json(401, {error:'social_verification_required'});
      const result = await backend.rpc('web_withdraw_applicant', {p_ticket:form.ticket,p_proof:await digest(form.proof),
        p_owner:owner,p_provider:form.provider,p_choice:form.action === 'choose' ? form.choice : null,
        p_quote_id:form.action === 'choose' ? form.quoteId : null});
      return json(200,result);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message === 'rate_limited') return json(429,{error:'rate_limited'});
      if (message === 'quote_changed') return json(409,{error:'quote_changed'});
      if (['identity_mismatch','query returned no rows'].includes(message) || message.includes('withdrawal_owner')) return json(403,{error:'unavailable'});
      return json(503,{error:'retry'});
    }
  };
}
