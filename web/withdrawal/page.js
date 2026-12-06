const el = id => document.getElementById(id);
const stages = {received:'접수',verified:'본인 확인',processing:'처리 중',completed:'완료'};
const providerNames = {google:'Google',kakao:'카카오','custom:naver':'네이버'};
const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2,'0')).join('');
const pendingKey = 'runpen-withdraw-pending', returnKey = 'runpen-withdraw-return';
let api, auth, lookup, record, proof, quoteId, session;
const say = text => { el('message').textContent = text; };
function canonical() { return location.origin + '/delete-account'; }
function linkFor(value) { return canonical() + '#r=' + value; }
function action(element, task) {
  element.addEventListener(element.tagName === 'FORM' ? 'submit' : 'click', async event => {
    event.preventDefault();
    const button = element.tagName === 'FORM' ? element.querySelector('button[type=submit]') : element;
    if (button.disabled) return;
    button.disabled = true; say('');
    try { await task(); } catch (err) { say(err.message || '요청을 처리하지 못했습니다. 다시 시도해 주세요.'); }
    finally { button.disabled = false; }
  });
}
async function call(body, bearer) {
  const headers = {'Content-Type':'application/json',apikey:window.WITHDRAWAL_CONFIG.key};
  if (bearer) headers.Authorization = 'Bearer ' + bearer;
  const res = await fetch(api,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'});
  if (res.ok) return res.json();
  if (res.status === 401) throw Error('소셜 계정 확인 시간이 지났습니다. 다시 본인 확인을 진행해 주세요.');
  if (res.status === 403) throw Error('접수 계정과 일치하는지 확인해 주세요. 도움이 필요하면 접수번호로 문의해 주세요.');
  if (res.status === 404) throw Object.assign(Error('조회 링크가 잘못됐거나 조회 기간이 끝났습니다.'),{status:404});
  if (res.status === 409) throw Error('이용권 안내가 갱신됐습니다. 본인 확인 후 최신 금액을 확인해 주세요.');
  if (res.status === 429) throw Error('접수가 많습니다. 잠시 후 다시 시도해 주세요.');
  throw Error('지금 신청 상태를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.');
}
function showReceipt(ticket) {
  el('apply').hidden = true;
  el('result').hidden = false;
  el('ticket').textContent = ticket || '조회 중';
  el('stage').textContent = '조회 중';
  el('link').value = linkFor(lookup);
  el('copy-ticket').hidden = !ticket;
}
async function refresh() {
  if (el('result').hidden) showReceipt(null);
  try { record = await call({action:'status',lookup}); }
  catch (error) { if (error.status === 404) el('result').hidden = true; throw error; }
  proof = localStorage.getItem('runpen-withdraw-proof/' + record.ticket);
  el('copy-ticket').hidden = false;
  el('ticket').textContent = record.ticket;
  el('stage').textContent = stages[record.state];
  el('link').value = linkFor(lookup);
  el('next').textContent = ({
    received:(record.acknowledged ? '운영자가 신청을 확인했습니다. ' : '') + '가입에 사용한 계정으로 본인임을 확인해 주세요.',
    verified:record.awaitingChoice ? '잔여 이용권 안내가 도착했습니다. 본인 확인 후 선택을 저장해 주세요.' : '운영자가 접수 내용을 검토합니다.',
    processing:'운영자가 계정과 파일 삭제를 처리하고 있습니다.',
    completed:'계정 삭제가 완료됐습니다.',
  })[record.state];
  if (!proof && ['received','verified'].includes(record.state)) el('next').textContent += ' 신청한 브라우저를 이용하거나 접수번호로 문의해 주세요.';
  el('login').hidden = !proof || !['received','verified'].includes(record.state);
  el('login').textContent = providerNames[record.provider] + ' 계정으로 본인 확인';
  el('identity').hidden = true; el('settlement').hidden = true;
  if (record.state === 'completed') localStorage.removeItem('runpen-withdraw-proof/' + record.ticket);
}
async function applicant(kind, extra = {}) {
  return call({action:kind,ticket:record.ticket,provider:record.provider,proof,...extra},session?.access_token);
}
function displayQuote(result) {
  quoteId = result.quoteId;
  if (!result.quote || !quoteId || !(result.quote.generation || result.quote.save || result.quote.refundKrw)) return;
  el('settlement').hidden = false;
  el('balance').textContent = '생성권 ' + result.quote.generation + '회 · 저장권 ' + result.quote.save +
    '회 · 예상 환불액 ' + result.quote.refundKrw.toLocaleString('ko-KR') + '원';
  el('orders').replaceChildren(...result.quote.items.map(item => {
    const row = document.createElement('li');
    row.textContent = '생성권 ' + item.generation + '회 · 저장권 ' + item.save + '회 · 예상 환불액 ' + item.refundKrw.toLocaleString('ko-KR') + '원';
    return row;
  }));
  for (const radio of el('settlement').elements) if (radio.name === 'choice') radio.checked = radio.value === result.choice;
}
async function boot() {
  const config = window.WITHDRAWAL_CONFIG;
  api = config.url + '/functions/v1/web-withdrawal';
  auth = window.supabase.createClient(config.url,config.key,{auth:{flowType:'pkce',persistSession:true,
    detectSessionInUrl:false,autoRefreshToken:false,storage:sessionStorage,storageKey:'runpen-withdraw-auth'}}).auth;
  action(el('application'),async () => {
    let attempt = JSON.parse(sessionStorage.getItem(pendingKey) || 'null');
    if (!attempt) {
      attempt = {lookup:secret(),proof:secret()};
      sessionStorage.setItem(pendingKey,JSON.stringify(attempt));
    }
    const response = await call({action:'submit',...attempt,provider:el('provider').value,reason:el('reason').value,
      email:el('email').value,confirm:el('confirm').checked});
    lookup = attempt.lookup;
    localStorage.setItem('runpen-withdraw-proof/' + response.ticket,attempt.proof);
    history.replaceState(null,'',linkFor(lookup));
    sessionStorage.removeItem(pendingKey);
    showReceipt(response.ticket);
    el('application').reset(); await refresh();
  });
  el('application').querySelector('button[type=submit]').disabled = false;
  action(el('copy-ticket'),async () => {
    try { await navigator.clipboard.writeText(el('ticket').textContent); say('접수번호를 복사했습니다.'); }
    catch { say('화면에 표시된 접수번호를 선택해 복사해 주세요.'); }
  });
  action(el('copy'),async () => {
    try { await navigator.clipboard.writeText(el('link').value); say('조회 링크를 복사했습니다.'); }
    catch { el('link').select(); say('선택된 링크를 복사해 주세요.'); }
  });
  action(el('refresh'),refresh);
  action(el('login'),async () => {
    sessionStorage.setItem(returnKey,lookup);
    const {error} = await auth.signInWithOAuth({provider:record.provider,options:{redirectTo:canonical(),
      queryParams:config.queryParams[record.provider]}});
    if (error) throw Error('소셜 계정 확인을 시작하지 못했습니다.');
  });
  action(el('verify'),async () => {
    const data = await applicant('verify');
    await refresh(); displayQuote(data); say('본인 확인이 완료됐습니다.');
  });
  action(el('settlement'),async () => {
    await applicant('choose',{quoteId,choice:new FormData(el('settlement')).get('choice')});
    await refresh(); say('선택을 저장했습니다. 운영자가 탈퇴를 처리합니다.');
  });
  const current = new URL(location.href);
  const returning = current.searchParams.has('code') || current.searchParams.has('error') || /(?:^#|&)error=/.test(current.hash);
  lookup = returning ? sessionStorage.getItem(returnKey) : new URLSearchParams(current.hash.slice(1)).get('r');
  if (returning) {
    sessionStorage.removeItem(returnKey);
    history.replaceState(null,'',lookup ? linkFor(lookup) : canonical());
  }
  if (!lookup && !returning) return;
  if (!/^[a-f0-9]{64}$/.test(lookup || '')) throw Error('신청한 브라우저에서 원래의 조회 링크를 열어 주세요.');
  await refresh();
  if (returning && proof && !el('login').hidden) {
    const code = current.searchParams.get('code');
    if (!code) throw Error('본인 확인이 취소됐습니다. 다시 시도할 수 있습니다.');
    const {data,error} = await auth.exchangeCodeForSession(code);
    if (error || !data.session) throw Error('본인 확인이 만료됐습니다. 다시 시도해 주세요.');
    session = data.session;
    el('who').textContent = (data.user?.user_metadata?.name || data.user?.email || providerNames[record.provider]) + ' 계정으로 확인하시겠어요?';
    el('identity').hidden = false;
  }
}
window.addEventListener('hashchange',() => location.reload());
document.addEventListener('DOMContentLoaded',() => {
  boot().catch(error => { if (!api || !auth) el('application').querySelector('button').disabled = true;
    say(auth ? error.message : '탈퇴 신청 서비스를 불러올 수 없습니다. 고객지원 이메일로 문의해 주세요.'); });
});
