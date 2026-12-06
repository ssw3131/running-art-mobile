import { createClient } from '@supabase/supabase-js';
import { digest, recentSocialOwner, webWithdrawalHandler } from './handler.ts';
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
    socialOwner: (token,provider) => recentSocialOwner(admin.auth,token,provider),
    async rateBucket(req) {
      const source = req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unavailable';
      return digest([salt,'web-withdraw-rate',new Date().toISOString().slice(0,10),source].join('/'));
    },
  },origin)(request);
});
