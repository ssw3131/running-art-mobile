import { AppAlert as Alert } from '@/components/ui/app-alert';
import { useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Checkbox } from '@/components/ui';
import { useAuth } from '@/features/auth/use-auth';
import { useAccountData } from '@/features/account/use-account';
import { AccountButton, AccountCard, AccountPage, accountStyles as s, useAccountColors } from '@/features/account/ui';
import { accountWithdrawal } from '@/modules/account/withdrawal-runtime';

export default function AccountWithdrawScreen() {
  const auth = useAuth(), data = useAccountData();
  const state = useSyncExternalStore(accountWithdrawal.subscribe, accountWithdrawal.getSnapshot, accountWithdrawal.getSnapshot);
  const colors = useAccountColors(data.preferences.theme);
  const [acknowledged, setAcknowledged] = useState(false);
  const confirm = () => Alert.alert('RunPen에서 탈퇴할까요?',
    '계정과 서버에 보관한 개인 자료, 이 기기에 저장된 해당 계정의 기록이 삭제되며 복구할 수 없어요.',
    [{ text: '취소', style: 'cancel' }, { text: '탈퇴하고 계정 기록 삭제', style: 'destructive', onPress: () => { void accountWithdrawal.begin(); } }]);
  return <AccountPage title="회원 탈퇴" colors={colors}>
    <View style={{ alignItems: 'center', gap: 20, paddingVertical: 12 }}>
      <Image source={require('../../assets/support/withdraw-warning.svg')} style={{ width: 64, height: 64 }} accessible={false} />
      <Text style={[s.title, { color: colors.text }]}>탈퇴 전 확인해주세요</Text>
    </View>
    <AccountCard colors={colors}>
      <Text style={[s.heading, { color: colors.text }]}>계정에 연결된 기록을 삭제해요</Text>
      <Text testID="withdraw-retention-policy" style={[s.body, { color: colors.text }]}>탈퇴하면 계정과 서버에 보관한 개인 코스·러닝 자료를 삭제합니다. 이 기기에 있는 해당 계정의 코스, 러닝 기록, GPS 경로도 삭제합니다.</Text>
      <Text style={[s.body, { color: colors.muted }]}>다른 기기는 앱에 다시 연결해 탈퇴를 확인하면 해당 계정의 기록을 정리합니다. 원래 비로그인으로 만든 기록과 다른 계정의 기록은 유지됩니다.</Text>
      <Text style={[s.body, { color: colors.muted }]}>서버에만 있고 이 기기에 저장되지 않은 기록은 탈퇴 후 복원할 수 없어요. 진행 중인 러닝은 먼저 종료해 주세요.</Text>
      <Text testID="withdraw-usage-retention" style={[s.body, { color: colors.muted }]}>무료 이용량에 연결된 마지막 계정을 삭제하면, 같은 소셜 계정으로는 7일이 지나야 다시 가입할 수 있습니다. 삭제 시점부터 90일 동안 비밀키로 변환한 소셜 식별값과 누적 무료 사용량을 보관합니다. 90일이 되기 전에 다시 가입하면 기존 무료 잔여량을 이어 쓰고, 90일이 지나면 신규 무료 혜택을 받습니다.</Text>
    </AccountCard>
    <AccountButton id="withdraw-policy" title="데이터 삭제 · 보관 안내" colors={colors} secondary onPress={() => router.push({ pathname: '/service-policy', params: { kind: 'privacy' } })} />
    <AccountCard colors={colors}>
      {!!state.message && <Text testID="withdraw-message" accessibilityRole="alert" style={[s.body, { color: colors.text }]}>{state.message}</Text>}
      {state.busy && <ActivityIndicator color={colors.accent} accessibilityLabel="탈퇴 상태 확인 중" />}
      {!state.ready ? <AccountButton id="withdraw-load" title="요청 불러오기" colors={colors} disabled={state.busy} onPress={() => { void accountWithdrawal.start(); }} />
        : state.pending ? <>
          <Text style={[s.body, { color: colors.muted }]}>이 기기에 보관한 탈퇴 요청이 있습니다. 연결이 끊겼거나 앱이 종료되었다면 완료 여부부터 다시 확인합니다. 처리가 끝나기 전에는 탈퇴한 것으로 표시하지 않습니다.</Text>
          <AccountButton id="withdraw-resume" title="탈퇴 상태 확인 · 이어서 처리" colors={colors} disabled={state.busy || auth.busy} onPress={() => { void accountWithdrawal.resume(); }} />
        </> : (!state.complete || auth.account) && <>
          {!state.available && <Text testID="withdraw-unavailable" style={[s.body, { color: colors.muted }]}>회원 탈퇴 서비스 연결을 준비 중입니다. 준비가 끝나면 이 화면에서 요청할 수 있어요.</Text>}
          {!auth.account && <Text style={[s.body, { color: colors.muted }]}>탈퇴할 계정으로 먼저 로그인해 주세요.</Text>}
          <Checkbox testID="withdraw-acknowledge" label="탈퇴 안내사항을 확인했어요." checked={acknowledged} onChange={setAcknowledged} disabled={state.busy || auth.busy} />
          <AccountButton id="withdraw-back" title="돌아가기" colors={colors} disabled={state.busy || auth.busy} onPress={() => router.back()} />
          <AccountButton id="withdraw-confirm" title="탈퇴하고 계정 기록 삭제" colors={colors} secondary disabled={!acknowledged || !state.available || !auth.account || state.busy || auth.busy} onPress={confirm} />
        </>}
    </AccountCard>
  </AccountPage>;
}
