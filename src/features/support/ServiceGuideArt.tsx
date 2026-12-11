import { useThemeColors } from '@/theme/ThemeProvider';
import { colors } from '@/theme/tokens';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { overviewStyles } from './ServiceOverview';

const art = {
  recommendation: require('../../../assets/support/service-overview/guide-route.png'),
  navigation: require('../../../assets/support/service-overview/guide-guidance.png'),
  badge: require('../../../assets/archive/heart-badge.png'),
  pin: require('../../../assets/support/service-overview/guide-pin.svg'),
  send: require('../../../assets/support/service-overview/guide-send.svg'),
};

const sampleInk = '#17263B';
const sampleMetrics = [
  ['거리', '5.2 km'], ['시간', '32:18'], ['평균 페이스', '6:12 /km'],
];

export function CourseGuideArt({ kind }: { kind: 'recommendation' | 'navigation' }) {
  const c = useThemeColors(), light = c.background === colors.background;
  const recommendation = kind === 'recommendation';
  return <View testID={`service-guide-art-${kind}`} style={[overviewStyles.panel, styles.map]}
    accessible accessibilityLabel={recommendation ? '추천 코스 지도 예시, 약 5km' : '러닝 지도 예시, 약 250m 후 다음 교차로에서 좌회전'}>
    <Image source={art[kind]} contentFit="cover" accessible={false} style={StyleSheet.absoluteFill} />
    {recommendation ? <>
      <View style={[styles.chip, { left: 12, top: 11, backgroundColor: light ? '#FFF0E3' : c.pathSurface }]}>
        <AppText weight="bold" style={[styles.chipText, { color: light ? '#AC3200' : c.selected }]}>추천 코스</AppText>
      </View>
      <View style={[styles.chip, { right: 24, bottom: 13, backgroundColor: c.surface }]}>
        <AppText weight="bold" style={[styles.chipText, { color: light ? '#AC3200' : c.selected }]}>약 5 km</AppText>
      </View>
    </> : <View testID="guide-navigation-callout" style={[styles.direction,{backgroundColor:c.surface}]}>
      <Image source={art.pin} accessible={false} style={styles.icon} />
      <View style={{ flexShrink: 1, gap: 4 }}>
        <AppText weight="bold" style={{ color: light ? sampleInk : c.text, fontSize: 14, lineHeight: 20 }}>다음 교차로에서 좌회전</AppText>
        <AppText variant="caption" style={{ color: light ? '#5C6572' : c.muted }}>약 250m</AppText>
      </View>
    </View>}
  </View>;
}

export function BadgeGuideArt() {
  const c = useThemeColors(), light = c.background === colors.background;
  return <View testID="service-guide-art-badge" style={[overviewStyles.panel, styles.badge,{backgroundColor:light?'#FFF0C9':c.rewardSurface}]}
    accessible accessibilityLabel="하트 코스 첫 완주 배지 예시">
    <View style={styles.medallion}>
      {/* The Figma badge uses a circular mask over this offset source image. */}
      <Image source={art.badge} contentFit="fill" accessible={false}
        style={{ position: 'absolute', width: '501.73%', height: '386.26%', left: '-20.15%', top: '-5.73%' }} />
    </View>
    <View style={{ flex: 1, gap: 5, alignItems: 'flex-start', paddingVertical: 8 }}>
      <AppText weight="bold" style={{ color: light ? '#673900' : c.rewardText, fontSize: 17 }}>하트 코스</AppText>
      <AppText weight="bold" style={{ color: light ? '#673900' : c.rewardText, fontSize: 26, lineHeight: 35 }}>첫 완주!</AppText>
      <View style={[styles.badgeChip,{backgroundColor:c.surface}]}>
        <AppText weight="bold" style={{ color: light ? '#864300' : c.rewardText, fontSize: 13, lineHeight: 19 }}>완주 배지 획득</AppText>
      </View>
    </View>
  </View>;
}

export function ShareGuideArt() {
  const c = useThemeColors(), light = c.background === colors.background;
  return <View testID="service-guide-art-share" style={[overviewStyles.panel, styles.share]}
    accessible accessibilityLabel="하트 코스 공유 카드 예시, 거리 5.2km, 시간 32분 18초, 평균 페이스 6분 12초">
    <View style={styles.shareHeader}>
      <AppText weight="bold" style={{ color: '#FFFFFF', fontSize: 18 }}>하트 코스 완주</AppText>
      <Image source={art.send} accessible={false} style={styles.icon} />
    </View>
    <View style={[styles.metrics,{backgroundColor:c.surface}]}>
      {sampleMetrics.map(([label, value]) => <View key={label} style={{ gap: 2 }}>
        <AppText style={{ color: light ? '#56647B' : c.muted, fontSize: 10, lineHeight: 13 }}>{label}</AppText>
        <AppText weight="bold" style={{ color: light ? sampleInk : c.text, fontSize: 20, lineHeight: 23 }}>{value}</AppText>
      </View>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  map: { minHeight: 130, aspectRatio: 360 / 155, justifyContent: 'flex-end', padding: 12 },
  chip: { position: 'absolute', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: '#FFFFFF' },
  chipText: { color: '#AC3200', fontSize: 13, lineHeight: 19 },
  direction: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingLeft: 12, paddingRight: 13, borderRadius: 14, backgroundColor: '#FFFFFF' },
  icon: { width: 24, height: 24 },
  badge: { backgroundColor: '#FFF0C9', paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 11 },
  medallion: { width: '50%', maxWidth: 170, aspectRatio: 1, borderRadius: 999, overflow: 'hidden' },
  badgeChip: { backgroundColor: '#FFFFFF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 },
  share: { backgroundColor: '#1C2C4E', paddingHorizontal: 21, paddingVertical: 16, gap: 10 },
  shareHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, backgroundColor: '#FFFFFF' },
});
