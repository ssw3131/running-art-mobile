import { router } from 'expo-router';
import { GuestMemberNotice } from '@/features/auth/GuestMemberNotice';
import { PackFrame, backFromPacks } from '@/features/packs/PackFrame';
import { PackSelection } from '@/features/packs/PackSelection';
import { TestPackCheckout } from '@/features/packs/TestPackCheckout';
import { playTest } from '@/modules/packs/play';

export default function Packs() {
  return <PackFrame title="RunPen 팩 구매"><GuestMemberNotice>
    {playTest ? <TestPackCheckout /> : <PackSelection onBack={backFromPacks} onHistory={() => router.push('/purchase-history')} />}
  </GuestMemberNotice></PackFrame>;
}
