import { createClient } from '@supabase/supabase-js';
import { digest, webWithdrawalHandler } from './handler.ts';
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response>): void };
const url = Deno.env.get('SUPABASE_URL');
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const origin = Deno.env.get('WEB_WITHDRAWAL_ORIGIN');
const salt = Deno.env.get('ACCOUNT_DELETION_RECEIPT_KEY');
Deno.serve(async request => {
  if (!url || !key || !salt || !origin) return new Response(null,{status:503});
  const admin = createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
  return webWithdrawalHandler({
    async rpc(name,args) {
      const {data,error} = await admin.rpc(name,args);
      if (error) throw new Error(error.message);
      return data;
    },
    async socialOwner(token,provider) {
      const {data,error} = await admin.auth.getUser(token);
      if (error || !data.user || data.user.is_anonymous || !data.user.identities?.some(i => i.provider === provider)) return null;
      // Only inspect AMR after Auth has validated this exact bearer. Refreshed,
      // password-only or anonymous sessions do not prove a recent social login.
      const payload = token.split('.')[1]?.replaceAll('-','+').replaceAll('_','/');
      if (!payload) return null;
      const claims = JSON.parse(atob(payload)) as {sub?:string;amr?:{method:string;timestamp:number}[]};
      const now = Date.now()/1000;
      const identities = data.user.identities.filter(i => i.provider !== 'email' && i.provider !== 'phone');
      const matched = identities.find(i => i.provider === provider);
      const providerTime = Date.parse(matched?.last_sign_in_at ?? '') / 1000;
      return claims.sub === data.user.id && claims.amr?.some(entry =>
        entry.method === 'oauth' && entry.timestamp >= now-900 && entry.timestamp <= now+30 &&
        (identities.length === 1 || (Math.abs(providerTime-entry.timestamp) <= 5 &&
          identities.every(i => i === matched || Date.parse(i.last_sign_in_at ?? '') / 1000 < providerTime-5)))) ? data.user.id : null;
    },
    async rateBucket(req) {
      const source = req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unavailable';
      return digest([salt,'web-withdraw-rate',new Date().toISOString().slice(0,10),source].join('/'));
    },
  },origin)(request);
});
