import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { TestPackCheckout } from '../../src/features/packs/TestPackCheckout';
import { TestPurchaseHistory } from '../../src/features/packs/TestPurchaseHistory';

const mockBuy=jest.fn(),mockRestore=jest.fn(),mockHistory=jest.fn(),mockPush=jest.fn();
jest.mock('../../src/features/auth/use-auth',()=>({useAuth:()=>({account:{id:'test-member'}})}));
jest.mock('../../src/modules/packs/play',()=>({
  checkoutContext:async()=>({products:new Map([['plus','test_plus']])}),
  buyPack:(...args:unknown[])=>mockBuy(...args),restorePacks:(...args:unknown[])=>mockRestore(...args),
  packHistory:(...args:unknown[])=>mockHistory(...args),
}));
jest.mock('expo-router',()=>({router:{push:(route:string)=>mockPush(route),navigate:jest.fn()},
  useFocusEffect:(fn:()=>void)=>require('react').useEffect(fn,[fn])}));
beforeEach(()=>{jest.clearAllMocks();mockRestore.mockResolvedValue(undefined);});
const receipt={state:'verified',purchaseId:'p1',purchasedAt:'2026-11-28T12:00:00Z',packId:'plus',
  grant:{priceKrw:2900,generation:30,save:60,remainingGeneration:29,remainingSave:59}};

test('only a confirmed grant opens completion and it uses the purchase snapshot',async()=>{
  mockBuy.mockResolvedValue({...receipt,grant:{...receipt.grant,priceKrw:2500,generation:23}});
  await render(<TestPackCheckout />);
  await waitFor(()=>expect(screen.getByTestId('pack-purchase')).toBeEnabled());
  await fireEvent.press(screen.getByTestId('pack-purchase'));
  expect(await screen.findByTestId('purchase-added-generation')).toHaveTextContent('+23회');
  expect(screen.getByTestId('purchase-added-save')).toHaveTextContent('+60회');
  expect(screen.getByText('2,500원')).toBeVisible();
  expect(screen.queryByText('2,900원')).toBeNull();
});
test('lost response recovers via history without launching another Play checkout',async()=>{
  mockBuy.mockRejectedValue(new Error('lost response'));
  await render(<TestPackCheckout />);
  await waitFor(()=>expect(screen.getByTestId('pack-purchase')).toBeEnabled());
  await fireEvent.press(screen.getByTestId('pack-purchase'));
  expect(await screen.findByText(/구매 결과를 확인하지 못했어요/)).toBeVisible();
  expect(screen.getByTestId('pack-purchase')).toHaveTextContent('구매 복구');
  await fireEvent.press(screen.getByTestId('pack-purchase'));
  expect(mockBuy).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith('/purchase-history');
});
test('history restores the server grant after Play no longer owns a consumed item',async()=>{
  mockHistory.mockResolvedValue({purchases:[receipt],nextCursor:null});
  await render(<TestPurchaseHistory />);
  expect(await screen.findByText('팩 적용 완료')).toBeVisible();
  expect(screen.getByText('생성 29/30회 · 저장 59/60회 남음')).toBeVisible();
  expect(mockBuy).not.toHaveBeenCalled();
});

test('production checkout shows a purchase label and no test instructions',async()=>{
  const {PackSelection}=require('../../src/features/packs/PackSelection');
  await render(<PackSelection onBack={jest.fn()} onHistory={jest.fn()} checkout={{
    production:true,available:['plus'],busy:false,recovery:false,message:'',buy:jest.fn(),restore:jest.fn(),
  }}/>);
  expect(screen.getByTestId('pack-purchase')).toHaveTextContent('구매하기');
  expect(screen.queryByText(/테스트 결제/)).toBeNull();
  expect(screen.getByText(/최종 결제 금액/)).toBeVisible();
});
