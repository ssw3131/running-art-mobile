import { Image } from 'expo-image';
import { View } from 'react-native';

/** Original Figma sprite cropped to illustrations, excluding sample interface/text. */
export function SupportArt({ kind }: { kind: 'inquiry' | 'notice' }) {
  const rect = kind === 'inquiry' ? { x: 807, y: 199, w: 222, h: 159 } : { x: 1064, y: 199, w: 218, h: 159 };
  return <View accessible={false} style={{ width: '100%', aspectRatio: rect.w / rect.h, borderRadius: 20, overflow: 'hidden' }}>
    <Image source={require('../../../assets/support/scenes.png')} accessible={false} contentFit="fill"
      style={{ position: 'absolute', width: `${1536 / rect.w * 100}%`, height: `${1024 / rect.h * 100}%`, left: `${-rect.x / rect.w * 100}%`, top: `${-rect.y / rect.h * 100}%` }} />
  </View>;
}
