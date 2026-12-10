import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { MapCredits } from '@/features/course-generation/MapCredits';
import { BadgeGuideArt, CourseGuideArt, ShareGuideArt } from '@/features/support/ServiceGuideArt';
import { OverviewAction, OverviewPage, overviewStyles } from '@/features/support/ServiceOverview';
import { useThemeColors } from '@/theme/ThemeProvider';
import { colors } from '@/theme/tokens';

const steps = [
  {
    title: '코스 생성에서 모양 고르기', path: '홈 → 코스 생성하러 가기',
    body: '출발 위치, 목표 러닝 거리, 코스 모양을 정한 뒤 「코스 생성하기」를 눌러요. 추천 코스에서 「선택한 코스 저장하기」를 누르면 기록 보관함에 저장돼요.',
    art: <CourseGuideArt kind="recommendation" />,
  },
  {
    title: '추천 코스로 러닝 시작하기', path: '추천 코스 → 실시간 러닝 시작하기',
    body: '마음에 드는 코스를 선택하고 「실시간 러닝 시작하기」를 눌러요. 음성 안내가 필요하면 「러닝 설정」에서 「음성 피드백」을 켜세요.',
    art: <CourseGuideArt kind="navigation" />,
  },
  {
    title: '획득한 뱃지와 미션 확인하기', path: '뱃지 보관함 → 도전 중',
    body: '코스 완주나 미션 달성으로 받은 뱃지는 「뱃지 보관함」에 모여요. 「도전 중」 탭에서 다음 미션을 확인하세요.',
    art: <BadgeGuideArt />,
  },
  {
    title: '러닝 결과 이미지 공유하기', path: '러닝 결과 → 공유 하기',
    body: '「공유 하기」로 결과 이미지를 미리 보고 저장하거나 보내세요. 코스를 파일로 남기려면 저장한 「코스 상세」에서 「GPX파일 저장」을 누르세요.',
    art: <ShareGuideArt />,
  },
];

export default function ServiceGuide() {
  const c = useThemeColors();
  const light = c.background === colors.background;
  const heading = light ? '#253044' : c.text;
  const instruction = light ? '#45404A' : c.muted;
  return <OverviewPage title="이용 방법" contentStyle={overviewStyles.guideContent}>
    <View style={styles.group}>
      <AppText accessibilityRole="header" weight="bold" style={[styles.title, { color: heading }]}>코스 만들기부터{'\n'}러닝 기록 공유까지</AppText>
      <AppText style={{ color: heading, fontSize: 15, lineHeight: 23.25 }}>아래 순서대로 눌러 첫 러닝아트를 완성해 보세요.</AppText>
    </View>
    {steps.map(({ title, path, body, art }, index) => <View key={title} style={styles.group}>
      <View accessible accessibilityRole="header" accessibilityLabel={`${index + 1}단계, ${title}`} style={styles.stepHeading}>
        <View testID={`guide-step-label-${index+1}`} style={[styles.stepLabel,{backgroundColor:c.stepSurface}]}><AppText weight="bold" style={[styles.stepLabelText,{color:c.stepText}]}>STEP 0{index + 1}</AppText></View>
        <AppText weight="bold" style={[styles.heading, { color: heading }]}>{title}</AppText>
      </View>
      {art}
      <View testID={`guide-path-${index+1}`} style={[styles.path,{backgroundColor:c.pathSurface}]}><AppText weight="bold" style={[styles.pathText,{color:c.pathText}]}>{path}</AppText></View>
      <AppText style={[styles.description, { color: instruction }]}>{body}</AppText>
    </View>)}
    <OverviewAction screen="guide" />
    <MapCredits bundledPreview />
  </OverviewPage>;
}

const styles = StyleSheet.create({
  group: { gap: 9 },
  title: { fontSize: 29, lineHeight: 44.95 },
  stepHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepLabel: { borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3 },
  stepLabelText: { fontSize: 11, lineHeight: 16.5 },
  heading: { flex: 1, fontSize: 19, lineHeight: 28.5 },
  path: { paddingHorizontal: 18, paddingVertical: 9 },
  pathText: { fontSize: 13, lineHeight: 20.15 },
  description: { paddingHorizontal: 4, fontSize: 15, lineHeight: 22.5 },
});
