// Titles are user-facing metadata, not engine logs. Redact values, not ordinary words.
const headers=['authorization:','proxy-authorization:','cookie:','set-cookie:','referer:'];
const keys=['access_token','refresh_token','access-token','refresh-token','api_key','api-key','apikey','x-api-key','client_secret','x-amz-signature','x-goog-signature','token','signature','password','secret','credential'];
export function safeTitle(value:string){
 const result=value.split(/\r?\n/).map(line=>{
  let out='',i=0;const lower=line.replace(/[A-Z]/g,char=>char.toLowerCase());
  while(i<line.length){
   const boundary=i===0||!/[a-z0-9_-]/i.test(line[i-1]);
   if(boundary){
    const rest=lower.slice(i);
    if(headers.some(key=>rest.startsWith(key))){out+='[redacted]';break;}
    if(/^(?:[a-z][a-z0-9+.-]{0,30}:\/\/|data:\S)/.test(rest)){while(i<line.length&&!/[\s<>"']/.test(line[i]))i++;out+='[redacted URL]';continue;}
    const key=keys.find(key=>rest.startsWith(key)&&/^[\s]*[:=]/.test(rest.slice(key.length)));
    if(key||rest.startsWith('bearer ')){
     i+=key?key.length:7;while(/\s/.test(line[i]??'')&&i<line.length)i++;
     if(key){i++;while(/\s/.test(line[i]??'')&&i<line.length)i++;}
     const quote=line[i]==='"'||line[i]==="'"?line[i++]:null;
     while(i<line.length&&(quote?line[i]!==quote:!/[\s,;]/.test(line[i])))i++;
     if(quote&&line[i]===quote)i++;
     out+='[redacted]';continue;
    }
    const word=line.slice(i).match(/^[^\s<>"']+/)?.[0]??'';
    if(/^(?:gh[pousr]_|github_pat_|sk-[A-Za-z0-9]{20}|eyJ[\w-]+\.[\w-]+\.[\w-]+)/.test(word)){
     i+=word.length;out+='[redacted]';continue;
    }
   }
   const char=line[i++];if(!/[\u0000-\u001f\u007f]/.test(char))out+=char;
  }
  return out;
 }).join(' ').trim();
 return Array.from(result).slice(0,300).join('');
}
export function savedTitle(record:{title:string;output:string|null;publishedFiles?:{path:string}[]}){
 const title=safeTitle(record.title??'');
 if(title!=='[redacted]'&&title)return title;
 const filename=(record.publishedFiles?.[0]?.path??record.output??'').split(/[\\/]/).pop();
 return filename?safeTitle(filename)||title:title;
}
