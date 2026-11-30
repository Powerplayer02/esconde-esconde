import { io as client } from 'socket.io-client';
import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { createGameServer } from '../server/index.js';
import { C2S, S2C } from '../shared/protocol.js';
const args=Object.fromEntries(process.argv.slice(2).map(a=>a.replace(/^--/,'').split('=')));
const roomCount=Math.min(50,Math.max(1,Number(args.rooms||10))),seconds=Math.max(5,Number(args.seconds||30)),people=5;
const app=await createGameServer({disableIpLimits:true,limits:{maxRooms:50,countdownMs:30}}),address=await app.listen(0,'127.0.0.1'),url=`http://127.0.0.1:${address.port}`;
const sockets=[],sessions=[],pings=[];let received=0,errors=0;
const rpc=(s,event,payload={})=>new Promise((resolve,reject)=>s.timeout(5000).emit(event,payload,(error,res)=>error||!res?.ok?reject(error||new Error(res?.code)):resolve(res)));
const once=(s,event)=>new Promise(resolve=>s.once(event,resolve));
try{
  for(let r=0;r<roomCount;r++){
    let code,host;const waiting=[];
    for(let p=0;p<people;p++){
      const socket=client(url,{auth:{version:1},transports:['websocket'],forceNew:true,reconnection:false,autoConnect:false});sockets.push(socket);
      const connected=once(socket,'connect');socket.connect();await connected;
      socket.on(S2C.SNAPSHOT,()=>received++);socket.on(S2C.ERROR,()=>errors++);
      const joined=await rpc(socket,p===0?C2S.CREATE:C2S.JOIN,p===0?{name:`Pessoa ${r}-${p}`}:{code,name:`Pessoa ${r}-${p}`});
      if(p===0){code=joined.room.id;host=socket;}else await rpc(socket,C2S.READY,{ready:true});
      waiting.push(once(socket,S2C.START));sessions.push({socket,seq:0,step:0,index:sessions.length});
    }
    await rpc(host,C2S.START);await Promise.all(waiting);
  }
  console.log(`${roomCount} salas × ${people} pessoas conectadas. Medindo ${seconds}s.`);
  const initialMemory=process.memoryUsage().heapUsed,cpuBefore=process.cpuUsage(),began=performance.now();
  const inputTimer=setInterval(()=>{
    for(const session of sessions){const x=Math.cos(session.step*.025+session.index),y=Math.sin(session.step*.025+session.index);session.step++;session.socket.emit(C2S.INPUT,{frames:Array.from({length:3},()=>({seq:++session.seq,command:{x,y,sprint:session.step%160<60}}))});}
  },50);
  const pingTimer=setInterval(()=>{for(const session of sessions.filter((_,i)=>i%5===0)){const before=performance.now();rpc(session.socket,C2S.PING).then(()=>pings.push(performance.now()-before)).catch(()=>errors++);}},1000);
  await new Promise(resolve=>setTimeout(resolve,seconds*1000));clearInterval(inputTimer);clearInterval(pingTimer);
  const elapsed=(performance.now()-began)/1000,cpu=process.cpuUsage(cpuBefore),sorted=pings.sort((a,b)=>a-b),ticks=[...app.metrics.tickDurations].sort((a,b)=>a-b);
  const result={rooms:roomCount,players:sockets.length,seconds:Number(elapsed.toFixed(1)),snapshotsReceived:received,pingP95Ms:Number((sorted[Math.floor(sorted.length*.95)]||0).toFixed(2)),serverTickP95Ms:Number((ticks[Math.floor(ticks.length*.95)]||0).toFixed(2)),combinedProcessCpuPercentOneCore:Number(((cpu.user+cpu.system)/1e6/elapsed*100).toFixed(1)),heapGrowthMiB:Number(((process.memoryUsage().heapUsed-initialMemory)/1024/1024).toFixed(1)),rejectedInputs:app.metrics.rejectedInputs,droppedTicks:app.metrics.droppedTicks,errors};
  for(const session of sessions)await rpc(session.socket,C2S.LEAVE).catch(()=>{});
  result.roomsAfterLeaving=app.manager.rooms.size;await writeFile(new URL('../loadtest-results.json',import.meta.url),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}finally{for(const socket of sockets)socket.disconnect();await app.close();}
