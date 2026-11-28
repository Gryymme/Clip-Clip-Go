// ImageBitmap copies already-decoded pixels, including cross-origin images.
// No fetch, URL ownership or readback is needed to draw the stable Queue image.
const images=new Map<string,ImageBitmap>(),latest=new Map<string,string>();let sequence=0;let retained=new Set<string>();
export function retainQueueBitmaps(keys:string[]){retained=new Set(keys);}
export function captureLoadedThumbnail(image:HTMLImageElement){
 const source=image.currentSrc||image.src;
 const width=image.naturalWidth||160,height=image.naturalHeight||120,scale=Math.min(160/width,120/height,1);
 void createImageBitmap(image,{resizeWidth:Math.max(1,Math.round(width*scale)),resizeHeight:Math.max(1,Math.round(height*scale))}).then(bitmap=>{if(images.size>=80){const old=[...images.keys()].find(k=>!retained.has(k));if(!old){bitmap.close();return;}images.get(old)!.close();images.delete(old);}const key='preview-'+(++sequence);images.set(key,bitmap);latest.set(source,key);while(latest.size>80)latest.delete(latest.keys().next().value!);}).catch(()=>{});
}
export function loadedThumbnail(url:string|null){return url?latest.get(url):undefined;}
export function queueBitmap(key:string){return images.get(key);}
