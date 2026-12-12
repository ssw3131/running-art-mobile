import { Image } from 'expo-image';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Animated, PanResponder, Pressable, View } from 'react-native';
import { AppModal, AppText, Button, TextField } from '@/components/ui';
import { GENERATION_DISTANCES, MAX_GENERATION_DISTANCE } from '@/modules/route-engine/service-shapes';
import { useThemeColors } from '@/theme/ThemeProvider';

/** The slider is interactive geometry; the tick marks use the original Figma asset. */
export function GenerationDistanceInput({ value, onChange }: { value: number; onChange(value: number): void }) {
  const c = useThemeColors();
  const [open, setOpen] = useState(false), [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  useFocusEffect(useCallback(() => () => setOpen(false), []));
  const width = useRef(300), touchStart = useRef(0), pageLeft = useRef<number|null>(null), dragging = useRef(false), lastKm = useRef(value);
  const [position] = useState(()=>new Animated.Value((Math.min(10,value)-1)/9));
  useLayoutEffect(()=>{lastKm.current=value;if(!dragging.current)position.setValue((Math.min(10,value)-1)/9);},[value,position]);
  const change = useRef(onChange);
  useLayoutEffect(() => { change.current = onChange; }, [onChange]);
  const moreButton = useRef<View>(null);
  // Native responder construction only registers callbacks; refs are read on gesture events.
  // Keep this resource stable even when the parent's onChange closure is replaced.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() => {
    const select = (x: number, snap = false) => {
      const fraction=Math.max(0,Math.min(1,x/width.current)),km=Math.round(fraction*9)+1;
      position.setValue(snap?(km-1)/9:fraction);
      if(km!==lastKm.current){lastKm.current=km;change.current(km);}
    };
    let direction: 'pending' | 'horizontal' | 'vertical' = 'pending';
    return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 6 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onMoveShouldSetPanResponderCapture: (_event, gesture) => Math.abs(gesture.dx) > 6 && Math.abs(gesture.dx) > Math.abs(gesture.dy)*1.2,
    // A touch can become a vertical page scroll. Do not change the distance
    // until it is a horizontal drag or a released tap.
    onPanResponderGrant: event => { touchStart.current = event.nativeEvent.locationX; pageLeft.current=Number.isFinite(event.nativeEvent.pageX)?event.nativeEvent.pageX-event.nativeEvent.locationX:null; direction = 'pending'; },
    onPanResponderMove: (_event, gesture) => {
      if (direction === 'pending' && Math.max(Math.abs(gesture.dx), Math.abs(gesture.dy)) > 6) {
        direction = Math.abs(gesture.dx) > Math.abs(gesture.dy) ? 'horizontal' : 'vertical';
      }
      if (direction === 'horizontal') {dragging.current=true;select(touchStart.current + gesture.dx);}
    },
    onPanResponderRelease: (event, gesture) => {
      // PanResponder dx stops at the last move; release can carry a later endpoint.
      if (direction === 'horizontal') select(pageLeft.current!==null&&Number.isFinite(event.nativeEvent.pageX)?event.nativeEvent.pageX-pageLeft.current:event.nativeEvent.locationX,true);
      else if (direction === 'pending' && Math.max(Math.abs(gesture.dx), Math.abs(gesture.dy)) <= 6) select(touchStart.current,true);
      dragging.current=false;
      direction = 'pending';
    },
    onPanResponderTerminationRequest: () => direction !== 'horizontal',
    onPanResponderTerminate: () => { dragging.current=false;position.setValue((Math.min(10,lastKm.current)-1)/9);direction = 'pending'; },
    onShouldBlockNativeResponder: () => false,
    });
  });
  const apply = () => {
    const km = Number(draft.trim());
    if (!/^\d+$/.test(draft.trim()) || km < 11 || km > MAX_GENERATION_DISTANCE) {
      setError(`11~${MAX_GENERATION_DISTANCE}km 사이의 정수를 입력해 주세요.`); return;
    }
    onChange(km); setOpen(false);
  };
  const sliderValue = Math.min(10, value), percent = position.interpolate({inputRange:[0,1],outputRange:['0%','100%']});
  return <View style={{ gap: 12, marginTop: 20 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
      <AppText variant="heading" weight="bold">2. 목표 러닝 거리</AppText>
      <Pressable ref={moreButton} testID="distance-more" accessibilityRole="button" onPress={() => {
        setDraft(value > 10 ? String(value) : ''); setError(''); setOpen(true);
      }} style={{ minHeight: 48, justifyContent: 'center' }}>
        <AppText style={{ color: c.subtle }}>더 먼 거리 설정 ›</AppText>
      </Pressable>
    </View>
    <AppText testID="distance-value" family="roboto" weight="black" variant="metric" style={{ textAlign: 'center' }}>
      {value}<AppText weight="black" variant="heading"> km</AppText>
    </AppText>
    {value > 10 && <AppText variant="caption" style={{ textAlign: 'center', color: c.subtle }}>직접 입력한 거리 · 슬라이더를 움직이면 1~10km로 변경돼요.</AppText>}
    <View style={{ width: 308, maxWidth: '100%', alignSelf: 'center', paddingHorizontal: 4 }}>
      <View testID="distance-slider" accessible accessibilityRole="adjustable" accessibilityLabel="목표 러닝 거리 1~10km"
        accessibilityValue={{ min: 1, max: 10, now: sliderValue, text: value > 10 ? `직접 입력 ${value}km. 조절하면 1~10km로 변경` : `${value}km` }}
        accessibilityActions={[{ name: 'increment', label: '1km 늘리기' }, { name: 'decrement', label: '1km 줄이기' }]}
        onAccessibilityAction={event => { const action = event.nativeEvent.actionName;
          if (action === 'increment' || action === 'decrement') onChange(Math.max(1, Math.min(10, sliderValue + (action === 'increment' ? 1 : -1))));
        }}
        onLayout={event => { width.current = Math.max(1, event.nativeEvent.layout.width); }}
        {...responder.panHandlers} style={{ height: 48, justifyContent: 'center' }}>
        <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: c.divider }}>
          <Animated.View style={{ height: 4, width: percent, borderRadius: 2, backgroundColor: value > 10 ? c.subtle : c.action }} />
          <Animated.View testID="distance-thumb" style={{ position: 'absolute', top: -9, left: percent, marginLeft: -11, width: 22, height: 22, borderRadius: 11, backgroundColor: value > 10 ? c.subtle : c.action }} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -12, marginTop: -8 }}>
        {GENERATION_DISTANCES.map(km => <Pressable key={km} testID={`distance-${km}`} accessibilityRole="button" accessibilityLabel={`${km} km`}
          accessibilityState={{ selected: value === km }} onPress={() => onChange(km)} style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
          <Image source={require('../../../assets/generation/distance-tick.svg')} accessible={false} style={{ width: 3, height: 3 }} />
        </Pressable>)}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{[1, 5, 10].map(km => <AppText key={km} variant="caption" style={{ color: c.muted }}>{km}km</AppText>)}</View>
    </View>
    <AppModal visible={open} title="더 먼 거리 설정" onClose={() => setOpen(false)} returnFocusRef={moreButton}
      footer={<View style={{ gap: 8 }}><Button label="적용" testID="distance-apply" onPress={apply} />
        <Button label="취소" testID="distance-cancel" variant="outline" onPress={() => setOpen(false)} /></View>}>
      <View style={{ width: '100%' }}><TextField label="목표 러닝 거리 (km)" testID="distance-input" value={draft}
        onChangeText={text => { setDraft(text); setError(''); }} keyboardType="number-pad" returnKeyType="done"
        onSubmitEditing={apply} error={error} hint={`11~${MAX_GENERATION_DISTANCE}km · 1km 단위`} /></View>
    </AppModal>
  </View>;
}
