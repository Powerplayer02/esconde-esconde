import { PROTOCOL_VERSION } from '../../shared/protocol.js';
const SESSION_KEY='esconde-esconde-online-v1';
export function saveSession(session){try{sessionStorage.setItem(SESSION_KEY,JSON.stringify(session));}catch{/* A sessão atual funciona mesmo sem armazenamento. */}}
export function loadSession(){try{return JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null');}catch{return null;}}
export function clearSession(){try{sessionStorage.removeItem(SESSION_KEY);}catch{}}
export function validateServerUrl(raw){
  const url=new URL(raw,location.href);
  const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if(url.username||url.password||url.search||url.hash||!['https:','http:'].includes(url.protocol)||url.protocol==='http:'&&location.protocol==='https:'&&!local)throw new Error('Use um endereço HTTPS válido para o servidor.');
  if(location.protocol==='https:'&&url.protocol!=='https:')throw new Error('O jogo online precisa de um servidor HTTPS.');
  return url.origin;
}
export async function createSocket(url){
  const {io}=await import('../../assets/vendor/socket.io.esm.min.js');
  return io(url,{auth:{version:PROTOCOL_VERSION},autoConnect:false,transports:['websocket'],timeout:20_000,reconnection:true,reconnectionAttempts:15,reconnectionDelay:1_000,reconnectionDelayMax:2_000,randomizationFactor:.2});
}
export function request(socket,event,payload={}){
  return new Promise((resolve,reject)=>socket.timeout(7_000).emit(event,payload,(error,result)=>{
    if(error){reject(new Error('O servidor demorou para responder. Tente novamente.'));return;}
    if(!result?.ok){const failure=new Error(result?.message||'Não foi possível concluir a ação.');failure.code=result?.code;reject(failure);return;}
    resolve(result);
  }));
}
