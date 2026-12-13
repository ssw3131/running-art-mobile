import { createBillingBackend } from '../_shared/billing-backend.ts';
import { createDelivery } from '../_shared/billing-consumption.ts';
import { createOrderReader, createGooglePurchaseReader } from '../_shared/billing-google.ts';
import { createBillingHandler } from '../_shared/billing-handler.ts';
import { publisherConsumer, publisherIdentity } from '../_shared/billing-publisher.ts';
declare const Deno: { env: {get(key:string): string | undefined}; serve(f:(req:Request)=>Promise<Response>):void };
const env = (name:string)=>Deno.env.get(name) ?? '';
const root=env('SUPABASE_URL');
const production=!!root && env('BILLING_MODE')==='production' && root===env('BILLING_PRODUCTION_PROJECT_URL') && root!==env('BILLING_TEST_PROJECT_URL');
const enabled=production || env('BILLING_MODE')==='checkout-test-only' && !!root && root===env('BILLING_TEST_PROJECT_URL');
const backend=createBillingBackend({production,url:root,serviceKey:env('SUPABASE_SERVICE_ROLE_KEY')});
const credential=enabled ? JSON.parse(env('BILLING_GOOGLE_SERVICE_ACCOUNT')) : {};
const token=publisherIdentity(credential.client_email,credential.private_key);
const read=createGooglePurchaseReader(token);
const delivery=enabled ? createDelivery(backend,env('BILLING_TOKEN_KEY_BASE64'),read,publisherConsumer(token),production) : undefined;
const workerKey=env('BILLING_WORKER_KEY');
if(enabled && (workerKey.length<32 || !credential.client_email || !credential.private_key)) throw new Error('billing_unconfigured');
const handler=createBillingHandler({backend,readGoogle:read,deliver:delivery?.deliver,readOrder:createOrderReader(token),
  pauseSales:production && env('BILLING_SALES_ENABLED')!=='true',
  mode:production?'production':enabled?'checkout-test-only':'disabled',
  testOwners:production?[]:env('BILLING_TEST_OWNERS').split(',').map(id=>id.trim()),accountKey:env('BILLING_ACCOUNT_KEY'),
  products:enabled?JSON.parse(env('BILLING_PRODUCTS')):[]});
Deno.serve(async request=>{
  if (new URL(request.url).pathname.endsWith('/consume')) {
    if (!delivery || request.method!=='POST' || request.headers.get('authorization')!=='Bearer '+workerKey) return new Response(null,{status:403});
    try { return Response.json(await delivery.retry(null)); } catch { return new Response(null,{status:503}); }
  }
  return handler(request);
});
