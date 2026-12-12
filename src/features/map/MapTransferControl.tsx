import { useState } from 'react';
import { View } from 'react-native';
import { AppModal, AppText, Button } from '@/components/ui';
import { mapTransfer } from '@/modules/map/transfer-consent';
import { useMapTransfer } from '@/modules/map/use-map-transfer';
import { useThemeColors } from '@/theme/ThemeProvider';

export function MapTransferControl({ label, centered = false }: { label?: string; centered?: boolean }) {
  const state = useMapTransfer(), c = useThemeColors();
  const [opened, setOpened] = useState<typeof state | null>(null);
  const [error, setError] = useState('');
  const granted = state.choice === 'granted';
  function confirmLocation() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Load the native location stack only when the user opens the location notice.
    const { requestLocationUse }: typeof import('./location-use') = require('./location-use');
    void requestLocationUse('current');
  }
  function decide(allow: boolean) {
    if (!opened) return;
    try { mapTransfer.decide(opened, allow); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : '설정을 변경하지 못했어요.'); }
    setOpened(null);
  }
  return <View testID={centered ? 'map-consent-center' : undefined} style={centered ? {flex:1,justifyContent:'center',alignItems:'center',padding:24,gap:12,backgroundColor:c.surface} : { gap: 4 }}>
    {centered && <><AppText weight="bold" style={{textAlign:'center'}}>지도를 보려면 동의가 필요해요</AppText>
      <AppText variant="caption" style={{textAlign:'center',color:c.muted}}>{granted && !state.locationAllowed ? '현재 위치 조회 동의를 확인하면 지도를 볼 수 있어요.' : '온라인 지도 이용을 위한 국외 제공 내용을 확인해 주세요.'}</AppText></>}
    <Button testID="map-transfer-settings" compact variant="outline" disabled={!state.subject} label={label ?? (centered ? granted && !state.locationAllowed ? '현재 위치 조회 동의 확인' : '내용 확인하고 지도 보기' : granted ? '지도 국외 제공 동의 관리' : '온라인 지도 사용 설정')}
      onPress={() => { if(centered && granted && !state.locationAllowed){confirmLocation();return;} setError(''); setOpened(state); }} />
    {!centered && granted && !state.locationAllowed && <Button testID="map-current-location-consent" compact variant="outline" label="현재 위치 조회 동의 확인"
      onPress={confirmLocation} />}
    {!centered && granted && <AppText testID="map-transfer-access-state" variant="caption">{state.allowed ? '온라인 지도 요청 허용' : '온라인 지도 요청 차단 중'}</AppText>}
    {!!error && <AppText accessibilityRole="alert">{error}</AppText>}
    {opened === state && <AppModal visible title="MapTiler 보안 목적 국외 제공 (선택)" onClose={() => setOpened(null)}
      footer={<View style={{ gap: 8 }}>
        {granted ? <Button testID="map-transfer-withdraw" label="동의 철회" onPress={() => decide(false)} /> : <Button testID="map-transfer-grant" label="국외 제공에 동의" onPress={() => decide(true)} />}
        <Button variant="outline" label={granted ? '닫기' : '동의하지 않음'} onPress={() => granted ? setOpened(null) : decide(false)} />
      </View>}>
      <AppText>온라인 지도 요청 시 MapTiler AG(스위스 소재)에 인터넷을 통해 접속 IP와 요청 정보가 전송됩니다. MapTiler는 플랫폼 보안과 부정 이용 방지를 위해 이를 독립적으로 처리합니다. 글로벌 CDN의 보안용 IP 로그는 최대 3개월 보관됩니다.</AppText>
      <AppText>장소 검색·주소 조회는 프랑스에서 처리됩니다. 한국에서 가장 가까운 지도 API 데이터센터는 싱가포르에 있습니다. 유럽 CDN은 요청 정보와 일부를 가린 IP 등을 3일, 서버는 요청 내용과 URL을 최대 2개월 보관합니다. 검색어와 좌표가 요청 로그에 남을 수 있습니다.</AppText>
      <AppText>지도 자원 요청에는 앱 식별자·버전, 지도 SDK 버전과 Android 환경 정보도 포함됩니다.</AppText>
      <AppText>지도를 표시할 때는 화면 영역, 장소를 검색할 때는 검색어와 검색 중심 좌표를 보냅니다. 주소·지역을 조회할 때는 해당 지점의 좌표를, 고도를 조회할 때는 코스를 따라 선택한 여러 지점의 좌표를 보냅니다.</AppText>
      <AppText>거부하거나 철회하면 온라인 지도와 장소·주소·고도 조회가 중단됩니다. 저장한 코스와 러닝 기록은 계속 볼 수 있어요. 이 기기의 지도 국외 제공 설정에서 언제든 선택을 바꿀 수 있어요.</AppText>
      <AppText>온라인 지도는 ‘현재 위치 조회’와 국외 제공에 모두 동의한 뒤에 연결됩니다. 현재 위치 조회를 일시중지한 동안에도 지도 요청을 보내지 않습니다. GPS 러닝 및 휴대폰 위치 권한은 따로 선택할 수 있어요.</AppText>
      <AppText>MapTiler 개인정보 문의는 support@maptiler.com으로 보내세요.</AppText>
    </AppModal>}
  </View>;
}
