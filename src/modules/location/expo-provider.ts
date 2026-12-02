import { locationInterruption } from '../location-consent/interruption';
import * as Location from 'expo-location';

import type { LocationProvider } from './locate';

export function locationProviderFor(scope:'current'|'running'):LocationProvider { return {
  getPermission: Location.getForegroundPermissionsAsync,
  requestPermission: Location.requestForegroundPermissionsAsync,
  servicesEnabled: Location.hasServicesEnabledAsync,
  watch: async (onPosition, onError) => {
    if(locationInterruption.blocked(scope))throw Error('Location consent unavailable');
    let cancelled=false;let subscription:{remove():void}|undefined;
    const remove=locationInterruption.subscribe(changed=>{if(changed===scope){cancelled=true;subscription?.remove();onError();}});
    try {subscription=await Location.watchPositionAsync(
    {
      accuracy: Location.Accuracy.High,
      distanceInterval: 0,
      timeInterval: 1000,
      // Use the available device providers; do not trigger Google accuracy opt-in dialogs.
      mayShowUserSettingsDialog: false,
    },
    ({ coords, timestamp }) => {if(!cancelled)onPosition({
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy: coords.accuracy,
      timestamp,
    });},
    onError,
  );if(cancelled)subscription.remove();return {remove(){remove();subscription?.remove();}};
    }catch(error){remove();throw error;}
  },
};}
export const expoLocationProvider=locationProviderFor('current');
