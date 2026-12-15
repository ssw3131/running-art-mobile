import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { AppText } from '@/components/ui';

export function ModeSwitch({ focus, onChange, disabled=false }: { focus: boolean; disabled?:boolean; onChange(): void }) {
  return <Pressable testID="run-guidance-mode" accessibilityRole="button" accessibilityLabel={focus?'지도 모드로 전환':'심플 모드로 전환'} accessibilityState={{disabled}} disabled={disabled} onPress={onChange} hitSlop={focus?{right:12}:{left:12}}
    style={{position:'absolute',zIndex:20,top:'50%',transform:[{translateY:-56}],...(focus?{left:0}:{right:0}),width:32,height:112,borderTopLeftRadius:focus?0:20,borderBottomLeftRadius:focus?0:20,borderTopRightRadius:focus?20:0,borderBottomRightRadius:focus?20:0,backgroundColor:focus?'#0000004D':'#00000080',justifyContent:'center',alignItems:'center'}}>
    <Image source={focus?require('../../../assets/running/mode-20261213/focus-chevron.svg'):require('../../../assets/running/mode-20261213/map-chevron.svg')} style={{width:30,height:48,transform:focus?[{scaleX:-1}]:[]}} accessible={false}/>
  </Pressable>;
}
export function RunningControls({ busy, paused, preparation=false, canStart=true, onSettings, onStartPause, onFinish }: {
  busy:boolean; paused:boolean; preparation?:boolean; canStart?:boolean; onSettings():void; onStartPause():void; onFinish():void;
}) {
  return <View pointerEvents="box-none" style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:16,paddingHorizontal:26,paddingTop:12,paddingBottom:29}}>
    <Pressable testID="run-guidance-settings" accessibilityRole="button" accessibilityLabel="러닝 설정" disabled={busy} onPress={onSettings} style={{width:50,height:50,borderRadius:25,backgroundColor:'#FFFFFF',justifyContent:'center',alignItems:'center',boxShadow:'0px 0px 10px rgba(0,0,0,0.15)'}}><Image testID="run-settings-icon" tintColor={busy?'#757575':'#0D213C'} source={require('../../../assets/running/settings.svg')} style={{width:18,height:18}} accessible={false}/></Pressable>
    <Pressable testID={preparation?'run-course-start':paused?'run-start':'run-pause'} accessibilityRole="button" accessibilityLabel={preparation?'러닝 시작':paused?'러닝 재개':'일시정지'} disabled={busy||!canStart} onPress={onStartPause} style={{flex:1,minHeight:70,borderRadius:35,backgroundColor:'#FC5602',flexDirection:'row',gap:12,alignItems:'center',justifyContent:'center',opacity:busy||!canStart?.45:1,boxShadow:'0px 0px 20px rgba(0,0,0,0.2)'}}>
      {!paused&&!preparation&&<View accessible={false} style={{flexDirection:'row',gap:5}}><View style={{width:7,height:24,backgroundColor:'#FFFFFF'}}/><View style={{width:7,height:24,backgroundColor:'#FFFFFF'}}/></View>}
      {(preparation||paused)&&<Image source={require('../../../assets/running/play.svg')} style={{width:22.6985,height:26}} accessible={false}/>}
      <AppText weight="bold" style={{color:'#FFFFFF',fontSize:20}}>{preparation?(busy?'준비 중':'시작'):paused?'재개':'일시정지'}</AppText>
    </Pressable>
    <Pressable testID="run-finish" accessibilityRole="button" accessibilityLabel="러닝 종료" disabled={busy} onPress={onFinish} style={{width:70,minHeight:70,borderRadius:35,backgroundColor:'#FFFFFF',alignItems:'center',justifyContent:'center',gap:5}}><View accessible={false} style={{width:20,height:20,backgroundColor:'#0D213C'}}/><AppText weight="bold" style={{color:'#0D213C',fontSize:14,lineHeight:18}}>종료</AppText></Pressable>
  </View>;
}
