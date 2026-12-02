export interface LocationErasureBackend {
 owner(token:string):Promise<string>;
 status(token:string):Promise<{owner:string;scopes:{scope:string;erasing:boolean}[]}>;
 files(token:string):Promise<string[]>;
 remove(paths:string[]):Promise<void>;
 finish(token:string):Promise<unknown>;
}
export function createLocationErasureHandler(backend:LocationErasureBackend){return async(request:Request)=>{
 const headers={'Cache-Control':'no-store','Content-Type':'application/json'};
 if(request.method!=='POST')return new Response('{}',{status:405,headers});
 const token=request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];if(!token)return new Response('{}',{status:401,headers});
 try{
  const owner=await backend.owner(token),status=await backend.status(token);
  if(!owner||status.owner!==owner)return new Response('{}',{status:403,headers});
  if(!status.scopes.some(s=>s.scope==='running'&&s.erasing))return new Response('{}',{status:409,headers});
  for(let i=0;i<20;i++){
   const paths=await backend.files(token);
   if(!Array.isArray(paths)||paths.length>100||paths.some(p=>typeof p!=='string'||!new RegExp('^'+owner+'/run/[a-f0-9]{32}/[a-f0-9]{64}\\.json$').test(p)))throw Error('Invalid erasure prefix');
   if(!paths.length)return Response.json(await backend.finish(token),{headers});
   await backend.remove(paths);
  }
  return Response.json({state:'deleting'},{status:202,headers});
 }catch{return Response.json({state:'deleting'},{status:503,headers});}
};}
