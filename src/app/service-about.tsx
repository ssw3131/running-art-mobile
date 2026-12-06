import { Image } from 'expo-image';
import { View } from 'react-native';
import { AppText } from '@/components/ui';
import { AboutHero, OverviewAction, OverviewPage, overviewStyles } from '@/features/support/ServiceOverview';
import { useThemeColors } from '@/theme/ThemeProvider';
import { colors, radius } from '@/theme/tokens';

const features = [
  {
    id: 'route', title: '달리고 싶은 그림을 고르는 즐거움',
    body: '하트나 별처럼 오늘 그리고 싶은 모양을 골라 보세요. 출발지와 거리를 정하면 RunPen이 주변 길에서 그 모양에 가까운 코스를 찾아줘요.',
    artwork: require('../../assets/support/service-overview/intro-route.svg'), background: '#FFF0E9',
  },
  {
    id: 'badge', title: '다음 러닝이 기다려지는 작은 성취',
    body: '첫 하트 코스 완주부터 거리와 시간 미션까지, 도전마다 모을 뱃지가 생겨요. 오늘 달릴 이유가 하나 더 생겨요.',
    artwork: require('../../assets/support/service-overview/intro-badge.svg'), background: '#FFF0C9',
  },
  {
    id: 'share', title: '기록 너머에 남는 나만의 작품',
    body: '완주한 길은 다시 달리고 싶은 코스로, 오늘의 기록은 친구에게 보여주고 싶은 이미지로 남아요.',
    artwork: require('../../assets/support/service-overview/intro-share.svg'), background: '#F0EDFF',
  },
  {
    id: 'guidance', title: '지도와 음성 안내로 달리기에 집중',
    body: '처음 가는 코스도 지도와 음성 안내를 따라 달릴 수 있어요. 다음 방향이 보이니 내 페이스에 집중할 수 있어요.',
    artwork: require('../../assets/support/service-overview/intro-guidance.svg'), background: '#E6F5EE',
  },
] as const;

export default function ServiceAbout() {
  const c = useThemeColors();
  const light = c.background === colors.background;
  return <OverviewPage title="서비스 소개" contentStyle={overviewStyles.aboutContent}>
    <AboutHero />
    <View style={overviewStyles.aboutBody}>
      <AppText accessibilityRole="header" weight="bold" style={[overviewStyles.introHeading, { color: light ? '#1A2438' : c.text }]}>오늘은 어떤 그림을 달릴까요?</AppText>
      <AppText style={{ fontSize: 16, lineHeight: 26, color: light ? '#403630' : c.muted }}>익숙한 동네도 하트나 별을 그리는 코스가 될 수 있어요. 한 번의 러닝으로 작품 하나를 남기고, 다음에 달릴 이유도 찾아보세요.</AppText>
      {features.map(({ id, title, body, artwork, background }) => <View key={id}>
        <View style={[overviewStyles.panel, { backgroundColor: background }]}>
          <Image testID={`service-about-art-${id}`} source={artwork} accessible={false}
            contentFit="contain" style={{ width: '100%', aspectRatio: 360 / 155 }} />
        </View>
        <View style={{ padding: 20, gap: 9, borderRadius: radius.card, borderWidth: 1, borderColor: light ? '#EEDFD7' : c.divider, backgroundColor: c.surface }}>
          <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 21, lineHeight: 32.55, color: light ? '#262222' : c.text }}>{title}</AppText>
          <AppText style={{ fontSize: 15, lineHeight: 23.25, color: light ? '#262222' : c.muted }}>{body}</AppText>
        </View>
      </View>)}
      <View style={{ paddingTop: 8 }}><OverviewAction screen="about" /></View>
    </View>
  </OverviewPage>;
}
