const $ = id => document.getElementById(id);
let users = [], grantUser = null, grantRequest = null, epoch = 0, listRun = 0, inquiryRun = 0, noticeTimer;
const count = value => value == null ? '–' : Number(value).toLocaleString('ko-KR');
const date = value => value ? new Intl.DateTimeFormat('ko-KR', { dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Seoul' }).format(new Date(value)) : '–';
const text = (id, value) => { $(id).textContent = value; };
function busy(form, state) { for (const element of form.elements) element.disabled = state; }
function toast(message) {
  clearTimeout(noticeTimer); text('notice',message); $('notice').hidden=false;
  noticeTimer=setTimeout(()=>{ $('notice').hidden=true; },3500);
}
async function api(path, data={}) {
  const response = await fetch('/api/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
  if (!response.ok) {
    const result=await response.json().catch(()=>({}));
    const error=new Error(result.error || '요청 결과를 확인할 수 없습니다. 다시 시도하세요.');
    error.status=response.status;
    if(response.status===401 && !['login','verify','session'].includes(path)) showLogin(path==='grant'?'관리자 로그인이 만료되었습니다. 재로그인 후 잔여 사용권을 확인하고 지급하세요.':'관리자 로그인이 만료되었습니다.');
    throw error;
  }
  return response.json();
}
function clearAdmin() {
  epoch++; listRun++; inquiryRun++; users=[]; grantUser=null; grantRequest=null;
  $('user-rows').replaceChildren(); $('inquiry-rows').replaceChildren();
  for(const id of ['total-users','total-generation','total-saves','total-inquiries']) text(id,'–');
  for(const id of ['user-state','inquiry-state','inquiry-meta','inquiry-title','inquiry-body','grant-target','grant-error']) text(id,'');
  for(const id of ['grant-dialog','inquiry-dialog']) if($(id).open) $(id).close();
  $('grant-form').reset(); busy($('grant-form'),false); $('notice').hidden=true;
}
function showLogin(message='') {
  clearAdmin(); $('admin').hidden=true; $('logout').hidden=true; $('login').hidden=false;
  $('login-form').hidden=false; $('mfa-form').hidden=true; $('mfa-form').reset(); $('secret').hidden=true; text('secret','');
  busy($('login-form'),false); busy($('mfa-form'),false); text('login-error',message);
}
function showAdmin() {
  $('login').hidden=true; $('admin').hidden=false; $('logout').hidden=false;
  $('login-form').reset(); $('mfa-form').reset(); text('secret',''); $('secret').hidden=true;
  tab('users');
}
$('login-form').addEventListener('submit',async e=>{
  e.preventDefault(); const f=e.currentTarget,d=Object.fromEntries(new FormData(f));
  busy(f,true); text('login-error','');
  try{
    const result=await api('login',d);
    f.reset(); f.hidden=true; $('mfa-form').hidden=false;
    $('enroll-help').hidden=!result.secret; $('secret').hidden=!result.secret;
    text('secret',result.secret||''); $('mfa-form').elements.code.focus();
  }catch(err){ text('login-error',err.message); }finally{ busy(f,false); }
});
$('mfa-form').addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget,d=Object.fromEntries(new FormData(f));
  busy(f,true); text('login-error','');
  try{await api('verify',d);showAdmin();}catch(err){text('login-error',err.message);f.reset();}finally{busy(f,false);}
});
async function logout(){
  try{await api('logout');}catch{ /* local screen cleared even if server is unavailable */ }
  showLogin();
}
$('logout').addEventListener('click',logout); $('cancel-login').addEventListener('click',logout);
function tab(name) {
  for(const button of document.querySelectorAll('nav button')) button.setAttribute('aria-selected',String(button.dataset.tab===name));
  $('users').hidden=name!=='users'; $('inquiries').hidden=name!=='inquiries';
  if(name==='users') loadUsers(); else loadInquiries();
}
for(const button of document.querySelectorAll('nav button')) button.addEventListener('click',()=>tab(button.dataset.tab));
function cell(row,value,klass='') {const td=row.insertCell();td.textContent=value??'–';if(klass)td.className=klass;return td;}
function buttonCell(row,label,onClick,disabled=false) {
  const td=row.insertCell(),button=document.createElement('button');
  button.className='quiet';button.textContent=label;button.disabled=disabled;button.addEventListener('click',onClick);td.append(button);
}
function renderUsers(){
  const sort=$('sort').value, list=[...users].sort((a,b)=>{
    const n=v=>v==null?-Infinity:sort.endsWith('_at')?Date.parse(v):Number(v);
    return n(b[sort])-n(a[sort])||a.owner_id.localeCompare(b.owner_id);
  });
  $('user-rows').replaceChildren();
  for(const user of list){
    const row=$('user-rows').insertRow();
    cell(row,user.owner_id,'id');cell(row,user.email);cell(row,date(user.joined_at));cell(row,date(user.last_login_at));
    for(const key of ['generation_used','save_used','generation_left','save_left'])cell(row,count(user[key]),'number');
    buttonCell(row,'지급',()=>openGrant(user),!user.grantable);
  }
  text('user-state',list.length?list.length+'명의 가입자':'가입한 사용자가 없습니다.');
}
async function loadUsers(){
  const run=++listRun, current=epoch;
  text('user-state','조회 중…'); $('refresh-users').disabled=true; $('user-rows').replaceChildren(); users=[];
  try{
    const result=await api('users');
    if(current!==epoch||run!==listRun)return;
    users=result.users;
    for(const key of ['users','generation','saves','inquiries'])text('total-'+key,count(result.summary[key]));
    renderUsers();
  }catch(err){if(current===epoch&&run===listRun)text('user-state',err.message);}
  finally{if(run===listRun)$('refresh-users').disabled=false;}
}
$('refresh-users').addEventListener('click',loadUsers); $('sort').addEventListener('change',renderUsers);
function openGrant(user) {
  grantUser=user;grantRequest=null;$('grant-form').reset();busy($('grant-form'),false);
  text('grant-target',(user.email||'–')+' · '+user.owner_id);
  text('grant-current-g',count(user.generation_left));text('grant-current-s',count(user.save_left));
  text('grant-error','');text('grant-submit','지급하기');text('cancel-grant','취소');$('grant-dialog').showModal();
}
$('cancel-grant').addEventListener('click',()=>{
  if(grantRequest&&!window.confirm('지급 결과가 확인되지 않았습니다. 닫은 뒤 잔여 사용권을 확인하고 중복 지급하지 않도록 주의하세요.'))return;
  grantRequest=null;$('grant-dialog').close();loadUsers();
});
$('grant-dialog').addEventListener('cancel',e=>{if(grantRequest)e.preventDefault();});
$('grant-form').addEventListener('submit',async e=>{
  e.preventDefault();
  if(!grantUser)return;
  if(!grantRequest){
    const f=new FormData(e.currentTarget);
    const generation=Number(f.get('generation')),saves=Number(f.get('saves')),reason=String(f.get('reason')).trim();
    if(generation+saves<=0||!reason){text('grant-error','1회 이상 지급할 수량과 사유를 입력하세요.');return;}
    if(!window.confirm('선택한 사용자에게 생성권 '+generation+'회, 저장권 '+saves+'회를 지급할까요?'))return;
    grantRequest={request_id:crypto.randomUUID(),owner_id:grantUser.owner_id,generation,saves,reason};
  }
  const f=e.currentTarget,current=epoch;busy(f,true);text('grant-error','지급 처리 중…');
  try{
    const result=await api('grant',grantRequest);
    if(current!==epoch)return;
    if(!result.granted)throw Error('지급 결과를 확인할 수 없습니다.');
    grantRequest=null;$('grant-dialog').close();toast('사용권 지급 완료');await loadUsers();
  }catch(err){
    if(current!==epoch)return;
    if([400,409].includes(err.status)){grantRequest=null;busy(f,false);text('grant-error',err.message);text('grant-submit','지급하기');text('cancel-grant','취소');}
    else{text('grant-error',err.message+' 동일 요청으로 다시 확인하세요.');text('grant-submit','동일 요청 재시도');$('grant-submit').disabled=false;text('cancel-grant','닫기');$('cancel-grant').disabled=false;}
  }finally{if(current===epoch&&!grantRequest)busy(f,false);}
});
async function loadInquiries(){
  const run=++inquiryRun,current=epoch;text('inquiry-state','조회 중…');$('refresh-inquiries').disabled=true;
  try{
    const result=await api('inquiries');if(current!==epoch||run!==inquiryRun)return;
    $('inquiry-rows').replaceChildren();
    for(const item of result){
      const row=$('inquiry-rows').insertRow();
      cell(row,item.id,'id');cell(row,(item.email||'–')+' / '+item.owner_id,'id');
      cell(row,item.category);cell(row,item.title);cell(row,date(item.received_at));
      buttonCell(row,'보기',()=>openInquiry(item));
    }
    text('inquiry-state',result.length?result.length+'건의 문의':'접수된 문의가 없습니다.');
  }catch(err){if(current===epoch&&run===inquiryRun)text('inquiry-state',err.message);}
  finally{if(run===inquiryRun)$('refresh-inquiries').disabled=false;}
}
let detailRun=0;
async function openInquiry(item){
  const current=epoch,run=++detailRun;
  text('inquiry-meta','조회 중…');text('inquiry-title','');text('inquiry-body','');
  $('inquiry-dialog').showModal();
  try{
    const result=await api('inquiry',{owner_id:item.owner_id,id:item.id});
    if(current!==epoch||run!==detailRun||!$('inquiry-dialog').open)return;
    text('inquiry-meta',[result.category,date(result.received_at),result.email||'–',result.owner_id,result.id].join(' · '));
    text('inquiry-title',result.title);text('inquiry-body',result.body);
  }catch(err){if(current===epoch&&run===detailRun&&$('inquiry-dialog').open)text('inquiry-body',err.message);}
}
$('refresh-inquiries').addEventListener('click',loadInquiries);
$('close-inquiry').addEventListener('click',()=>$('inquiry-dialog').close());
$('inquiry-dialog').addEventListener('close',()=>{detailRun++;text('inquiry-meta','');text('inquiry-title','');text('inquiry-body','');});
api('session').then(result=>{if(result.authenticated)showAdmin();else showLogin();}).catch(()=>showLogin());
