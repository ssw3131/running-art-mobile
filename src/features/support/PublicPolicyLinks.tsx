import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { AppText } from '@/components/ui';
import { policyTitles, type PolicyKind } from '@/modules/membership/policy-presentation';
import { useThemeColors } from '@/theme/ThemeProvider';

export function PublicPolicyLinks() {
  const colors = useThemeColors();
  return <View>
    <AppText variant="heading" weight="bold">공개 문서 열람</AppText>
    {(Object.keys(policyTitles) as PolicyKind[]).map(kind =>
      <Pressable key={kind} testID={`public-policy-link-${kind}`} accessibilityRole="link"
        accessibilityLabel={policyTitles[kind] + ' 공개본 보기'}
        onPress={() => router.push({ pathname: '/service-policy', params: { kind } })}
        style={{ minHeight: 48, justifyContent: 'center' }}>
        <AppText variant="label" style={{ color: colors.muted, textDecorationLine: 'underline' }}>{policyTitles[kind]}</AppText>
      </Pressable>)}
  </View>;
}
