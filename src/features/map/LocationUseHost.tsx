import { useState, useSyncExternalStore } from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { AppModal, AppText, Button, Icon } from '@/components/ui';
import { useThemeColors } from '@/theme/ThemeProvider';
import { locationUse } from './location-prompt';

export function LocationUseHost() {
  const request=useSyncExternalStore(locationUse.subscribe,locationUse.snapshot,locationUse.snapshot),c=useThemeColors();
  const [policyFor,setPolicyFor]=useState<number|null>(null);
  if(!request)return null;
  const policy=policyFor===request.id,answer=(value:boolean)=>locationUse.answer(request.id,value);
  return <AppModal visible notice title={policy?'위치정보 이용약관':request.purpose==='running'?'러닝 중 위치 사용':'현재 위치 사용'}
    icon={policy?undefined:<Image source={require('../../../assets/location/figma-20261201/location-use.svg')} tintColor={c.selected} style={{width:34,height:34}}/>}
    onClose={()=>policy?setPolicyFor(null):answer(false)}
    footer={policy?<Button compact variant="outline" label="안내로 돌아가기" onPress={()=>setPolicyFor(null)}/>:<View style={{flexDirection:'row',gap:15,width:268,maxWidth:'100%',alignSelf:'center'}}>
      <Button testID="location-use-cancel" compact variant="outline" label="취소" style={{width:90}} onPress={()=>answer(false)}/>
      <Button testID="location-use-accept" compact label="동의하고 계속" style={{flex:1}} onPress={()=>answer(true)}/>
    </View>}>
    {policy?<AppText selectable style={{lineHeight:26}}>{request.policy.body}</AppText>:<View style={{gap:10,alignSelf:'stretch'}}>
      <AppText weight="bold" style={{fontSize:13,lineHeight:19,color:c.subtle}}>{request.purpose==='running'?'현재 위치를 확인하고 GPS 경로를 이 기기에 기록해요. 화면이 잠겨도 러닝 중에는 위치를 사용하며 일시정지·종료하면 수집을 멈춰요.':'현재 위치 조회에 동의하면 내 위치를 코스 출발지로 사용할 수 있어요.'}</AppText>
      <AppText weight="bold" style={{fontSize:13,lineHeight:19,color:c.subtle}}>온라인 지도·장소 검색·주소 조회는 ‘현재 위치 조회’와 MapTiler 국외 제공에 모두 동의한 뒤에 연결됩니다.</AppText>
      <AppText weight="bold" style={{fontSize:13,lineHeight:19,color:c.subtle}}>현재 위치 사용을 취소해도 출발지를 직접 선택할 수 있어요.{request.purpose==='running'?' GPS 러닝은 시작되지 않아요.':''}</AppText>
      <Pressable testID="location-use-policy" accessibilityRole="link" onPress={()=>setPolicyFor(request.id)} style={{minHeight:48,flexDirection:'row',gap:8,alignItems:'center',justifyContent:'center',marginTop:8}}><AppText weight="bold" style={{fontSize:14,color:c.muted}}>위치정보 이용약관 보기</AppText><Icon name="chevronRight" color={c.muted}/></Pressable>
    </View>}
  </AppModal>;
}
