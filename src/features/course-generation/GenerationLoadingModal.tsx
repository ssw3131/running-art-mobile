import { useEffect, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { AppText } from '@/components/ui';
import { useThemeColors } from '@/theme/ThemeProvider';

export function GenerationLoadingModal({ visible, onCancel }: { visible: boolean; onCancel(): void }) {
  const c = useThemeColors(), [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible) return;
    progress.setValue(0);
    // Indeterminate activity, not an invented server completion percentage.
    const animation = Animated.loop(Animated.timing(progress, { toValue: 1, duration: 2400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }));
    animation.start();
    return () => animation.stop();
  }, [visible, progress]);
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
    <View style={styles.overlay}>
      <View accessibilityViewIsModal testID="generation-loading-modal" style={[styles.dialog, { backgroundColor: c.surface }]}>
        <View style={{ gap: 0 }}>
          <AppText accessibilityRole="header" weight="bold" style={styles.title}>러닝아트를 그리고 있어요.</AppText>
          <AppText weight="bold" style={styles.subtitle}>잠시만 기다려 주세요.</AppText>
        </View>
        <View accessible accessibilityRole="progressbar" accessibilityLabel="코스를 계산하고 있어요" style={styles.progress}>
          <View style={styles.track} />
          <Animated.View style={[styles.track, { right: undefined, width: 24, backgroundColor: '#fb5603', transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 219] }) }] }]} />
          <Animated.View style={[styles.runner, { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 239] }) }] }]}>
            <Image source={require('../../../assets/generation/loading-runner.svg')} accessible={false} style={{ width: 28.607, height: 31.618 }} />
          </Animated.View>
        </View>
        <AppText weight="bold" style={styles.description}>{'서버에서 주변 도로를 확인하고 코스를\n계산하고 있어요.'}</AppText>
        <View style={{ paddingVertical: 10, width: '100%', alignItems: 'center' }}>
          <Pressable accessibilityRole="button" testID="cancel-route" onPress={onCancel} style={[styles.cancel,{backgroundColor:c.surface,borderColor:c.outline}]}>
            <AppText weight="bold" style={{ color: c.muted, fontSize: 14, textAlign: 'center' }}>취소</AppText>
          </Pressable>
        </View>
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
