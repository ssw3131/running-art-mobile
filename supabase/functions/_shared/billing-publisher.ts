import { base64, from64 } from './billing-consumption.ts';
import { BillingError, billingPackage } from './billing-model.ts';
const encoder = new TextEncoder();
const url64 = (bytes: Uint8Array) => base64(bytes).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
export function publisherIdentity(email: string, privateKey: string, fetcher: typeof fetch = fetch) {
  let cached = '', until = 0;
  const endpoint = 'https://oauth2.googleapis.com/token';
  return async () => {
    const now = Math.floor(Date.now()/1000);
    if (cached && now < until) return cached;
    const claims = {iss:email,scope:'https://www.googleapis.com/auth/androidpublisher',aud:endpoint,iat:now,exp:now+3600};
    const unsigned = [ {alg:'RS256',typ:'JWT'}, claims ].map(part=>url64(encoder.encode(JSON.stringify(part)))).join('.');
    const der = from64(privateKey.replace(/-----[^-]+-----|\s+/g,''));
    const key = await crypto.subtle.importKey('pkcs8',der,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(unsigned));
    const response = await fetcher(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:unsigned+'.'+url64(new Uint8Array(signature))})});
    if (!response.ok) throw new BillingError('store_unavailable');
    const data=await response.json();
    if (typeof data.access_token!=='string' || !data.access_token || !Number.isFinite(data.expires_in)) throw new BillingError('store_unavailable');
    cached=data.access_token; until=now+Math.min(3600,data.expires_in)-60;
    return cached;
  };
}
export function publisherConsumer(accessToken: () => Promise<string>, fetcher: typeof fetch = fetch) {
  return async (product: string, token: string) => {
    const url = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'+billingPackage+'/purchases/products/'
      +encodeURIComponent(product)+'/tokens/'+encodeURIComponent(token)+':consume';
    const response = await fetcher(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{authorization:'Bearer '+await accessToken()}});
    if (!response.ok) throw new BillingError('store_unavailable');
  };
}
