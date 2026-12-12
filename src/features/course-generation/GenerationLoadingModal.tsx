import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { AccessibilityInfo, Animated, Easing, Modal, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { useThemeColors } from '@/theme/ThemeProvider';

// Figma RunPen · 달리기 동작 (988:2846): poses 0…7, 65ms each, instant loop.
const runnerPoses = [
  require('../../../assets/generation/loading/runner-0.svg'),
  require('../../../assets/generation/loading/runner-1.svg'),
  require('../../../assets/generation/loading/runner-2.svg'),
  require('../../../assets/generation/loading/runner-3.svg'),
  require('../../../assets/generation/loading/runner-4.svg'),
  require('../../../assets/generation/loading/runner-5.svg'),
  require('../../../assets/generation/loading/runner-6.svg'),
  require('../../../assets/generation/loading/runner-7.svg'),
];

function FigmaLoadingRunner({ animate }: { animate: boolean }) {
  const [frame] = useState(() => new Animated.Value(0));
  useEffect(() => {
    frame.setValue(0);
    if (!animate) return;
    // One native clock keeps all eight poses moving while JS saves the run.
    const animation = Animated.loop(Animated.timing(frame, {
      toValue: runnerPoses.length, duration: runnerPoses.length * 65,
      easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    animation.start();
    return () => animation.stop();
  }, [animate, frame]);
  return <View testID="generation-running-character" accessible={false} style={{ width: 28.607, height: 31.618 }}>
    {runnerPoses.map((source, index) => <Animated.View key={index} testID={`generation-runner-pose-${index}`}
      style={{ position: 'absolute', width: 28.607, height: 31.618, opacity: !animate ? (index === 0 ? 1 : 0) : frame.interpolate({
        inputRange: index === 0 ? [0, 0.9999, 1, 8] : [0, index - 0.0001, index, index + 0.9999, index + 1, 8.0001],
        outputRange: index === 0 ? [1, 1, 0, 0] : [0, 0, 1, 1, 0, 0],
        extrapolate: 'clamp',
      }) }}>
      <Image source={source} contentFit="contain" transition={0} accessible={false} style={{ width: 28.607, height: 31.618 }} />
    </Animated.View>)}
  </View>;
}

export function GenerationLoadingModal({ visible, message = '코스 생성 요청을 준비하고 있어요.', title = '러닝아트를 그리고 있어요.', onCancel }: { visible: boolean; message?: string; title?: string; onCancel?(): void }) {
  const c = useThemeColors(), [progress] = useState(() => new Animated.Value(0)), [reduceMotion, setReduceMotion] = useState(true), [trackWidth,setTrackWidth] = useState(268);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduceMotion(value); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    progress.setValue(0);
    if (!visible || reduceMotion) return;
    // User-requested slower travel; this is activity, not server completion percentage.
    const animation = Animated.loop(Animated.timing(progress, { toValue: 1, duration: 7000, easing: Easing.linear, useNativeDriver: true }));
    animation.start();
    return () => animation.stop();
  }, [visible, progress, reduceMotion]);
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel ?? (() => undefined)}>
    <View style={styles.overlay}>
      <View accessibilityViewIsModal testID="generation-loading-modal" style={[styles.dialog, { backgroundColor: c.surface }]}>
        <View style={{ gap: 0 }}>
          <AppText accessibilityRole="header" weight="bold" style={styles.title}>{title}</AppText>
          <AppText weight="bold" style={styles.subtitle}>잠시만 기다려 주세요.</AppText>
        </View>
        <View onLayout={e=>setTrackWidth(e.nativeEvent.layout.width)} accessible accessibilityRole="progressbar" accessibilityLabel={message} style={styles.progress}>
          <View style={styles.track} />
          <Animated.View style={[styles.track, { backgroundColor: '#fb5603', transformOrigin: 'left center', transform: [{ scaleX: progress }] }]} />
          <Animated.View style={[styles.runner, { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0,trackWidth * 324 / 356)] }) }] }]}>
            <FigmaLoadingRunner key={`${visible}-${reduceMotion}`} animate={visible && !reduceMotion} />
          </Animated.View>
        </View>
        <AppText testID="generation-loading-message" accessibilityLiveRegion="polite" weight="bold" style={[styles.description,{color:c.muted}]}>{message}</AppText>
        {onCancel && <View style={{ paddingVertical: 10, width: '100%', alignItems: 'center' }}>
          <Pressable accessibilityRole="button" testID="cancel-route" onPress={onCancel} style={[styles.cancel,{backgroundColor:c.surface,borderColor:c.outline}]}>
            <AppText weight="bold" style={{ color: c.muted, fontSize: 14, textAlign: 'center' }}>취소</AppText>
          </Pressable>
        </View>}
      </View>
    </View>
  </Modal>;
}
const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 23, backgroundColor: 'rgba(0,0,0,0.4)' },
  dialog: { width: '100%', maxWidth: 366, minHeight: 277, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 25.5, gap: 15, alignItems: 'center', justifyContent: 'center', boxShadow: '0px 0px 5px rgba(0,0,0,0.15)' },
  title: { fontSize: 20, lineHeight: 26, textAlign: 'center' }, subtitle: { fontSize: 16, lineHeight: 26, textAlign: 'center' },
  progress: { width: 268, maxWidth: '100%', height: 36.135 },
  track: { position: 'absolute', left: 12.04, right: 12.05, top: 30.11, height: 2.258, borderRadius: 1.129, backgroundColor: '#ffe4d6' },
  runner: { position: 'absolute', left: 0, top: 0.75 },
  description: { width: 268, maxWidth: '100%', color: '#828387', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  cancel: { width: 212, maxWidth: '100%', minHeight: 35, paddingHorizontal: 20, paddingVertical: 5, borderWidth: 1, borderColor: '#b3b3b3', borderRadius: 10, justifyContent: 'center', backgroundColor: '#fff' },
});
