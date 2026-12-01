import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { formatPackPrice, packCatalog, signupBenefits, type PackId } from '@/modules/packs/catalog';
import { packPolicy } from '@/modules/packs/policy';
import { useThemeColors } from '@/theme/ThemeProvider';
import { PackBenefits, PackCard } from './PackCard';
import { PackPage } from './PackPage';

type TestCheckout = { available: readonly PackId[]; busy:boolean; recovery:boolean; message:string; buy(id:PackId):void; restore():void };
export function PackSelection({ onBack, onHistory, checkout }: { onBack(): void; onHistory(): void; checkout?:TestCheckout }) {
  const c = useThemeColors(), [selected, setSelected] = useState<PackId>('plus');
  const pack = packCatalog.find(item => item.id === selected)!;
  return <PackPage>
    <View style={{ gap: 12, alignItems: 'center' }}>
      <AppText variant="title" weight="bold" style={{ textAlign: 'center' }}>더 많이 만들고,{ '\n' }더 오래 간직하세요</AppText>
      <AppText variant="label" style={{ textAlign: 'center', color: c.muted }}>내 러닝에 맞는 팩을 미리 살펴보세요.</AppText>
    </View>
    <View style={{ padding: 18, borderRadius: 10, borderWidth: 1, borderColor: c.border, backgroundColor: c.navigation, gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}><AppText variant="heading" weight="bold">무료 혜택</AppText><AppText variant="label" style={{ color: c.selected }}>가입 최초 1회</AppText></View>
      <PackBenefits {...signupBenefits} />
      <AppText variant="caption" style={{ color: c.muted }}>매월 무료 횟수가 추가되거나 초기화되지 않아요.</AppText>
    </View>
    <View style={{ gap: 16 }}><AppText variant="heading" weight="bold">내 러닝에 맞는 팩 선택</AppText>
      {packCatalog.map(pack => <PackCard key={pack.id} pack={pack} selected={selected === pack.id} onSelect={() => setSelected(pack.id)} />)}
    </View>
    <View style={{ gap: 12 }}><AppText variant="heading" weight="bold">구매 전 안내</AppText>
      {['팩은 생성·저장 횟수를 함께 추가하는 단건 상품이며 자동결제되지 않아요.', checkout?'Google Play 테스트 결제 수단을 확인해 주세요.':'결제 기능을 준비하고 있어요. 지금은 결제되거나 횟수가 지급되지 않아요.',
        '팩을 선택해도 현재 남은 횟수는 바뀌지 않아요.', '저장 횟수는 새 코스를 저장할 수 있는 횟수예요. 보관함 공간 수와 달라요.',
        '이용권은 유효기간 없이 계정에 보관하며, 추가 구매하면 잔여 횟수에 합산해요. 탈퇴·환불 시 정산은 별도 안내해요.',
        '무료 이용권부터 사용하고 유료 이용권은 먼저 구매한 순서로 사용해요.',
        '대한민국에서 원화로 판매할 예정이며, 표시 가격은 부가세를 포함해요.',
        `런칭 특별가 종료일은 아직 정해지지 않았어요. 런칭 특별가가 끝나거나 일반 가격이 바뀌면 적용일과 변경 가격을 최소 ${packPolicy.priceChangeNoticeDays}일 전에 앱 공지와 구매 화면에서 안내해요.`,
        '가격이 바뀌어도 이미 구매한 이용권의 잔여 횟수와 무기한 이용 조건은 그대로 유지돼요.',
        '구매 건별 미사용 생성·저장권 전체를 환불 신청할 수 있어요. 자세한 환불·탈퇴 안내는 구매가 가능해지기 전에 제공해요.'].map(text => <AppText key={text} variant="caption" style={{ color: c.muted }}>• {text}</AppText>)}
      <Button testID="pack-refund-info" compact variant="outline" label="결제 및 환불 안내" onPress={()=>router.push('/payment-refunds')}/>
    </View>
    <View style={{ gap: 10 }}>
      <View testID="selected-pack-summary" style={{padding:24,borderWidth:1,borderColor:c.selected,borderRadius:10,backgroundColor:`${c.selected}08`,gap:16}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:12}}><AppText variant="heading" weight="bold" style={{flex:1}}>{pack.name}</AppText><View style={{alignItems:'flex-end'}}><AppText variant="heading" weight="bold" style={{color:c.selected}}>{formatPackPrice(pack.priceKrw)}</AppText><AppText variant="caption" style={{color:c.muted}}>부가세 포함</AppText></View></View>
        <PackBenefits generation={pack.generation} save={pack.save}/>
        <AppText variant="caption" style={{textAlign:'center',color:c.muted}}>일회성 결제 / 자동 갱신 없음 / 유효기간 없음</AppText>
      </View>
      {checkout?.message ? <AppText accessibilityRole="alert">{checkout.message}</AppText> : null}
      {checkout?.recovery
        ? <Button testID="pack-purchase" label="구매 복구" disabled={checkout.busy} onPress={checkout.restore} />
        : <Button testID="pack-purchase" label={checkout?'테스트 구매':'구매 준비 중'} disabled={!checkout || checkout.busy || !checkout.available.includes(selected)} onPress={() => checkout?.buy(selected)} />}
      {checkout && !checkout.recovery && <Button label="구매 복구" variant="outline" disabled={checkout.busy} onPress={checkout.restore} />}
      <Button testID="pack-history" label="구매 내역 보기" variant="outline" onPress={onHistory} />
      <Button testID="pack-back" label="돌아가기" variant="secondary" onPress={onBack} />
    </View>
  </PackPage>;
}
