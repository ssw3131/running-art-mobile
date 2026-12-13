import { router } from 'expo-router';
import { GuestMemberNotice } from '@/features/auth/GuestMemberNotice';
import { PackFrame } from '@/features/packs/PackFrame';
import { PurchaseHistory } from '@/features/packs/PurchaseHistory';
import { TestPurchaseHistory } from '@/features/packs/TestPurchaseHistory';
import { playEnabled } from '@/modules/packs/play';

export default function History() {
  return <PackFrame title="구매 내역"><GuestMemberNotice>
    {playEnabled ? <TestPurchaseHistory /> : <PurchaseHistory onPacks={() => router.navigate('/packs')} onSupport={() => router.push('/service-inquiry')} />}
  </GuestMemberNotice></PackFrame>;
}
