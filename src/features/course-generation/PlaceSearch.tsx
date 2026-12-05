import { consentRequired, mapTransfer } from '@/modules/map/transfer-consent';
import { useMapTransfer } from '@/modules/map/use-map-transfer';
import { MapTransferControl } from '@/features/map/MapTransferControl';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Pressable, TextInput, View } from 'react-native';
import { AppText, Button, TextField } from '@/components/ui';
import { searchPlaces, type PlaceResult } from '@/modules/map/place-search';
import type { Origin } from '@/modules/route-engine/types';
import { useThemeColors } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { GenerationIcon } from './GenerationIcon';

export function PlaceSearch({ center, onChoose, compact = false, variant = 'default' }: { center: Origin; onChoose(place: PlaceResult): void; compact?: boolean; variant?: 'default' | 'course' }) {
  const c = useThemeColors();
  const consent = useMapTransfer();
  const [query, setQuery] = useState(''), [results, setResults] = useState<PlaceResult[]>([]);
  const [message, setMessage] = useState(''), [loading, setLoading] = useState(false);
  const [showConsent, setShowConsent] = useState(false);
  const request = useRef<AbortController | null>(null);
  const cancel = useCallback(() => { request.current?.abort(); request.current = null; setLoading(false); }, []);
  useEffect(() => mapTransfer.subscribe(() => { cancel(); setMessage(''); setResults([]); if (mapTransfer.snapshot().allowed) setShowConsent(false); }), [cancel]);
  useFocusEffect(useCallback(() => {
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') cancel(); });
    return () => { subscription.remove(); cancel(); };
  }, [cancel]));
  const search = async () => {
    cancel(); setMessage(''); setResults([]);
    if (!consent.allowed) { setShowConsent(true); return; }
    if (!query.trim()) { setMessage('검색할 장소나 주소를 입력해 주세요.'); return; }
    const active = new AbortController(); request.current = active; setLoading(true);
    try {
      const places = await searchPlaces(query, center, process.env.EXPO_PUBLIC_MAPTILER_API_KEY, active.signal);
      if (request.current !== active || active.signal.aborted) return;
      setResults(places); if (!places.length) setMessage('검색 결과가 없어요. 다른 이름이나 주소로 검색해 주세요.');
    } catch (error) {
      if (request.current === active && !active.signal.aborted) setMessage(error instanceof Error ? error.message : '검색하지 못했어요.');
    } finally { if (request.current === active) { request.current = null; setLoading(false); } }
  };
  const choose = (place: PlaceResult) => { cancel(); setResults([]); setQuery(place.name); Keyboard.dismiss(); onChoose(place); };
  return <View style={{ gap: 8 }}>
    {compact || variant === 'course' ? <View style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: variant === 'course' ? c.muted : c.border, borderRadius: 24, backgroundColor: c.surface, paddingLeft: 16, paddingRight: variant === 'course' ? 8 : 6 }}>
      <TextInput accessibilityLabel="현재 위치 또는 장소 검색" testID="place-search-input" value={query} maxLength={120}
        placeholder="현재 위치 또는 장소 검색" placeholderTextColor={c.placeholder} returnKeyType="search"
        onSubmitEditing={() => void search()} onChangeText={value => { cancel(); setQuery(value); setResults([]); setMessage(''); }}
        style={{ flex: 1, minHeight: 46, paddingVertical: 8, paddingHorizontal: 0, color: c.text, fontSize: variant === 'course' ? 16 : 14, ...(variant === 'course' ? { fontFamily: fonts.noto.regular, includeFontPadding: false } : {}) }} />
      <Pressable testID="place-search-submit" accessibilityRole="button" accessibilityLabel="장소 검색" accessibilityState={{ disabled: loading }} disabled={loading}
        onPress={() => void search()} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
        {variant === 'course' ? <GenerationIcon name="search" /> : <View accessible={false} style={{ width: 19, height: 19 }}>
          <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: c.text }} />
          <View style={{ position: 'absolute', left: 12, top: 12, width: 7, height: 2, borderRadius: 1, backgroundColor: c.text, transform: [{ rotate: '45deg' }] }} />
        </View>}
      </Pressable>
    </View> : <>
      <TextField label="장소·주소 검색" placeholder="현재 위치 또는 장소 검색" testID="place-search-input" value={query} maxLength={120}
        returnKeyType="search" onSubmitEditing={() => void search()} onChangeText={value => { cancel(); setQuery(value); setResults([]); setMessage(''); }} />
      <Button compact variant="outline" label={loading ? '검색 중…' : '장소 검색'} testID="place-search-submit" disabled={loading} onPress={() => void search()} />
    </>}
    {!!message && <AppText variant="caption" accessibilityLiveRegion="polite">{message}</AppText>}
    {showConsent && !consent.allowed && <><AppText variant="caption" accessibilityLiveRegion="polite">{consentRequired}</AppText><MapTransferControl /></>}
    {consent.allowed && results.map((place, index) => <Pressable key={`${place.id}-${index}`} testID={`place-result-${index}`} accessibilityRole="button"
      accessibilityLabel={`${place.name}, ${place.address}`} onPress={() => choose(place)}
      style={{ padding: 12, gap: 4, borderWidth: 1, borderRadius: 10, borderColor: c.border, backgroundColor: c.surface }}>
      <AppText weight="bold">{place.name}</AppText><AppText variant="caption" style={{ color: c.subtle }}>{place.address}</AppText>
    </Pressable>)}
    {!!results.length && <AppText variant="caption">장소 검색 © MapTiler · © OpenStreetMap contributors</AppText>}
  </View>;
}
