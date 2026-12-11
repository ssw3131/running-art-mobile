import { useEffect, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { useThemeColors } from '@/theme/ThemeProvider';

export function GenerationLoadingModal({ visible, message = '코스 생성 요청을 준비하고 있어요.', onCancel }: { visible: boolean; message?: string; onCancel(): void }) {
  const c = useThemeColors(), [progress] = useState(() => new Animated.Value(0)), [stride] = useState(() => new Animated.Value(0)), [trackWidth,setTrackWidth] = useState(268);
  useEffect(() => {
    if (!visible) return;
    progress.setValue(0);
    // Indeterminate activity, not an invented server completion percentage.
    const animation = Animated.loop(Animated.timing(progress, { toValue: 1, duration: 7000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }));
    const running = Animated.loop(Animated.sequence([
      Animated.timing(stride, { toValue: 1, duration: 380, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(stride, { toValue: 0, duration: 380, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    stride.setValue(0);
    animation.start(); running.start();
    return () => { animation.stop(); running.stop(); };

  }, [visible, progress, stride]);
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
    <View style={styles.overlay}>
      <View accessibilityViewIsModal testID="generation-loading-modal" style={[styles.dialog, { backgroundColor: c.surface }]}>
        <View style={{ gap: 0 }}>
          <AppText accessibilityRole="header" weight="bold" style={styles.title}>러닝아트를 그리고 있어요.</AppText>
          <AppText weight="bold" style={styles.subtitle}>잠시만 기다려 주세요.</AppText>
        </View>
        <View onLayout={e=>setTrackWidth(e.nativeEvent.layout.width)} accessible accessibilityRole="progressbar" accessibilityLabel={message} style={styles.progress}>
          <View style={styles.track} />
          <Animated.View style={[styles.track, { right: undefined, width: 24, backgroundColor: '#fb5603', transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0,trackWidth-48)] }) }] }]} />
          <Animated.View style={[styles.runner, { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0,trackWidth-29)] }) }] }]}>
            <View testID="generation-running-character" accessible={false} style={{width:29,height:32}}>
              <View style={{position:'absolute',left:17,top:0,width:6,height:6,borderRadius:3,backgroundColor:c.action}} />
              <View style={{position:'absolute',left:12,top:7,width:4,height:13,borderRadius:2,backgroundColor:c.action,transform:[{rotate:'25deg'}]}} />
              {[false,true].map(back=><Animated.View key={`leg-${back}`} style={{position:'absolute',left:12,top:17,width:3,height:9,transformOrigin:'top center',transform:[{rotate:stride.interpolate({inputRange:[0,1],outputRange:back?['50deg','-50deg']:['-50deg','50deg']})}]}}>
                <View style={{width:3,height:9,borderRadius:2,backgroundColor:c.action}} />
                <View style={{position:'absolute',top:7,left:0,width:3,height:8,borderRadius:2,backgroundColor:c.action,transformOrigin:'top center',transform:[{rotate:'-45deg'}]}} />
              </Animated.View>)}
              {[false,true].map(back=><Animated.View key={`arm-${back}`} style={{position:'absolute',left:15,top:8,width:2.5,height:8,transformOrigin:'top center',transform:[{rotate:stride.interpolate({inputRange:[0,1],outputRange:back?['-60deg','50deg']:['50deg','-60deg']})}]}}>
                <View style={{width:2.5,height:8,borderRadius:2,backgroundColor:c.action}} />
                <View style={{position:'absolute',top:6,width:2.5,height:6,borderRadius:2,backgroundColor:c.action,transformOrigin:'top center',transform:[{rotate:'-75deg'}]}} />
              </Animated.View>)}
            </View>
          </Animated.View>
        </View>
        <AppText testID="generation-loading-message" accessibilityLiveRegion="polite" weight="bold" style={[styles.description,{color:c.muted}]}>{message}</AppText>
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
