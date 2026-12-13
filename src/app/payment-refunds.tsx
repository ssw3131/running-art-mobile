import { useState } from 'react';
import { Linking, View } from 'react-native';
import { AppText, Button } from '@/components/ui';
import { PackFrame } from '@/features/packs/PackFrame';
import { PackPage } from '@/features/packs/PackPage';
import { useThemeColors } from '@/theme/ThemeProvider';

export default function PaymentRefunds() {
  const c=useThemeColors(),[error,setError]=useState('');
  const contact=async()=>{setError('');try{await Linking.openURL('mailto:runpen.team@gmail.com?subject='+encodeURIComponent('RunPen 환불 문의'));}catch{setError('메일 앱을 열지 못했어요. runpen.team@gmail.com으로 문의해 주세요.');}};
  const divider=<View style={{height:1,backgroundColor:c.border,marginHorizontal:28,marginVertical:8}}/>;
  return <PackFrame title="결제 및 환불 안내"><PackPage>
    <View style={{gap:14}}><AppText weight="bold" style={{fontSize:28,lineHeight:40}}>팩 구매</AppText><AppText style={{color:c.muted,lineHeight:24}}>RunPen 팩은 Google Play에서 결제해요.{'\n'}가격과 구성은 구매 전에 팩 선택 화면에서 확인할 수 있어요.</AppText><AppText variant="caption" style={{color:c.muted}}>자동 갱신이 없는 일회성 상품이며, 미사용 유료 이용권의 환불은 문의하기에서 신청할 수 있어요.</AppText></View>
    {divider}
    <View style={{gap:16}}><AppText weight="bold" style={{fontSize:28,lineHeight:40}}>환불 요청</AppText><AppText style={{color:c.muted,lineHeight:24}}>Google Play를 통해 우선 환불을 처리해요.{'\n'}도움이 필요하면 구매 영수증의 주문번호(GPA로 시작)를 알려주세요.</AppText><Button testID="refund-contact" label="환불 문의" onPress={()=>void contact()}/><AppText style={{color:c.muted,textAlign:'center',fontSize:14}}>처리 결과는 이메일로 안내해요.</AppText>{!!error&&<AppText accessibilityRole="alert">{error}</AppText>}</View>
    {divider}
    <View style={{gap:14}}><AppText weight="bold" style={{fontSize:28,lineHeight:40}}>계좌이체로 환불 받는 경우</AppText><AppText style={{color:c.muted,lineHeight:24}}>원래 결제 수단으로 환불하기 어려운 경우 대체 환급 방법을 안내해요. 은행 정보는 별도 안내를 받은 뒤에만 제공해 주세요.</AppText></View>
  </PackPage></PackFrame>;
}
