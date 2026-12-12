import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { formatPackPrice, packCatalog, signupBenefits, type PackId } from '@/modules/packs/catalog';
import { packPolicy } from '@/modules/packs/policy';
import { useThemeColors } from '@/theme/ThemeProvider';
import { PackBenefits, PackCard } from './PackCard';
import { PackPage } from './PackPage';

type Checkout = { production?:boolean; available: readonly PackId[]; busy:boolean; recovery:boolean; message:string; buy(id:PackId):void; restore():void };
export function PackSelection({ onBack, onHistory, checkout }: { onBack(): void; onHistory(): void; checkout?:Checkout }) {
  const c = useThemeColors(), [selected, setSelected] = useState<PackId>('plus');
  const [policyOpen,setPolicyOpen]=useState(false);
  const pack = packCatalog.find(item => item.id === selected)!;
  return <PackPage selection>
    <View style={{ gap: 7, alignItems: 'center' }}>
      <AppText variant="title" weight="bold" style={{ textAlign: 'center',lineHeight:30 }}>더 많이 만들고,{ '\n' }더 오래 간직하세요</AppText>
      <AppText variant="label" style={{ textAlign: 'center', color: c.muted,lineHeight:18 }}>팩을 구매하면 코스 생성 횟수와 저장 횟수가{'\n'}함께 늘어나요.</AppText>
    </View>
    <View style={{gap:10}}>
      <AppText weight="bold" style={{fontSize:20,lineHeight:34,color:c.selected}}>{checkout?.production?'가입 기본 혜택':'현재 이용 중인 팩'}</AppText>
      <View testID="current-pack" style={{padding:10,minHeight:115,borderRadius:10,borderWidth:1,borderColor:c.outline,backgroundColor:c.navigation,gap:12,justifyContent:'center'}}>
        <View style={{flexDirection:'row',alignItems:'flex-end',gap:8}}>
          <View style={{flex:1,gap:7}}><AppText weight="bold" style={{fontSize:20,lineHeight:29}}>무료 팩</AppText><AppText style={{fontSize:12,lineHeight:18,color:c.subtle}}>회원가입 회원에게 드리는 혜택</AppText></View>
          <View style={{alignItems:'flex-end',gap:4}}><View testID="current-pack-badge" style={{borderRadius:20,paddingHorizontal:10,backgroundColor:c.selected,minHeight:16}}><AppText weight="bold" style={{fontSize:10,lineHeight:16,color:c.onAction}}>{checkout?.production?'가입 시 1회':'현재 이용 중'}</AppText></View><AppText weight="bold" style={{fontSize:20,lineHeight:29,color:c.muted}}>무료</AppText></View>
        </View>
        <PackBenefits {...signupBenefits} free/>
      </View>
    </View>
    <View style={{ gap: 14 }}><AppText variant="heading" weight="bold">내 러닝에 맞는 팩 선택</AppText>
      {packCatalog.map(pack => <PackCard key={pack.id} pack={pack} selected={selected === pack.id} onSelect={() => setSelected(pack.id)} />)}
    </View>
    <View style={{gap:10}}><AppText weight="bold" style={{fontSize:20,lineHeight:25,color:c.subtle}}>유료 팩 이용 안내</AppText>
      {['정기 결제나 자동 갱신이 없어요.','구매한 코스 생성 횟수와 저장 횟수 혜택은 계정에 적용돼요.','매월 무료 횟수가 추가되거나 초기화되지 않아요.',checkout?.production?'Google Play에서 최종 결제 금액을 확인해 주세요.':checkout?'Google Play 테스트 결제 수단을 확인해 주세요.':'결제 기능을 준비하고 있어요. 지금은 결제되거나 횟수가 지급되지 않아요.'].map(text=><AppText key={text} style={{fontSize:13,lineHeight:25,color:c.subtle}}>✓ {text}</AppText>)}
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:20}}><Pressable testID="pack-refund-info" accessibilityRole="link" onPress={()=>router.push('/payment-refunds')} style={{minHeight:44,justifyContent:'center'}}><AppText weight="bold" style={{fontSize:13,color:c.selected,textDecorationLine:'underline'}}>결제 및 환불 안내</AppText></Pressable><Pressable testID="pack-history" accessibilityRole="link" onPress={onHistory} style={{minHeight:44,justifyContent:'center'}}><AppText style={{fontSize:13,color:c.subtle,textDecorationLine:'underline'}}>구매 내역 보기</AppText></Pressable></View>
      <Pressable accessibilityRole="button" accessibilityState={{expanded:policyOpen}} onPress={()=>setPolicyOpen(v=>!v)} style={{minHeight:44,justifyContent:'center'}}><AppText style={{fontSize:13,color:c.subtle}}>추가 이용·가격 정책 {policyOpen?'접기':'자세히 보기'}</AppText></Pressable>
      {policyOpen&&<View style={{gap:8}}>
      {['팩은 생성·저장 횟수를 함께 추가하는 단건 상품이며 자동결제되지 않아요.', checkout?.production?'Google Play에서 최종 결제 금액을 확인해 주세요.':checkout?'Google Play 테스트 결제 수단을 확인해 주세요.':'결제 기능을 준비하고 있어요. 지금은 결제되거나 횟수가 지급되지 않아요.',
        '팩을 선택해도 현재 남은 횟수는 바뀌지 않아요.', '저장 횟수는 새 코스를 저장할 수 있는 횟수예요. 보관함 공간 수와 달라요.',
        '이용권은 유효기간 없이 계정에 보관하며, 추가 구매하면 잔여 횟수에 합산해요. 탈퇴·환불 시 정산은 별도 안내해요.',
        '무료 이용권부터 사용하고 유료 이용권은 먼저 구매한 순서로 사용해요.',
        '대한민국 원화 결제 기준이며, 표시 가격은 부가세를 포함해요.',
        `런칭 특별가 종료일은 아직 정해지지 않았어요. 런칭 특별가가 끝나거나 일반 가격이 바뀌면 적용일과 변경 가격을 최소 ${packPolicy.priceChangeNoticeDays}일 전에 앱 공지와 구매 화면에서 안내해요.`,
        '가격이 바뀌어도 이미 구매한 이용권의 잔여 횟수와 무기한 이용 조건은 그대로 유지돼요.',
        '구매 건별 미사용 생성·저장권 전체를 환불 신청할 수 있어요. 탈퇴 후에는 이메일로 신청할 수 있어요.'].map(text => <AppText key={text} variant="caption" style={{ color: c.muted }}>• {text}</AppText>)}
      </View>}
    </View>
    <View style={{ gap: 10 }}>
      <View testID="selected-pack-summary" style={{paddingHorizontal:24,paddingVertical:10,minHeight:160,borderWidth:1,borderColor:c.selected,borderRadius:10,backgroundColor:c.background==='#FFFFFF'?'#FFF5F0':c.navigation,gap:12}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:12}}><AppText variant="heading" weight="bold" style={{flex:1}}>{pack.name}</AppText><View style={{alignItems:'flex-end'}}><AppText variant="heading" weight="bold" style={{color:c.selected}}>{formatPackPrice(pack.priceKrw)}</AppText><AppText variant="caption" style={{color:c.muted}}>부가세 포함</AppText></View></View>
        <View style={{height:1,backgroundColor:c.border}}/><PackBenefits generation={pack.generation} save={pack.save}/><View style={{height:1,backgroundColor:c.border}}/>
        <AppText variant="caption" style={{textAlign:'center',color:c.muted}}>일회성 결제 / 자동 갱신 없음 / 유효기간 없음</AppText>
      </View>
      {checkout?.production && !checkout.message && !checkout.available.includes(selected) &&
        <AppText variant="caption">Google Play 판매 정보가 확인된 팩만 구매할 수 있어요.</AppText>}
      {checkout?.message ? <AppText accessibilityRole="alert">{checkout.message}</AppText> : null}
      {checkout?.recovery
        ? <Button testID="pack-purchase" label="구매 복구" disabled={checkout.busy} onPress={checkout.restore} />
        : <Button testID="pack-purchase" label={checkout?.production?'구매하기':checkout?'테스트 구매':'구매 준비 중'} disabled={!checkout || checkout.busy || !checkout.available.includes(selected)} onPress={() => checkout?.buy(selected)} />}
      {checkout && !checkout.recovery && <Button label="구매 복구" variant="outline" disabled={checkout.busy} onPress={checkout.restore} />}
      <Button testID="pack-back" label="취소" variant="secondary" onPress={onBack} />
    </View>
  </PackPage>;
}
