import { Image } from 'expo-image';
import { StyleSheet, type StyleProp, type ViewStyle, View } from 'react-native';
import { Button } from '@/components/ui';
import { openServiceTab } from '@/features/service/open-service-tab';
import { useThemeColors } from '@/theme/ThemeProvider';
import { colors, radius } from '@/theme/tokens';
import { SupportPage } from './SupportPage';

export const overviewStyles = StyleSheet.create({
  aboutContent: { padding: 0, gap: 0 },
  guideContent: { padding: 26, paddingTop: 28, paddingBottom: 34, gap: 34 },
  aboutBody: { paddingHorizontal: 26, paddingTop: 28, paddingBottom: 30, gap: 14 },
  introHeading: { fontSize: 27, lineHeight: 38 },
  panel: { width: '100%', borderRadius: 19, overflow: 'hidden' },
});

export function OverviewPage({ title, contentStyle, children }: {
  title: string;
  contentStyle: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const c = useThemeColors();
  return <SupportPage title={title} contentStyle={contentStyle} backgroundColor={c.background === colors.background ? '#FDF6F1' : c.background}>
    {children}
  </SupportPage>;
}

export function OverviewAction({ screen }: { screen: 'about' | 'guide' }) {
  return <View style={{ width: '100%' }}>
    <Button testID={`service-${screen}-create-course`} label="코스 생성하러 가기"
      onPress={() => openServiceTab('/route-lab')}
      contentStyle={{ borderRadius: radius.button }}
      trailing={<Image source={require('../../../assets/support/service-overview/next.svg')} style={{ width: 32, height: 28 }} accessible={false} />}
    />
  </View>;
}

export function AboutHero() {
  return <View style={{ width: '100%', aspectRatio: 412 / 603, overflow: 'hidden' }}
    accessible accessibilityLabel="달리는 길이, 나만의 작품으로. 러닝아트와 함께 일상의 러닝을 특별한 기록으로 만들어 보세요.">
    <Image source={require('../../../assets/support/scenes.png')} contentFit="fill" accessible={false}
      style={{ position: 'absolute', width: '609.52%', height: '277.51%', left: '-3.17%', top: '-53.66%' }} />
  </View>;
}
