import * as FileSystem from 'expo-file-system/legacy';
import { Directory } from 'expo-file-system';
import { createGpxSaver } from './gpx-save';
import { GPX_MIME_TYPE } from './gpx';
let sequence=0;
/** A folder cancellation never creates a course or consumes an allowance. */
export const saveCourseSnapshotGpx=createGpxSaver(async()=>{
  const access=await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if(!access.granted)return null;
  return {async write(fileName,xml){
    // Always create a new document; never overwrite an existing user's file.
    const unique=fileName.replace(/\.gpx$/,`-${Date.now()}-${++sequence}.gpx`);
    const file=new Directory(access.directoryUri).createFile(unique,GPX_MIME_TYPE);
    try {file.write(xml);}catch(error){try{file.delete();}catch{}throw error;}
  }};
});
