import { useEffect,useState,useSyncExternalStore } from 'react';
import { View,ActivityIndicator } from 'react-native';
import { AppText,Button } from '@/components/ui';
import { AppAlert } from '@/components/ui/app-alert';
import { AccountPage,useAccountColors } from '@/features/account/ui';
import { useAccountData } from '@/features/account/use-account';
import { requestLocationUse } from '@/features/map/location-use';
import { locationConsent } from '@/modules/location-consent/runtime';
import { emptyConsent,type LocationScope } from '@/modules/location-consent/model';
export default function AccountLocation(){
 const data=useAccountData(),colors=useAccountColors(data.preferences.theme);
 const status=useSyncExternalStore(locationConsent.subscribe,locationConsent.snapshot,locationConsent.snapshot);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 async function work(action:()=>Promise<unknown>){setBusy(true);setError('');setMessage('');try{await action();}catch(e){setError(e instanceof Error?e.message:'서버와 연결하지 못했어요. 중지·철회 요청은 다시 확인해 주세요.');}finally{setBusy(false);}}
 useEffect(()=>{let active=true;void locationConsent.refresh().catch(e=>{if(active)setError(e instanceof Error?e.message:'서버 상태를 확인하지 못했어요.');});return()=>{active=false;};},[]);
 function revoke(scope:LocationScope){AppAlert.alert('위치정보 이용 동의를 철회할까요?',scope==='running'?'GPS 러닝 수집과 전송을 중단합니다. 이 계정의 기존 러닝 기록은 GPS 경로와 거리·운동 시간 등 요약까지 기기와 서버에서 삭제됩니다. 저장 코스와 외부로 저장한 GPX 파일은 유지됩니다.':'현재 위치 조회 동의를 철회하고 진행 중인 위치 조회를 중단합니다. 저장 코스와 러닝 기록은 삭제하지 않습니다.',[{text:'취소',style:'cancel'},{text:'동의 철회',style:'destructive',onPress:()=>void work(async()=>{await locationConsent.change(scope,'revoke');setMessage('동의 철회와 해당 범위의 서버 삭제가 완료됐어요. 다른 기기의 기기 사본은 다시 연결할 때 정리됩니다.');})}]);}
 return <AccountPage title="위치정보 관리" colors={colors}>
  <AppText>휴대폰 위치 권한과 앱의 위치정보 이용 동의는 별도로 관리해요. 일시중지는 기록을 유지하며 위치 사용을 멈추고, 동의 철회는 아래 안내한 범위의 기록을 삭제해요.</AppText>
  {busy&&<ActivityIndicator accessibilityLabel="위치정보 동의 처리 중"/>}
  {!!error&&<AppText accessibilityRole="alert" style={{color:colors.danger}}>{error}</AppText>}
  {!!message&&<AppText accessibilityRole="alert">{message}</AppText>}
  {(['current','running'] as const).map(scope=>{const s=status?.scopes.find(s=>s.scope===scope)??emptyConsent(scope);return <View key={scope} style={{padding:18,gap:12,borderWidth:1,borderColor:colors.border,borderRadius:14}}>
   <AppText weight="bold">{scope==='current'?'현재 위치 조회':'GPS 러닝 기록'}</AppText>
   <AppText testID={'location-state-'+scope}>{!status?'서버 확인 필요':status.pending?.scope===scope?'이 기기 중단됨 · 서버 처리 대기':s.erasing?'동의 철회됨 · 서버 파일 삭제 중':s.state==='active'&&s.policy_id!==status?.policy?.id?'약관 변경 · 동의 필요':s.state==='active'?'이용 중':s.state==='paused'?'일시중지':'동의 필요'}</AppText>
   {s.policy_id&&<AppText>동의 약관: {s.policy_id}</AppText>}
   {s.state==='active'&&s.policy_id===status?.policy?.id?<Button disabled={busy} label="위치정보 이용 일시중지" onPress={()=>void work(async()=>{await locationConsent.change(scope,'pause');setMessage('위치정보 이용을 일시중지했어요. 기존 기록은 유지됩니다.');})}/>:<Button disabled={busy||s.erasing} label={s.state==='paused'?'위치정보 이용 재개':'동의하고 이용하기'} onPress={()=>void work(async()=>{if(s.state==='paused'&&s.policy_id===status?.policy?.id){await locationConsent.change(scope,'resume');setMessage('위치정보 이용을 재개했어요.');}else if(await requestLocationUse(scope))setMessage('동의가 기록됐어요. 위치 기능을 이용할 때 휴대폰 권한도 확인합니다.');})}/>}
   {s.state!=='revoked'&&<Button disabled={busy} variant="outline" label="위치정보 이용 동의 철회" onPress={()=>revoke(scope)}/>}
  </View>;})}
  <Button variant="outline" disabled={busy} label="처리 상태 다시 확인" onPress={()=>void work(()=>locationConsent.refresh())}/>
  <AppText>인터넷 연결이 끊겨도 이 기기의 중지 상태는 유지됩니다. 서버 삭제가 끝나지 않으면 완료로 표시하지 않으며, 앱에서 다시 연결할 때 처리 상태를 확인합니다.</AppText>
 </AccountPage>;
}
