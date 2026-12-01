import { useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { alertStore } from './app-alert';
import { AppModal } from './AppModal';
import { AppText } from './AppText';
import { Button } from './Button';
import { useThemeColors } from '@/theme/ThemeProvider';

export function AlertHost() {
  const notice = useSyncExternalStore(alertStore.subscribe, alertStore.snapshot, alertStore.snapshot);
  const c = useThemeColors();
  if (!notice) return null;
  const close = () => {
    const cancel = notice.buttons.find(button => button.style === 'cancel');
    alertStore.dismiss(notice.id); cancel?.onPress?.(); notice.options?.onDismiss?.();
  };
  return <AppModal visible title={notice.title} onClose={close} icon={notice.options?.icon} notice footer={
    <View style={{flexDirection:'row',gap:15,width:268,maxWidth:'100%',alignSelf:'center'}}>
      {notice.buttons.map((button,index)=><Button key={index} testID={`app-alert-action-${index}`} compact
        variant={notice.buttons.length===1||button.style==='cancel'?'outline':'primary'} label={button.text??'확인'}
        style={notice.buttons.length===1?{width:212,alignSelf:'center',marginHorizontal:'auto'}:button.style==='cancel'?{width:90}:{flex:1}}
        onPress={()=>{alertStore.dismiss(notice.id);button.onPress?.();}}/>)}
    </View>}>
    {!!notice.message&&<AppText weight="bold" style={{fontSize:13,lineHeight:19,color:c.subtle,textAlign:'center'}}>{notice.message}</AppText>}
  </AppModal>;
}
