let database;
function openHistory(){
 if(!database)database=new Promise((resolve,reject)=>{
  const request=indexedDB.open('qihao-visual-history',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('records',{keyPath:'id'});
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
 return database;
}
async function transaction(mode,operation){
 const db=await openHistory();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('records',mode),request=operation(tx.objectStore('records'));
  tx.oncomplete=()=>resolve(request.result);
  tx.onerror=tx.onabort=()=>reject(tx.error);
 });
}
export async function listVisualHistory(){
 const items=await transaction('readonly',store=>store.getAll());
 return items.sort((a,b)=>b.time-a.time);
}
export async function saveVisualHistory(record){
 await transaction('readwrite',store=>store.put(record));
 const sources=[...(record.images||[]),record.reference||''].filter(Boolean);
 if(!sources.length)return;
 const copies=await Promise.all(sources.map(async url=>{
  try{
   const response=await fetch(url,{referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});
   if(!response.ok)return null;
   const blob=await response.blob();
   return blob.type.startsWith('image/')?blob:null;
  }catch{return null;}
 }));
 if(copies.some(Boolean))await transaction('readwrite',store=>{
  const request=store.get(record.id);
  request.onsuccess=()=>{if(request.result)store.put({...request.result,copies});};
  return request;
 });
}

export function saveVisualTask(task){
 return transaction('readwrite',store=>store.put(task));
}
export function removeVisualTask(id){
 return transaction('readwrite',store=>{
  const request=store.openCursor();
  request.onsuccess=()=>{
   const cursor=request.result;
   if(!cursor)return;
   if(cursor.key===id||cursor.value.taskId===id)cursor.delete();
   cursor.continue();
  };
  return request;
 });
}
