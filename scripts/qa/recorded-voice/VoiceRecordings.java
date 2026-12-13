package com.runningart.voiceqa;

import android.app.Instrumentation;
import android.os.Bundle;
import java.lang.reflect.Method;
import java.util.Map;

/** Disposable same-signature test: plays bundled clips, never reads/writes account or run data. */
public class VoiceRecordings extends Instrumentation {
  @Override public void onCreate(Bundle args) { super.onCreate(args); start(); }
  @Override public void onStart() {
    Object voice = null; Method shutdown = null;
    Bundle result = new Bundle();
    try {
      Class<?> type = getTargetContext().getClassLoader().loadClass("expo.modules.guidance.GuidanceFeedback");
      voice = type.getConstructor(android.content.Context.class).newInstance(getTargetContext());
      Method feedback = type.getMethod("feedback",String.class,String.class,boolean.class);
      Method selectVoice=type.getMethod("selectVoice",String.class);
      Method status = type.getMethod("status"), silence = type.getMethod("silence"), finishVoice = type.getMethod("finish");
      shutdown = type.getMethod("shutdown");
      String[] texts = {"잠시 후 좌회전하세요.","잠시 후 우회전하세요.","잠시 후 뒤로 돌아가세요.","다음 안내까지 직진하세요.","200미터 직진하세요.","200미터 더 직진하세요.","코스를 벗어났어요. 화면에서 돌아가는 경로를 확인해 주세요.","코스로 돌아왔어요. 남은 코스를 이어가세요.","코스를 완주했어요. 축하합니다!"};
      if(!"female".equals(((Map<?,?>)status.invoke(voice)).get("voiceGender")))throw new AssertionError("default is not female");
      int expected=0;
      for(String gender:new String[]{"female","male"}) {
      selectVoice.invoke(voice,gender);
      for (int i=0;i<texts.length;i++) {
        expected++;
        feedback.invoke(voice,gender+"-clip-"+i,texts[i],false);
        if(i==8)finishVoice.invoke(voice); // Screen transition must retain completion tail.
        long deadline=android.os.SystemClock.elapsedRealtime()+8000;
        while(count(status,voice,"spoken")<expected && android.os.SystemClock.elapsedRealtime()<deadline)Thread.sleep(40);
        Map<?,?> state=(Map<?,?>)status.invoke(voice);
        if(!gender.equals(state.get("voiceGender")) || !"".equals(state.get("voiceError")) || count(status,voice,"spoken")!=expected)throw new AssertionError("clip failed "+i+" "+state);
      }
      }
      feedback.invoke(voice,"interrupt",texts[6],false);Thread.sleep(350);selectVoice.invoke(voice,"female");Thread.sleep(5100);
      if(count(status,voice,"spoken")!=18)throw new AssertionError("silenced clip completed");
      if(count(status,voice,"utterances")!=19)throw new AssertionError("interruption never started");
      feedback.invoke(voice,"same-profile",texts[0],false);Thread.sleep(350);selectVoice.invoke(voice,"female");Thread.sleep(3000);
      if(count(status,voice,"spoken")!=19)throw new AssertionError("same profile interrupted speech");
      result.putString("recordings","18 completed; female default; profile switch interrupts; same profile retained; arrival tail preserved; no data access");
      finish(-1,result);
    } catch(Throwable error) { result.putString("error",error.toString());finish(0,result); }
    finally { if(voice!=null && shutdown!=null)try { shutdown.invoke(voice); }catch(Exception ignored){} }
  }
  private static int count(Method status,Object voice,String key)throws Exception{return ((Number)((Map<?,?>)status.invoke(voice)).get(key)).intValue();}
}
