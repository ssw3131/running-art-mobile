import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { residualRefundKrw } from '../../src/modules/packs/policy.ts';
import { createDeletionBackend } from '../../supabase/functions/delete-account/backend.ts';
import { deleteVerifiedAccountBatch } from '../../supabase/functions/delete-account/handler.ts';

// The request row, never an operator-provided account argument, supplies the subject.
export async function processRequest(ticket, reference, operate, backend) {
  const owner = await operate(ticket, 'start', {reference});
  if (!owner) return 'completed';
  if (await backend.accountExists(owner)) {
    const state = await deleteVerifiedAccountBatch(backend, owner);
    if (state === 'deleting') return 'processing';
    if (await backend.accountExists(owner)) return 'processing';
  }
  await operate(ticket, 'finish', {});
  return 'completed';
}
// Operators reconcile the original orders with the store and previous refunds.
export function quoteForOrders(orders) {
  if (!Array.isArray(orders)) throw Error('A reconciled orders array is required');
  const seen = new Set();
  const quote = {generation:0,save:0,refundKrw:0,items:[]};
  for (const order of orders) {
    if (!order || typeof order.id !== 'string' || !order.id.trim() || seen.has(order.id)) throw Error('Expected unique order IDs');
    seen.add(order.id);
    const refundKrw = residualRefundKrw(order);
    quote.items.push({generation:order.remaining.generation,save:order.remaining.save,refundKrw});
    quote.refundKrw += refundKrw;
    quote.generation += order.remaining.generation;
    quote.save += order.remaining.save;
  }
  return quote;
}
async function main() {
  const [action,ticket,detailsFile,...rest] = process.argv.slice(2);
  if (!['acknowledge','review','recover','support-choice','process'].includes(action) || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(ticket || '') || rest.length) {
    throw Error('Usage: node scripts/support/web-withdrawal.mjs acknowledge|review|recover|support-choice|process TICKET [details.json]');
  }
  const args = detailsFile ? JSON.parse(await readFile(detailsFile,'utf8')) : {};
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw Error('Expected a JSON object');
  const {SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:key,USAGE_IDENTITY_HMAC_KEY:identityKey} = process.env;
  if (!url || !key || (action === 'process' && (!identityKey || identityKey.length < 32))) throw Error('Operator environment not configured');
  const target = new URL(url);
  if (target.protocol !== 'https:' && !['127.0.0.1','localhost'].includes(target.hostname)) throw Error('HTTPS required');
  const admin = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const operate = async (id,operation,params) => {
    const {data,error} = await admin.rpc('web_withdraw_operator',{p_ticket:id,p_action:operation,p_args:params});
    if (error) throw Error(error.message);
    return data;
  };
  const result = action === 'process'
    ? await processRequest(ticket,args.reference,operate,createDeletionBackend(admin,identityKey))
    : await operate(ticket,action,action === 'review' ? {quote:quoteForOrders(args.orders)} : args);
  console.log(result);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode=1; });
}
