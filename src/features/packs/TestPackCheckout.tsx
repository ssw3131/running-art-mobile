import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { useAuth } from '@/features/auth/use-auth';
import { packCatalog, type PackId, type ConfirmedPackPurchase } from '@/modules/packs/catalog';
import { buyPack, checkoutContext, playProduction } from '@/modules/packs/play';
import { backFromPacks } from './PackFrame';
import { PackSelection } from './PackSelection';
import { PackPurchaseComplete } from './PackPurchaseComplete';

export function TestPackCheckout() {
  const {account}=useAuth();
  return account ? <Checkout key={account.id} owner={account.id} /> : null;
}
function Checkout({owner}:{owner:string}) {
  const [available,setAvailable]=useState<PackId[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [completed,setCompleted]=useState<ConfirmedPackPurchase|null>(null);
  const [recovery,setRecovery]=useState(false);
  const lock=useRef(false),active=useRef(true);
  useEffect(()=>{
    active.current=true;
    void checkoutContext(owner).then(ctx=>{if(active.current)setAvailable([...ctx.products.keys()]);})
      .catch(()=>{if(active.current)setMessage(playProduction?'현재 구매할 수 없어요. 잠시 후 다시 시도해 주세요.':'테스트 구매 권한과 연결을 확인해 주세요.');});
    return ()=>{active.current=false;};
  },[owner]);
  async function act(id:PackId) {
    if(lock.current || recovery) return;
    lock.current=true;setBusy(true);setMessage('');
    try {
      const pack=packCatalog.find(item=>item.id===id);
      if(!pack) return;
      const receipt=await buyPack(owner,pack);
      if(!active.current)return;
      if(receipt.state==='verified' && !receipt.refundHeld && receipt.grant && receipt.purchasedAt) {
        setCompleted({state:'confirmed',purchaseId:receipt.purchaseId,purchasedAt:receipt.purchasedAt,orderId:receipt.orderId??undefined,
          pack:{...pack,priceKrw:receipt.grant.priceKrw,generation:receipt.grant.generation,save:receipt.grant.save}});
      } else {
        setRecovery(receipt.state!=='cancelled');
        setMessage(receipt.state==='pending'?'결제 대기 중이에요. 승인 후 자동으로 복구해요.':'결제와 지급 상태를 구매 내역에서 확인해 주세요.');
      }
    } catch(error) {
      if(active.current) {
        const cancelled=(error as {code?:string})?.code==='cancelled';
        setRecovery(!cancelled);
        setMessage(cancelled?'구매를 취소했어요.':'구매 결과를 확인하지 못했어요. 구매 복구 또는 구매 내역을 확인해 주세요.');
      }
    } finally {lock.current=false;if(active.current)setBusy(false);}
  }
  const history=()=>{
    setRecovery(false);
    router.push('/purchase-history');
  };
  if(completed) return <PackPurchaseComplete purchase={completed} onHistory={history} onCreate={()=>router.navigate('/route-lab')} onSaved={()=>router.navigate('/courses')} />;
  return <PackSelection onBack={backFromPacks} onHistory={history} checkout={{production:playProduction,available,busy,recovery,message,buy:id=>{void act(id);},restore:history}} />;
}
