import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Linking, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { AppText, Button } from '@/components/ui';
import { policyTitles, type PolicyKind } from '@/modules/membership/policy-presentation';

const policyOrigin = 'https://policies.alohalab.co.kr';

export default function ServicePolicy() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  if (!kind || !Object.hasOwn(policyTitles, kind)) return <AppText accessibilityRole="alert">약관을 찾을 수 없어요.</AppText>;
  return <PublishedPolicy key={kind} kind={kind as PolicyKind} />;
}

function PublishedPolicy({ kind }: { kind: PolicyKind }) {
  const uri = policyOrigin + '/' + kind;
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const openLink = (url: string) => {
    setFailed(false);
    void Linking.openURL(url).catch(() => setFailed(true));
  };
  if (kind === 'delete-account') {
    return <SafeAreaView edges={['bottom']} style={{ flex: 1, padding: 24, gap: 16 }}>
      <AppText variant="heading" accessibilityRole="header">{policyTitles[kind]}</AppText>
      <AppText>기본 브라우저에서 탈퇴를 신청할 수 있어요. 접수 후 받은 비공개 링크에서 처리 결과를 확인하세요.</AppText>
      <Button label="브라우저에서 신청·결과 조회" onPress={() => openLink(uri)} />
      {failed && <AppText accessibilityRole="alert">브라우저를 열 수 없어요. 다시 시도해 주세요.</AppText>}
    </SafeAreaView>;
  }
  return <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
    {failed ? <View style={{ gap: 16, padding: 24 }}>
      <AppText accessibilityRole="alert">공개 약관을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</AppText>
      <Button label="문서 다시 확인" onPress={() => { setAttempt(attempt + 1); setFailed(false); }} />
    </View> : Platform.OS === 'web' ? <Button label={policyTitles[kind] + ' 원문 열기'} onPress={() => openLink(uri)} />
    : <WebView key={attempt} source={{ uri }} testID={'published-policy-' + kind}
        incognito startInLoadingState renderLoading={() => <ActivityIndicator accessibilityLabel="공개 약관 불러오는 중" />}
        originWhitelist={['*']} allowFileAccess={false} mixedContentMode="never" setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={({ url }) => {
          if (url.startsWith(policyOrigin + '/')) return true;
          if (url.startsWith('https://') || url.startsWith('mailto:')) openLink(url);
          return false;
        }}
        onError={() => setFailed(true)}
        onHttpError={({ nativeEvent }) => { if (nativeEvent.url.split('#')[0] === uri) setFailed(true); }} />}
  </SafeAreaView>;
}
