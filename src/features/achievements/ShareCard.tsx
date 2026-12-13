import { useEffect, useLayoutEffect, useRef, type Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { cardGradient, cardSize, type CardContent, type CardOptions } from '@/modules/achievements/card';
import { fonts } from '@/theme/tokens';
import { badgeImages } from './badge-images';
import { AchievementImage as Image } from './AchievementImage';

type Props = {
  content: CardContent; format: CardOptions['format']; canvasRef: Ref<View>;
  onReady(): void; onError(): void;
};
const baseRequired = ['layout', 'gradient', 'runner', 'brand'];

export function ShareCard({ content, format, canvasRef, onReady, onError }: Props) {
  const loaded = useRef(new Set<string>()), done = useRef(false);
  const callbacks = useRef({ onReady, onError });
  const required = [...baseRequired, ...(content.pathUri ? ['path'] : []), ...(content.badgeId && badgeImages[content.badgeId] ? ['badge'] : [])];
  useLayoutEffect(() => { callbacks.current = { onReady, onError }; }, [onReady, onError]);
  function fail() { if (!done.current) { done.current = true; callbacks.current.onError(); } }
  useEffect(() => { const timeout = setTimeout(fail, 15000); return () => clearTimeout(timeout); }, []);
  function ready(asset: string) {
    loaded.current.add(asset);
    if (!done.current && required.every(key => loaded.current.has(key))) { done.current = true; callbacks.current.onReady(); }
  }
  const portrait = format === 'story', scale = 360 / (portrait ? 234 : 316), px = (n:number) => n*scale;
  const logoWidth=px(portrait?59:76);
  const badge = content.badgeId ? badgeImages[content.badgeId] : undefined;
  return <View ref={canvasRef} testID="share-export-canvas" collapsable={false} onLayout={() => ready('layout')}
    style={{width:360,height:cardSize(format).height/3,borderRadius:px(14),overflow:'hidden',backgroundColor:'#FC3F80'}}>
    <Image source={{ uri: cardGradient(format) }} onDisplay={() => ready('gradient')} onError={fail} style={StyleSheet.absoluteFill}/>
    <View style={{position:'absolute',left:px(portrait?17:20),top:px(portrait?38:17),gap:px(3),width:px(portrait?200:276)}}>
      <View style={{minHeight:px(portrait?35:38),maxWidth:px(portrait?135:190),gap:px(3)}}>
        {content.nickname && <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={{fontFamily:fonts.noto.bold,color:'white',fontSize:px(portrait?14:16),lineHeight:px(portrait?18:20)}}>{content.nickname}님</Text>}
        {content.date && <Text allowFontScaling={false} style={{fontFamily:fonts.roboto.medium,color:'white',fontSize:px(portrait?11:12),lineHeight:px(portrait?14:15)}}>{content.date}</Text>}
      </View>
      <Text testID="share-course-title" allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={{fontFamily:fonts.noto.bold,color:'white',fontSize:px(portrait?19:22),lineHeight:px(portrait?24:27)}}>{content.title}</Text>
    </View>
    <View style={{position:'absolute',left:px(portrait?158:220),top:px(portrait?39:18),width:logoWidth,height:logoWidth*76/125,alignItems:'center'}}>
      <Image source={require('../../../assets/achievements/brand-runner.png')} onDisplay={() => ready('runner')} onError={fail} contentFit="cover" style={{width:logoWidth*88.61972045898438/125,height:logoWidth*44.30986022949219/125}}/>
      <Image source={require('../../../assets/achievements/brand-name.png')} onDisplay={() => ready('brand')} onError={fail} contentFit="fill" contentPosition="bottom" style={{width:logoWidth,height:logoWidth*31.690141677856445/125}}/>
    </View>
    {content.pathUri ? <Image testID="share-course-outline" source={{uri:content.pathUri}} onDisplay={()=>ready('path')} onError={fail} contentFit="contain"
      style={{position:'absolute',left:px(portrait?23:38),top:px(portrait?130:93),width:px(portrait?185:205.44),height:px(portrait?142.612:158.368)}}/>
      : <View style={{position:'absolute',top:px(portrait?170:150),width:360,alignItems:'center'}}><Text allowFontScaling={false} style={{fontFamily:fonts.noto.medium,color:'white'}}>경로 기록 없음</Text></View>}
    {badge && <View testID="share-earned-badge" style={{position:'absolute',left:px(portrait?163:244),top:px(portrait?270:202),width:px(portrait?48:49),height:px(portrait?48:49),borderRadius:px(25),overflow:'hidden'}}>
      <Image source={badge} onDisplay={()=>ready('badge')} onError={fail} contentFit="contain" style={{width:'100%',height:'100%'}}/>
    </View>}
    <View style={{position:'absolute',left:px(portrait?17:20),top:px(portrait?329:257),width:px(portrait?200:276),height:px(1),backgroundColor:'#FFFFFFBD'}}/>
    <View testID="share-three-metrics" style={{position:'absolute',left:px(portrait?17:20),right:px(portrait?17:20),top:px(portrait?340:267),flexDirection:'row',gap:px(portrait?5:9)}}>
      {([['거리',content.distance],['활동 시간',content.duration.replace(/^00:/,'')],['평균 페이스',content.pace]] as const).map(([label,value],i)=><View key={label} style={{flex:i===1?.85:1,flexDirection:'row',gap:px(portrait?5:9)}}>
        {i>0&&<View style={{width:px(1),height:px(portrait?29:31),backgroundColor:'#FFFFFFA1'}}/>}
        <View style={{flex:1,gap:px(2)}}><Text allowFontScaling={false} style={{fontFamily:fonts.noto.medium,color:'white',fontSize:px(portrait?10:11),lineHeight:px(portrait?13:14)}}>{label}</Text>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={{fontFamily:fonts.roboto.bold,color:'white',fontSize:px(portrait?15:19),lineHeight:px(portrait?19:24)}}>{value}</Text></View>
      </View>)}
    </View>
  </View>;
}
