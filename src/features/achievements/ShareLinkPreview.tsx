import { Pressable, View } from 'react-native';
import { AppText } from '@/components/ui';
import { AchievementImage as Image } from './AchievementImage';
import { useThemeColors } from '@/theme/ThemeProvider';
export type LinkPreviewImage = { mapUri?: string; pathUri?: string | null };
export function LinkPreview({content,onOpen,disabled}:{content:LinkPreviewImage;onOpen():void;disabled:boolean}){
 const c=useThemeColors();
 return <View testID="share-link-preview" style={{padding:24,paddingTop:16,borderRadius:16,backgroundColor:c.navigation,gap:18}}><View style={{borderRadius:14,borderWidth:1,borderColor:c.divider,backgroundColor:c.surface,padding:14,gap:8}}><View style={{flexDirection:'row',alignItems:'center'}}><View style={{flex:1}}><AppText weight="bold" style={{fontSize:16}}>달린 길 — RunPen</AppText><AppText style={{fontSize:12,color:c.subtle}}>달리기로 그린 길</AppText></View><Pressable testID="share-webpage" accessibilityRole="button" accessibilityLabel="공유 웹페이지 열기" disabled={disabled} onPress={onOpen} style={{padding:8,borderRadius:8,backgroundColor:c.navigation,opacity:disabled?.45:1}}><AppText style={{fontSize:9,color:c.muted}}>웹페이지</AppText></Pressable></View>{content.mapUri||content.pathUri?<Image source={{uri:content.mapUri??content.pathUri!}} style={{width:'100%',height:110,borderRadius:8,backgroundColor:'#EFF4F3'}} contentFit={content.mapUri?'cover':'contain'}/>:null}<AppText weight="bold" style={{fontSize:11}}>계획한 모양 위에, 직접 달린 발자취.</AppText><View style={{flexDirection:'row',gap:6,alignItems:'center'}}><Image source={require('../../../assets/achievements/sharing-20261109/map.svg')} style={{width:20,height:20}}/><AppText style={{fontSize:10,color:c.subtle}}>전체 경로 보기</AppText></View></View></View>;
}
