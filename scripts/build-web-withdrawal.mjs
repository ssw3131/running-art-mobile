import { cp, mkdir, writeFile } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { oauthRequest, signInProviderLabels } from '../src/modules/auth/providers.ts';
const [target] = process.argv.slice(2);
if (!target) throw Error('Pass a staging directory for the policy website');
const url = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL || '');
const local = ['127.0.0.1','localhost'].includes(url.hostname);
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
if (url.username || url.password || url.search || url.hash || url.pathname !== '/' || (!local && url.protocol !== 'https:') ||
  (!/^sb_publishable_[\w-]+$/.test(key) && !(local && key.split('.').length === 3 && JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role === 'anon'))) {
  throw Error('Expected a public project URL and publishable key');
}
const output = resolve(target), assets = join(output,'withdrawal-assets');
await mkdir(assets,{recursive:true});
await cp(new URL('../web/withdrawal/delete-account.html',import.meta.url),join(output,'delete-account.html'));
for (const file of ['page.js','style.css']) await cp(new URL('../web/withdrawal/'+file,import.meta.url),join(assets,file));
await cp(new URL('../node_modules/@supabase/supabase-js/dist/umd/supabase.js',import.meta.url),join(assets,'supabase.js'));
const queryParams = Object.fromEntries(Object.keys(signInProviderLabels).map(provider =>
  [provider, oauthRequest(provider).options.queryParams ?? {}]));
await writeFile(join(assets,'config.js'),'window.WITHDRAWAL_CONFIG = '+JSON.stringify({url:url.origin,key,queryParams})+';\n');
console.log('Built delete-account.html and withdrawal-assets.');
