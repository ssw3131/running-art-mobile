import { useEffect, useLayoutEffect, useRef, type Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { cardGradient, cardSize, type CardContent, type CardOptions } from '@/modules/achievements/card';
import { fonts } from '@/theme/tokens';
import { AchievementImage as Image } from './AchievementImage';

type Props = {
  content: CardContent; format: CardOptions['format']; canvasRef: Ref<View>;
  onReady(): void; onError(): void;
};
const required = ['layout', 'gradient', 'runner', 'brand'];

export function ShareCard({ content, format, canvasRef, onReady, onError }: Props) {
  const loaded = useRef(new Set<string>()), done = useRef(false);
  const callbacks = useRef({ onReady, onError });
  useLayoutEffect(() => { callbacks.current = { onReady, onError }; }, [onReady, onError]);
  function fail() {
    if (!done.current) { done.current = true; callbacks.current.onError(); }
  }
  useEffect(() => {
    const timeout = setTimeout(fail, 15000);
    return () => clearTimeout(timeout);
  }, []);
  function ready(asset: string) {
    loaded.current.add(asset);
    if (!done.current && required.every(key => loaded.current.has(key))) {
      done.current = true;
      callbacks.current.onReady();
    }
  }

  const portrait = format === 'story';
  return <View ref={canvasRef} testID="share-export-canvas" collapsable={false} onLayout={() => ready('layout')}
    style={[styles.canvas, { height: cardSize(format).height / 3, paddingVertical: portrait ? 40 : 20 }]}>
    <Image source={{ uri: cardGradient(format) }} onDisplay={() => ready('gradient')} onError={fail} style={StyleSheet.absoluteFill}/>
    <View style={styles.header}>
      <View style={{ flex: 1, gap: 3 }}>
        {content.nickname && <Text allowFontScaling={false} numberOfLines={1} style={styles.nickname}>{content.nickname}님</Text>}
        {content.date && <Text allowFontScaling={false} style={styles.date}>{content.date}</Text>}
      </View>
      <View style={{ alignItems: 'center' }}>
        <Image source={require('../../../assets/achievements/brand-runner.png')} onDisplay={() => ready('runner')} onError={fail} contentFit="contain" style={{ width: 42, height: 22 }}/>
        <Image source={require('../../../assets/achievements/brand-name.png')} onDisplay={() => ready('brand')} onError={fail} contentFit="contain" style={{ width: 64, height: 17 }}/>
      </View>
    </View>
    <View style={{ gap: portrait ? 12 : 4 }}>
      <Text allowFontScaling={false} style={styles.heading}>{content.title}</Text>
      <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[styles.distance, { fontSize: portrait ? 72 : 62 }]}>{content.distance}</Text>
    </View>
    <View style={styles.metrics}>
      {([['활동 시간', content.duration], ['평균 페이스', content.pace]] as const).map(([label, value]) =>
        <View key={label} style={{ flex: 1, gap: 3 }}>
          <Text allowFontScaling={false} style={styles.label}>{label}</Text>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={styles.value}>{value}</Text>
        </View>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  canvas: { width: 360, paddingHorizontal: 24, borderRadius: 16, overflow: 'hidden', backgroundColor: '#FC3F80', justifyContent: 'space-between' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nickname: { fontFamily: fonts.noto.bold, color: 'white', fontSize: 18 },
  date: { fontFamily: fonts.noto.medium, color: 'white', fontSize: 13 },
  heading: { fontFamily: fonts.noto.bold, color: 'white', fontSize: 20 },
  distance: { fontFamily: fonts.roboto.black, color: 'white', includeFontPadding: false },
  metrics: { flexDirection: 'row', borderRadius: 12, padding: 16, gap: 12, backgroundColor: 'white' },
  label: { fontFamily: fonts.noto.medium, color: '#59545A', fontSize: 13 },
  value: { fontFamily: fonts.roboto.black, color: '#26262C', fontSize: 20 },
});
