import { useMapTransfer } from '@/modules/map/use-map-transfer';
import { MapTransferControl } from '@/features/map/MapTransferControl';
import { Image as AssetImage } from 'expo-image';
import { Camera, GeoJSONSource, Layer, Map, type CameraRef, type MapRef } from '@maplibre/maplibre-react-native';
import { useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { mapStyleUrl, themedMapStyle } from '@/modules/map/config';
import { useThemeColors } from '@/theme/ThemeProvider';
import { hideMapBuildings } from '@/modules/map/buildings';
import { angle, type Coordinate } from '@/modules/guidance/geometry';
import type { GuidanceState } from '@/modules/guidance/engine';
import { RouteTrailLayers } from '@/modules/map/RouteTrailLayers';

const basicStyle = { version: 8 as const, sources: {}, layers: [{ id: 'background', type: 'background' as const, paint: { 'background-color': '#EDEFEA' } }] };
const baseStyleUrl = mapStyleUrl(process.env.EXPO_PUBLIC_MAPTILER_API_KEY);
const line = (coordinates: Coordinate[]) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates } });
export default function GuidanceMap({ route, state, positionLabel = '가상 위치로 지도 이동', showPosition = true, recenterAtBottom = false, recenterBottom = 240, onRecenter, heading, navigationMode=false, gesturesEnabled=true, compassTop, creditsBottom=2 }: { route: Coordinate[]; state: GuidanceState; positionLabel?: string; showPosition?: boolean; recenterAtBottom?: boolean; recenterBottom?:number; onRecenter?():void; heading?:number; navigationMode?:boolean; gesturesEnabled?:boolean; compassTop?:number; creditsBottom?:number }) {
  const allowed = useMapTransfer().allowed;
  const c = useThemeColors(), styleUrl = allowed && baseStyleUrl ? themedMapStyle(baseStyleUrl, c.background === '#121212') : null;
  const camera = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  const lastBearing = useRef<number | undefined>(undefined);
  const buildingUpdate = useRef<Promise<boolean>>(Promise.resolve(true));
  const [follow, setFollow] = useState(true), [background, setOnline] = useState(!!baseStyleUrl), [ready, setReady] = useState(false);
  const online = background && !!styleUrl;
  useEffect(() => {
    if (!ready || (!follow&&!navigationMode)) return;
    if(heading!==undefined&&Number.isFinite(heading)){
      const previous=lastBearing.current;
      // Keep angles continuous at north and suppress a tiny oscillation.
      const delta=previous===undefined?0:angle(heading-previous);
      lastBearing.current=previous===undefined?heading:Math.abs(delta)<3?previous:previous+delta;
    }
    camera.current?.easeTo({center:state.position,...(lastBearing.current===undefined?{}:{bearing:lastBearing.current}),zoom:16.5,duration:navigationMode?300:200});
  }, [follow, ready, state.position,heading,navigationMode]);
  useEffect(() => {
    if (ready || !online) return;
    const timeout = setTimeout(() => { setOnline(false); }, 8000);
    return () => clearTimeout(timeout);
  }, [ready, online]);
  return <View style={styles.fill}>
    <Map ref={map} key={online ? 'online' : 'offline'} testID="guidance-map" style={styles.fill} mapStyle={online && styleUrl ? styleUrl : basicStyle} attribution={false} logo={false} dragPan={gesturesEnabled&&!navigationMode} touchZoom={gesturesEnabled} touchRotate={gesturesEnabled&&!navigationMode} touchPitch={false}
      compass={compassTop!==undefined} compassHiddenFacingNorth={false} compassPosition={compassTop===undefined?undefined:{top:compassTop,right:32}}
      onDidFinishLoadingStyle={() => {
        buildingUpdate.current = (online && styleUrl ? hideMapBuildings(map.current) : Promise.resolve())
          .then(() => true, () => { setReady(false); setOnline(false); return false; });
      }}
      onDidFinishLoadingMap={() => {
        void buildingUpdate.current.then(applied => { if (applied) setReady(true); });
      }} onDidFailLoadingMap={() => { setReady(false); setOnline(false); }}
      onRegionWillChange={event => { if (!navigationMode&&gesturesEnabled&&event.nativeEvent.userInteraction) setFollow(false); }}>
      <Camera ref={camera} initialViewState={{ center: route[0], zoom: 16 }} />
      <RouteTrailLayers id="guidance" route={route} paths={state.trace}/>
      {state.returnPath.length >= 2 && <GeoJSONSource id="guidance-return" data={line(state.returnPath)}><Layer id="guidance-return-line" beforeId="guidance-course-outline" type="line" paint={{ 'line-color': '#9C4308', 'line-width': 5, 'line-dasharray': [2, 1] }} /></GeoJSONSource>}
      {(!state.phase||state.lapStart) && <GeoJSONSource id="guidance-start" data={{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: state.lapStart??route[0] } }}><Layer id="guidance-start-dot" type="circle" paint={{ 'circle-radius': 6, 'circle-color': '#B7580A', 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2 }} /></GeoJSONSource>}
      {showPosition && <GeoJSONSource id="guidance-position" data={{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: state.position } }}>
        <Layer id="guidance-halo" type="circle" paint={{ 'circle-radius': 18, 'circle-color': '#298CD5', 'circle-opacity': 0.2 }} />
        <Layer id="guidance-dot" type="circle" paint={{ 'circle-radius': 8, 'circle-color': '#147FC1', 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 4 }} />
      </GeoJSONSource>}
    </Map>
    <Pressable testID="guidance-recenter" accessibilityLabel={positionLabel} accessibilityRole="button" style={[styles.recenter,recenterAtBottom&&{top:undefined,bottom:recenterBottom,left:32,right:undefined}]} onPress={() => {
      setFollow(true);
      const view={center:state.position,...(heading===undefined?{}:{bearing:heading}),zoom:16.5};
      camera.current?.easeTo({...view,duration:navigationMode?300:200});
      onRecenter?.();
    }}><AssetImage source={require('../../../assets/running/locate.svg')} style={{width:16,height:16}} /></Pressable>
    <View pointerEvents="box-none" style={[styles.credits, { bottom: creditsBottom }]}>
      {!allowed && baseStyleUrl ? <MapTransferControl /> : <Pressable testID="guidance-background" accessibilityRole="button" style={styles.creditBadge}
        onPress={() => { setReady(false); setOnline(value => !value && !!styleUrl); }}>
        <Text style={styles.credit} maxFontSizeMultiplier={1.3}>{online ? '배경 끄기' : '배경 켜기'}</Text>
      </Pressable>}
      {online ? <>
        <Pressable accessibilityRole="link" accessibilityLabel="MapTiler 홈페이지" style={styles.creditBadge}
          onPress={() => void Linking.openURL('https://www.maptiler.com/').catch(() => {})}>
          <Image source={require('@/assets/images/maptiler-logo.png')} style={styles.creditLogo} resizeMode="contain" />
        </Pressable>
        <Pressable accessibilityRole="link" style={styles.creditBadge}
          onPress={() => void Linking.openURL('https://www.maptiler.com/copyright/').catch(() => {})}>
          <Text style={styles.credit} maxFontSizeMultiplier={1.3}>© MapTiler</Text>
        </Pressable>
        <Pressable accessibilityRole="link" style={styles.creditBadge}
          onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {})}>
          <Text style={styles.credit} maxFontSizeMultiplier={1.3}>© OpenStreetMap contributors</Text>
        </Pressable>
      </> : <Text style={[styles.creditBadge, styles.credit]}>배경 지도 없이 경로 표시</Text>}
    </View>
  </View>;
}
const styles = StyleSheet.create({
  fill: { flex: 1 },
  recenter: { position: 'absolute', top: 190, right: 18, width: 46, height: 46, backgroundColor: '#FFF', borderRadius: 24, alignItems: 'center', justifyContent: 'center', elevation: 3 },
  credits: { position: 'absolute', left: 6, right: 6, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap' },
  creditBadge: { backgroundColor: '#FFFFFFEB', borderRadius: 4, paddingHorizontal: 3, paddingVertical: 2 },
  credit: { fontSize: 10, color: '#334F55' },
  creditLogo: { width: 48, height: 13 },
});
