import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import { packCatalog, type Pack, type PackId } from './catalog';
import { parsePurchaseHistory, parsePurchaseReceipt } from './purchases';

type PlayNative = {
  internalTest:boolean; production:boolean;
  prices(products:string[]):Promise<Record<string,number>>;
  owned(account:string):Promise<string[]>;
  buy(product:string, account:string, price:number):Promise<string[]>;
  addListener(event:'purchasesUpdated', listener:(e:{tokens:string[]})=>void):{remove():void};
};
const native = Platform.OS==='android' ? requireOptionalNativeModule<PlayNative>('RunPenPlayBilling') : null;
export const playProduction = native?.production===true;
export const playEnabled = playProduction || native?.internalTest===true;
async function request(owner:string, body:object) {
  const {authClient,authentication}=await import('../auth/runtime');
  if (!playEnabled || !authClient || authentication.getSnapshot().account?.id!==owner) throw new Error('billing_disabled');
  const result=await authClient.functions.invoke('billing',{body,timeout:30000});
  if (result.error || result.data?.error || authentication.getSnapshot().account?.id!==owner) throw new Error('billing_unavailable');
  return result.data;
}
export async function checkoutContext(owner:string, restore=false) {
  const value=await request(owner,{action:'context'});
  if ((value?.production===true)!==playProduction || (!restore && value?.checkoutEnabled!==true) || typeof value.obfuscatedAccountId!=='string' || !/^[0-9a-f]{64}$/.test(value.obfuscatedAccountId)
    || !Array.isArray(value.products)) throw new Error('billing_unavailable');
  const products=new Map<PackId,string>();
  for (const product of value.products) {
    if (!packCatalog.some(pack=>pack.id===product?.packId) || typeof product.productId!=='string'
      || !/^[a-z0-9][a-z0-9._]{0,149}$/.test(product.productId) || products.has(product.packId)) throw new Error('billing_unavailable');
    products.set(product.packId,product.productId);
  }
  if (playProduction && !restore) {
    if (!native || products.size!==packCatalog.length) throw new Error('billing_unavailable');
    const prices=await native.prices([...products.values()]);
    for (const pack of packCatalog) {
      if (prices[products.get(pack.id)!]!==pack.priceKrw) products.delete(pack.id);
    }
    const {authentication}=await import('../auth/runtime');
    if (authentication.getSnapshot().account?.id!==owner) throw new Error('billing_disabled');
  }
  return {account:value.obfuscatedAccountId as string,products};
}
async function verify(owner:string, token:string) {
  const row=parsePurchaseReceipt(await request(owner,{action:'verify',purchaseToken:token}), !playProduction);
  if (row.grant) (await import('../usage/runtime')).usageChanges.emit();
  return row;
}
export async function buyPack(owner:string, pack:Pack) {
  const {products,account}=await checkoutContext(owner);
  const product=products.get(pack.id);
  if (!native || !product) throw new Error('product_unavailable');
  const tokens=await native.buy(product,account,pack.priceKrw);
  for (const token of tokens) {
    const receipt=await verify(owner,token);
    if (receipt.productId===product) return receipt;
  }
  throw new Error('recovery_required');
}
export async function restorePacks(owner:string) {
  if (!native || !playEnabled) return;
  const context=await checkoutContext(owner,true);
  const results=await Promise.allSettled((await native.owned(context.account)).map(token=>verify(owner,token)));
  if (results.some(r=>r.status==='rejected')) throw new Error('recovery_required');
}
export async function packHistory(owner:string, cursor:string|null=null) {
  return parsePurchaseHistory(await request(owner,{action:'history',cursor}), !playProduction);
}
export function listenForPurchases(owner:string) {
  return native?.addListener('purchasesUpdated',({tokens})=>{
    void Promise.allSettled(tokens.map(token=>verify(owner,token)));
  });
}
