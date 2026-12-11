import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';

const page = new URL('../web/withdrawal/',import.meta.url);
const html = await readFile(new URL('delete-account.html',page),'utf8');
const script = await readFile(new URL('page.js',page),'utf8');
const root = 'https://policy.example.invalid/delete-account';
for (const [provider,params] of [['google',{prompt:'consent select_account'}],['kakao',{scope:'profile_nickname profile_image',prompt:'login'}],['custom:naver',{auth_type:'reauthenticate'}]]) {
test(provider+' request, copy, OAuth return, paid choice and read-only result in a second browser', async t => {
  const folder = await mkdtemp(join(tmpdir(),'runpen-withdrawal-test-'));
  t.after(() => rm(folder,{recursive:true,force:true}));
  execFileSync(process.execPath,['scripts/build-web-withdrawal.mjs',folder],{env:{...process.env,
    EXPO_PUBLIC_SUPABASE_URL:'https://project.example.invalid',EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_qa'}});
  const config = await readFile(join(folder,'withdrawal-assets','config.js'),'utf8');
  let submitted,verified=false,chosen=false,redirect,copied;
  let unavailable = provider === 'google';
  const ticket = '6588bb93-eb6d-48e2-a36c-de02531db1da';
  const quoteId = '31ad2776-34e8-46b2-8ebd-3fca64ff08f4';
  async function open(url,previous) {
    const dom = new JSDOM(html,{url,runScripts:'outside-only'});
    t.after(() => dom.window.close());
    const w = dom.window;
    if (previous) for (const store of ['sessionStorage','localStorage']) {
      for (const key of Object.keys(previous[store])) w[store].setItem(key,previous[store].getItem(key));
    }
    w.eval(config);
    w.supabase={createClient:() => ({auth:{
      signInWithOAuth:async options => {redirect=options;return {};},
      exchangeCodeForSession:async () => ({data:{session:{access_token:'fixture'},user:{user_metadata:{name:'테스트 회원'}}}}),
    }})};
    w.navigator.clipboard={writeText:async value => {copied=value;}};
    w.fetch=async (_url,init) => {
      const args=JSON.parse(init.body);
      if (args.action==='submit') { submitted=args; return Response.json({ticket}); }
      if (args.action==='status') {
        assert.equal(args.lookup,submitted.lookup);
        if (unavailable) { unavailable=false; return new Response(null,{status:503}); }
        return Response.json({ticket,state:verified?'verified':'received',provider,awaitingChoice:verified&&!chosen});
      }
      assert.equal(args.proof,submitted.proof);
      assert.equal(init.headers.Authorization,'Bearer fixture');
      if (args.action==='choose') {assert.equal(args.choice,'refund');assert.equal(args.quoteId,quoteId);chosen=true;}
      else {assert.equal(args.action,'verify');verified=true;}
      return Response.json({quoteId,quote:{generation:1,save:0,refundKrw:123,items:[{generation:1,save:0,refundKrw:123}]},choice:null});
    };
    w.eval(script);
    await new Promise(resolve=>setImmediate(resolve));
    return w;
  }
  const first=await open(root), el=(w,id)=>w.document.getElementById(id);
  el(first,'provider').value=provider;el(first,'confirm').checked=true;
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  el(first,'application').requestSubmit(); await tick();
  assert.equal(submitted.email,'');assert.equal(submitted.reason,'');assert.notEqual(submitted.lookup,submitted.proof);
  if (provider === 'google') {
    assert.equal(el(first,'ticket').textContent,ticket);
    assert.equal(el(first,'result').hidden,false);
    el(first,'refresh').click();await tick();
  }
  assert.equal(el(first,'stage').textContent,'접수');
  el(first,'copy-ticket').click();await tick();assert.equal(copied,ticket);
  el(first,'copy').click();await tick();const link=copied;
  assert.equal(link,root+'#r='+submitted.lookup);assert.ok(!link.includes(submitted.proof));
  const viewer=await open(link);
  assert.equal(el(viewer,'ticket').textContent,ticket);assert.equal(el(viewer,'login').hidden,true);
  el(first,'login').click();await tick();
  assert.equal(redirect.provider,provider);assert.equal(redirect.options.redirectTo,root);
  assert.deepEqual(JSON.parse(JSON.stringify(redirect.options.queryParams)),params);
  const callback=await open(root+'?code=local-test',first);
  assert.equal(callback.location.href,link);assert.equal(el(callback,'identity').hidden,false);
  assert.equal(verified,false);
  el(callback,'verify').click();await tick();
  assert.equal(el(callback,'stage').textContent,'본인 확인');assert.equal(el(callback,'settlement').hidden,false);
  assert.match(el(callback,'orders').textContent,/123원/);
  el(callback,'settlement').querySelector('[value=refund]').checked=true;
  el(callback,'settlement').requestSubmit();await tick();
  assert.equal(chosen,true);
  const after=await open(link);
  assert.equal(el(after,'settlement').hidden,true);assert.equal(el(after,'balance').textContent,'');
});
}
