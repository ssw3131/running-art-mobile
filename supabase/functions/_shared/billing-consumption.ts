import type { BillingBackend } from './billing-backend.ts';
import { verifyGoogleReceipt } from './billing-google.ts';
import { BillingError, isUuid, object, purchaseTokenHash, type VerifiedReceipt } from './billing-model.ts';

const encoder = new TextEncoder();
export function base64(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)); }
export function from64(value: string) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }

export function createDelivery(backend: BillingBackend, keyBase64: string, read: (token: string) => Promise<unknown>,
  consume: (product: string, token: string) => Promise<void>, production = false) {
  const bytes = from64(keyBase64);
  if (bytes.length !== 32) throw new BillingError('billing_unconfigured');
  const key = crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt','decrypt']);
  async function seal(token: string, hash: string) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt({ name:'AES-GCM', iv, additionalData:encoder.encode(hash) }, await key, encoder.encode(token));
    return base64(iv)+'.'+base64(new Uint8Array(encrypted));
  }
  async function retry(purchase: string | null) {
    const jobs = await backend.claim(purchase);
    const results = await Promise.allSettled(jobs.map(async job => {
      const [iv, body] = job.token_box.split('.');
      const decoded = await crypto.subtle.decrypt({name:'AES-GCM', iv:from64(iv), additionalData:encoder.encode(job.token_hash)}, await key, from64(body));
      const token = new TextDecoder().decode(decoded);
      if (await purchaseTokenHash(token) !== job.token_hash) throw new BillingError('invalid_receipt');
      const receipt = await verifyGoogleReceipt(await read(token), token, job.account_id, [{productId:job.product_id,packId:job.pack_id}],production);
      if (receipt.state === 'pending') throw new BillingError('store_unavailable');
      if (receipt.state === 'verified' && !receipt.consumed) await consume(job.product_id,token);
      await backend.finish(job.purchase_id,receipt.state === 'cancelled');
      return receipt.state === 'cancelled' ? job.purchase_id : null;
    }));
    return { processed: results.filter(item=>item.status==='fulfilled').length, deferred: results.filter(item=>item.status==='rejected').length,
      cancelled:results.flatMap(item=>item.status==='fulfilled' && item.value ? [item.value] : []) };
  }
  return {
    retry,
    async deliver(owner: string, receipt: VerifiedReceipt, token: string) {
      const box = receipt.state==='verified' && !receipt.consumed ? await seal(token,receipt.tokenHash) : null;
      const result = object(await backend.deliver(owner,receipt,box));
      if (result.deliveryState==='granted' && isUuid(result.purchaseId) && !receipt.consumed) {
        // The grant and encrypted retry job are already durable. Consumption failures retry on the worker schedule.
        const disposition=await retry(result.purchaseId).catch(()=>undefined);
        if (disposition?.cancelled.includes(result.purchaseId)) return {...result,state:'cancelled'};
      }
      return result;
    },
  };
}
