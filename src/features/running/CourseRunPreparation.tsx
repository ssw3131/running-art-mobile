import { locationInterruption } from '@/modules/location-consent/interruption';
import { requestLocationUse } from '@/features/map/location-use';
import { AppAlert as Alert } from '@/components/ui/app-alert';
import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import { AppState, BackHandler, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { locationProviderFor } from '@/modules/location/expo-provider';
import { getStorage } from '@/modules/storage/database';
import { courseErrorMessage } from '@/modules/courses/model';
import { createGuidance } from '@/modules/guidance/engine';
import GuidanceMap from '@/features/guidance/GuidanceMap';
import { isStartFix, validateRunCourse, type RunCourse, type RunPreparation } from '@/modules/running/guidance';
import type { Fix } from '@/modules/running/model';
import { AppText as Text, AppModal, Button } from '@/components/ui';
import { ModeSwitch, RunningControls } from './RunningControls';

export default function CourseRunPreparation({ id, busy, onStart, restart = false }: { id: string; busy: boolean; restart?: boolean; onStart(prepared: RunPreparation): void }) {
  const insets=useSafeAreaInsets();
  const [focus,setFocus]=useState(false),chosenMode=useRef<'map'|'focus'|undefined>(undefined);
  const changeMode=()=>{const next=!focus;setFocus(next);chosenMode.current=next?'focus':'map';};
  const [notice,setNotice]=useState(false),[course,setCourse]=useState<RunCourse|null>(null),[fix,setFix]=useState<Fix|null>(null),[error,setError]=useState('');
  const disclosure=useRef<AbortController|null>(null);
  const allowed=useRef(false);
  const latestFix=useRef<Fix|null>(null);
  const generation=useRef(0),subscription=useRef<Location.LocationSubscription|null>(null),locating=useRef<number|null>(null);
  const cancelPreparation=useCallback(()=>{if(!busy)router.setParams({courseId:undefined,...(restart?{restart:undefined}:{})});},[busy,restart]);
  useFocusEffect(useCallback(()=>{
    const back=BackHandler.addEventListener('hardwareBackPress',()=>{cancelPreparation();return true;});
    return()=>back.remove();
  },[cancelPreparation]));
  const locate=useCallback(async()=>{
    if(locating.current!==null)return;
    const ticket=++generation.current;locating.current=ticket;subscription.current?.remove();subscription.current=null;setError('');setFix(null);latestFix.current=null;
    setCourse(null);
    try{
      const saved=await(await getStorage()).courses.get(id);
      if(ticket!==generation.current)return;
      setCourse(validateRunCourse({id:saved.id,name:saved.name,snapshot:saved.snapshot}));
      if(!allowed.current){
        disclosure.current=new AbortController();
        const accepted=await requestLocationUse('running',disclosure.current.signal);
        if(ticket!==generation.current)return;
        if(!accepted){setError('현재 위치를 사용하지 않아요. 다시 확인하려면 눌러 주세요.');return;}
        allowed.current=true;setNotice(true);
      }
      let permission=await Location.getForegroundPermissionsAsync();
      if(!permission.granted)permission=await Location.requestForegroundPermissionsAsync();
      if(!permission.granted||permission.android?.accuracy!=='fine')throw new Error('location-settings');
      if(!await Location.hasServicesEnabledAsync())throw new Error('GPS');
      if(ticket!==generation.current||AppState.currentState!=='active')return;
      const watch=await locationProviderFor('running',Location.Accuracy.BestForNavigation).watch(next=>{
        if(ticket!==generation.current)return;
        latestFix.current=next;if(isStartFix(next,Date.now()))setError('');setFix(next);
      },()=>{if(ticket===generation.current)setError('현재 위치를 확인하지 못했어요. 다시 시도해 주세요.');});
      if(ticket===generation.current)subscription.current=watch;else watch.remove();
    }catch(cause){if(ticket===generation.current)setError(cause instanceof Error&&['location-settings','GPS'].includes(cause.message)?'정확한 위치를 허용하고 기기의 GPS를 켜 주세요.':courseErrorMessage(cause));}
    finally{if(locating.current===ticket)locating.current=null;}
  },[id]);
  useFocusEffect(useCallback(()=>{
    void locate();
    const interruption=locationInterruption.subscribe(scope=>{if(scope==='running'){disclosure.current?.abort();allowed.current=false;generation.current++;locating.current=null;subscription.current?.remove();subscription.current=null;setFix(null);latestFix.current=null;setNotice(false);setError('위치정보 이용이 중단됐어요. 동의 상태를 다시 확인해 주세요.');}});
    const state=AppState.addEventListener('change',value=>{if(value==='background'){generation.current++;locating.current=null;subscription.current?.remove();subscription.current=null;setFix(null);latestFix.current=null;}if(value==='active'&&!subscription.current)void locate();});
    return()=>{interruption();disclosure.current?.abort();generation.current++;locating.current=null;subscription.current?.remove();subscription.current=null;latestFix.current=null;state.remove();};
  },[locate]));
  const preview=course?createGuidance(course.snapshot.route).snapshot():null;
  if(preview){preview.phase='approach';preview.lapStart=null;
    if(fix)preview.position=[fix.longitude,fix.latitude];
  }
  const finish=()=>Alert.alert('러닝 준비를 마칠까요?','코스 선택 화면으로 돌아갑니다.',[{text:'취소',style:'cancel'},{text:'확인',onPress:()=>router.setParams({courseId:undefined,...(restart?{restart:undefined}:{})})}]);
  return <View style={{flex:1,backgroundColor:focus?'#059C54':undefined}}>
    {!focus&&course&&preview&&<View style={{position:'absolute',inset:0}}><GuidanceMap route={course.snapshot.route} state={preview} positionLabel="현재 위치로 이동" showPosition={!!fix} recenterAtBottom onRecenter={()=>{if(!fix)void locate();}} recenterBottom={180+insets.bottom} creditsBottom={insets.bottom+2}/></View>}
    {focus&&<ScrollView testID="run-preparation-focus" contentContainerStyle={{flexGrow:1,padding:32,gap:20,alignItems:'center',justifyContent:'center'}}>
      <Text weight="bold" style={{fontSize:24,color:'#FFFFFF',textAlign:'center'}}>러닝을 준비하고 있어요</Text>
      <Text style={{color:'#FFFFFF',textAlign:'center'}}>{course?.name}</Text>
      <Text style={{color:'#FFFFFF'}}>현재 페이스</Text><Text weight="black" style={{fontSize:56,color:'#FFFFFF'}}>—</Text>
      <View style={{flexDirection:'row',gap:16}}>{[['러닝 시간','00:00:00'],['이동 거리','0.00 km']].map(([label,value])=><View key={label} style={{flex:1,borderRadius:16,padding:12,backgroundColor:'#FFFFFF1A',gap:4}}><Text style={{color:'#FFFFFF',textAlign:'center'}}>{label}</Text><Text weight="bold" style={{color:'#FFFFFF',fontSize:24,textAlign:'center'}}>{value}</Text></View>)}</View>
      <Text weight="bold" style={{color:'#FFFFFF',fontSize:24}}>남은 거리 {course?.snapshot.lengthKm.toFixed(2)??'—'} km</Text>
      <View style={{width:128,height:128,borderRadius:64,backgroundColor:'#026234',alignItems:'center',justifyContent:'center'}}><Image source={require('../../../assets/running/locate.svg')} tintColor="#FFFFFF" style={{width:80,height:80}} contentFit="contain"/></View>
      <Text weight="bold" style={{color:'#FFFFFF',fontSize:20,textAlign:'center'}}>시작 버튼을 누르면 안내를 시작해요.</Text>
    </ScrollView>}
    <View pointerEvents="box-none" style={{...(focus?{}:{flex:1}),paddingTop:focus?0:insets.top+12,paddingHorizontal:26}}>
      {!!error&&<Button compact variant="outline" label={error} onPress={()=>void locate()}/>}
    </View>
    {__DEV__ && <View style={{paddingHorizontal:26,paddingBottom:8}}><Button testID="run-simulation-open" compact variant="outline" label="러닝 시뮬레이션 · 30배속" disabled={busy||!course} onPress={()=>{router.setParams({courseId:undefined,...(restart?{restart:undefined}:{})});router.push({pathname:'/run-simulation',params:{courseId:id,...(restart?{restart:'1'}:{}),...(chosenMode.current?{mode:chosenMode.current}:{})}});}}/></View>}
    <View pointerEvents="box-none" style={{paddingBottom:insets.bottom}}><RunningControls busy={busy} paused preparation canStart={!!course} onSettings={()=>router.push('/run-settings')} onStartPause={()=>onStart({courseId:id,read:()=>({fix:latestFix.current,...(chosenMode.current?{mode:chosenMode.current}:{})})})} onFinish={finish}/></View>
    <ModeSwitch focus={focus} disabled={busy||!course} onChange={changeMode}/>
    <AppModal icon={<Image source={require('../../../assets/generation/run.svg')} tintColor="#FC5602" style={{width:34,height:34}}/>} visible={notice} title="원하는 곳에서 러닝을 시작해요." onClose={cancelPreparation} footer={<Button testID="run-preparation-confirm" compact variant="outline" label="확인" disabled={busy} style={{width:212,alignSelf:'center'}} onPress={()=>setNotice(false)}/>}><Text style={{textAlign:'center',fontSize:13,color:'#828387'}}>코스까지 자유롭게 이동하세요. 합류하면 자동으로 안내를 시작해요.</Text></AppModal>
  </View>;
}
