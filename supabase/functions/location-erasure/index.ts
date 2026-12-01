import {createClient} from '@supabase/supabase-js';
import {createLocationErasureHandler} from './handler.ts';
declare const Deno:{env:{get(name:string):string|undefined};serve(handler:(r:Request)=>Promise<Response>):void};
Deno.serve(async request=>{
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),anon=Deno.env.get('SUPABASE_ANON_KEY');
 if(!url||!key||!anon)return Response.json({state:'unavailable'},{status:503});
 const deadline=AbortSignal.timeout(45000);
 const options={auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input:RequestInfo|URL,init?:RequestInit)=>fetch(input,{...init,signal:deadline})}};
 const admin=createClient(url,key,options);
 const user=(token:string)=>createClient(url,anon,{...options,global:{...options.global,headers:{Authorization:`Bearer ${token}`}}});
 return createLocationErasureHandler({
  async owner(token){const {data,error}=await admin.auth.getUser(token);if(error||!data.user)throw Error('Unauthorized');return data.user.id;},
  async status(token){const {data,error}=await user(token).rpc('get_location_consent');if(error)throw error;return data;},
  async files(token){const {data,error}=await user(token).rpc('location_erasure_files');if(error)throw error;return data;},
  async remove(paths){const {error}=await admin.storage.from('personal-records').remove(paths);if(error)throw error;},
  async finish(token){const {data,error}=await user(token).rpc('finish_location_erasure');if(error)throw error;return data;},
 })(request);
});
