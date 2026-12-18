import { View } from 'react-native';
import { AppText, Button } from '@/components/ui';
import { signInProviderLabels, type SignInProvider } from '@/modules/auth/providers';

export function BrowserRetryActions({ provider, retry }: { provider: SignInProvider; retry(choose: boolean): void }) {
  return <View style={{ gap: 8 }}>
    <AppText variant="caption">{signInProviderLabels[provider]}에서 계속할 계정을 확인해 주세요. 브라우저에 로그인된 계정이 표시될 수 있어요.</AppText>
    <Button compact testID="auth-retry" label="다시 시도" onPress={() => retry(false)} />
    <Button compact testID="auth-choose-browser" label="다른 브라우저로 열기" variant="outline" onPress={() => retry(true)} />
  </View>;
}
