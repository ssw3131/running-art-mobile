import type { PropsWithChildren } from 'react';
import { ScrollView, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '@/theme/ThemeProvider';

export function PackPage({ children,selection=false }: PropsWithChildren<{selection?:boolean}>) {
  const c = useThemeColors(), insets = useSafeAreaInsets(), { width } = useWindowDimensions();
  return <ScrollView testID="pack-scroll" style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ width: '100%', maxWidth: selection?412:680, alignSelf: 'center',
    paddingHorizontal: selection?26:width < 360 ? 24 : 32, paddingTop: selection?45:40, paddingBottom: Math.max(32, insets.bottom + 20), gap: selection?36:28 }}>{children}</ScrollView>;
}
