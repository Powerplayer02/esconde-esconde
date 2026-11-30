// Janelas limitadas e descartáveis: não acumulam IDs de sockets desconectados.
export class RateLimiter {
  constructor(now=Date.now){this.now=now;this.buckets=new Map();}
  allow(key,max,windowMs){const now=this.now(),bucket=this.buckets.get(key),times=(bucket?.times||[]).filter(t=>now-t<windowMs);if(times.length>=max)return false;times.push(now);this.buckets.set(key,{times,expires:now+windowMs});return true;}
  deletePrefix(prefix){for(const key of this.buckets.keys())if(key.startsWith(prefix))this.buckets.delete(key);}
  sweep(){for(const [key,b]of this.buckets)if(this.now()>b.expires)this.buckets.delete(key);}
}
