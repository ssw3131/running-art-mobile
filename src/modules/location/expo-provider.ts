import { locationInterruption } from '../location-consent/interruption';
import { recordDeviceLocationUse } from '../location-consent/runtime';
import { authentication } from '../auth/runtime';
import * as Location from 'expo-location';
import type { LocationProvider } from './locate';

export function locationProviderFor(scope:'current'|'running', accuracy?:Location.Accuracy):LocationProvider {
  return {
    getPermission: Location.getForegroundPermissionsAsync,
    requestPermission: Location.requestForegroundPermissionsAsync,
    servicesEnabled: Location.hasServicesEnabledAsync,
    watch: async (onPosition, onError) => {
      if(locationInterruption.blocked(scope))throw Error('Location consent unavailable');
      const owner=authentication.getSnapshot().account?.id??'';
      let cancelled=false, received=false;
      let subscription:{remove():void}|undefined;
      const close=()=>{if(cancelled)return;cancelled=true;subscription?.remove();remove();};
      const fail=()=>{if(!cancelled){close();onError();}};
      const remove=locationInterruption.subscribe(changed=>{if(changed===scope)fail();});
      const allowed=()=>!cancelled&&!locationInterruption.blocked(scope)&&(authentication.getSnapshot().account?.id??'')===owner;
      let evidence:Promise<void>|undefined;
      try {
        subscription=await Location.watchPositionAsync(
          { accuracy:accuracy??Location.Accuracy.High, distanceInterval: 0, timeInterval: 1000, mayShowUserSettingsDialog: false },
          ({ coords, timestamp }) => {
            if(!allowed())return;
            if(!Number.isFinite(coords.latitude)||Math.abs(coords.latitude)>90||
               !Number.isFinite(coords.longitude)||Math.abs(coords.longitude)>180||
               !Number.isFinite(timestamp)||Date.now()-timestamp>30000)return;
            const position={latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy,timestamp};
            if(received){onPosition(position);return;}
            evidence??=recordDeviceLocationUse(owner,scope==='current'?'lookup':'preparation',Date.now());
            void evidence.then(()=>{if(allowed()){received=true;onPosition(position);}}).catch(fail);
          },
          fail,
        );
        if(cancelled)subscription.remove();
        return {remove:close};
      }catch(error){close();throw error;}
    },
  };
}
export const expoLocationProvider=locationProviderFor('current');
