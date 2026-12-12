import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { View } from 'react-native';
import { AppText, Button } from '@/components/ui';
import { useAuth } from '@/features/auth/use-auth';
import { packHistory, restorePacks } from '@/modules/packs/play';
import { packCatalog } from '@/modules/packs/catalog';
import { purchaseStateLabel, type PurchaseReceipt } from '@/modules/packs/purchases';
import { PackPage } from './PackPage';

export function TestPurchaseHistory() {
  const {account}=useAuth();
  return account ? <History key={account.id} owner={account.id} /> : null;
}
function History({owner}:{owner:string}) {
  const [rows,setRows]=useState<readonly PurchaseReceipt[]>([]),[next,setNext]=useState<string|null>(null);
  const [busy,setBusy]=useState(true),[error,setError]=useState(''),version=useRef(0);
  const read=useCallback(async(cursor:string|null)=>{
    const current=++version.current;setBusy(true);setError('');
    try {
      let restoreFailed=false;
      if (!cursor) await restorePacks(owner).catch(()=>{restoreFailed=true;});
      const page=await packHistory(owner,cursor);
      if(current!==version.current)return;
      setRows(prev=>cursor?[...prev,...page.purchases]:page.purchases);setNext(page.nextCursor);
      if(restoreFailed)setError('Play 구매 복구를 다시 시도해 주세요.');
    } catch {if(current===version.current)setError('구매 내역을 확인하지 못했어요. 다시 시도해 주세요.');}
    finally {if(current===version.current)setBusy(false);}
  },[owner]);
  useFocusEffect(useCallback(()=>{void read(null);return ()=>{version.current++;};},[read]));
  return <PackPage><AppText variant="title">구매 내역</AppText>
    {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
    {!busy && !error && !rows.length && <AppText>구매 기록이 없어요.</AppText>}
    {rows.map(row=><View key={row.purchaseId}><AppText weight="bold">{packCatalog.find(p=>p.id===row.packId)?.name}</AppText>
      <AppText>{purchaseStateLabel(row)}</AppText>
      {row.purchasedAt && <AppText>{new Date(row.purchasedAt).toLocaleDateString('ko-KR')}</AppText>}
      {row.orderId && <AppText selectable>주문번호 {row.orderId}</AppText>}
      {row.grant && <AppText>{row.grant.priceKrw.toLocaleString('ko-KR')}원</AppText>}
      {row.state==='verified' && row.grant && <AppText>생성 {row.grant.remainingGeneration}/{row.grant.generation}회 · 저장 {row.grant.remainingSave}/{row.grant.save}회 남음</AppText>}
    </View>)}
    <Button label={busy?'확인 중':'구매 복구 및 새로고침'} disabled={busy} onPress={()=>{void read(null);}} />
    <Button label="고객문의" variant="outline" onPress={()=>router.push('/service-inquiry')} />
    {next && <Button label="이전 구매 보기" disabled={busy} onPress={()=>{void read(next);}} />}
  </PackPage>;
}
