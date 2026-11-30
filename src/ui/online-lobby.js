import { C2S, S2C, ERR } from '../../shared/protocol.js';
import { createSocket, request, loadSession, saveSession, clearSession, validateServerUrl } from '../network/socket-client.js';

export class OnlineLobby {
  constructor(dialog,defaultUrl,callbacks){
    this.dialog=dialog;this.callbacks=callbacks;this.room=null;this.you=null;this.socket=null;this.inRound=false;this.busy=false;this.defaultUrl=defaultUrl;this.endpoint='';this.generation=0;
    const invite=new URLSearchParams(location.search),saved=loadSession();
    dialog.innerHTML=`<div class="modal-inner online-inner"><div class="dialog-heading"><div><p class="eyebrow">JUNTOS NO MESMO ESCONDERIJO</p><h2>Jogar com amigos</h2></div><button class="icon-button" data-online="close" aria-label="Fechar sala">×</button></div><p class="online-intro">Clássico para 2 a 5 pessoas. Um procura. O resto tenta escapar.</p><div data-ref="form" class="online-form"><label>Seu nome<input data-ref="name" minlength="3" maxlength="16" autocomplete="nickname" placeholder="Como podemos chamar você?"></label><label>Servidor<input data-ref="server" type="url" placeholder="https://seu-servidor.onrender.com" spellcheck="false" autocomplete="off"></label><div class="online-create"><button class="primary-button" data-online="create">Criar sala</button><span>ou entre com um código</span></div><div class="online-join"><label>Código da sala<input data-ref="codeInput" maxlength="4" placeholder="AB3K" autocomplete="off" spellcheck="false"></label><button class="secondary-button" data-online="join">Entrar</button></div><label class="online-spectate"><input data-ref="spectate" type="checkbox">Entrar para assistir</label></div><section data-ref="room" hidden><div class="online-code"><div><span>CÓDIGO DA SALA</span><strong data-ref="code">----</strong></div><button data-online="copy-code" class="secondary-button">Copiar código</button></div><label class="online-link-label">Convide seus amigos<input data-ref="link" readonly aria-label="Link de convite"><button data-online="copy-link" class="text-button">Copiar link de convite</button></label><div class="online-settings"><label>Mapa<select data-ref="map"><option value="house">Casa</option><option value="school">Escola</option><option value="warehouse">Armazém</option></select></label><label>Vagas<select data-ref="max"><option>2</option><option>3</option><option>4</option><option selected>5</option></select></label><span>Modo<strong>Clássico</strong></span></div><div class="online-roster-heading"><h3>Quem está na sala</h3><span data-ref="count"></span></div><ul data-ref="players" class="online-players"></ul><p data-ref="blocker" class="online-blocker"></p><div class="online-actions"><button data-online="ready" class="primary-button">Estou pronto</button><button data-online="start" class="primary-button">Começar partida</button><button data-online="cancel" class="secondary-button" hidden>Cancelar contagem</button></div><button data-online="leave" class="text-button online-leave">Sair da sala</button></section><p data-ref="status" class="online-status" role="status" aria-live="polite"></p><div data-ref="connection" class="online-connection" hidden><strong>Reconectando…</strong><p>Seu lugar fica reservado por até 30 segundos.</p><button data-online="leave" class="secondary-button">Voltar ao início</button></div></div>`;
    this.refs=Object.fromEntries([...dialog.querySelectorAll('[data-ref]')].map(el=>[el.dataset.ref,el]));
    this.refs.server.value=saved?.serverUrl||invite.get('server')||defaultUrl;this.refs.codeInput.value=(invite.get('join')||'').toUpperCase().slice(0,4);this.refs.name.value=saved?.name||'';
    dialog.addEventListener('click',e=>{const button=e.target.closest('[data-online]');if(button)this.action(button.dataset.online);const kick=e.target.closest('[data-kick]');if(kick)this.run(()=>this.rpc(C2S.KICK,{playerId:kick.dataset.kick}));});
    dialog.addEventListener('change',e=>{
      if(e.target===this.refs.map)this.run(()=>this.rpc(C2S.SETTINGS,{patch:{mapId:e.target.value}}));
      if(e.target===this.refs.max)this.run(()=>this.rpc(C2S.SETTINGS,{patch:{maxPlayers:Number(e.target.value)}}));
      if(e.target.dataset.rolePlayer)this.run(()=>this.rpc(C2S.ROLE,{playerId:e.target.dataset.rolePlayer,role:e.target.value}));
    });
    dialog.addEventListener('cancel',e=>{if(this.room){e.preventDefault();this.status('Use “Sair da sala” para encerrar sua participação.');}else this.callbacks.resume?.();});
    dialog.addEventListener('close',()=>{if(!this.inRound)this.callbacks.resume?.();});
    this.timer=setInterval(()=>this.updateTime(),250);
    if(invite.get('join')||saved)queueMicrotask(()=>{this.open();if(saved)this.run(()=>this.ensureConnected());});
  }
  status(message){this.refs.status.textContent=message;}
  open(){this.callbacks.suspend?.();if(!this.dialog.open)this.dialog.showModal();this.render();this.refs.name.focus();}
  async run(action){if(this.busy)return;this.busy=true;this.render();try{await action();}catch(error){this.status(error.message);}finally{this.busy=false;this.render();}}
  async rpc(event,payload={}){return request(this.socket,event,payload);}
  async ensureConnected(){
    const url=validateServerUrl(this.refs.server.value.trim());
    if(this.socket?.connected&&this.endpoint===url)return;
    this.socket?.disconnect();this.endpoint=url;const generation=++this.generation;this.status('Conectando ao servidor…');
    const socket=await createSocket(url);if(generation!==this.generation){socket.disconnect();return;}
    this.socket=socket;this.installListeners(socket);
    await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{cleanup();socket.disconnect();reject(new Error('O servidor ainda não respondeu. Se ele estava inativo, aguarde alguns instantes e tente outra vez.'));},25_000);const cleanup=()=>{clearTimeout(timeout);socket.off('connect',onConnect);socket.off('connect_error',onError);};const onConnect=()=>{cleanup();resolve();};const onError=error=>{cleanup();socket.disconnect();reject(new Error(error.message==='PROTOCOL_MISMATCH'?ERR.PROTOCOL_MISMATCH:'Não foi possível conectar. Confira o endereço do servidor.'));};socket.once('connect',onConnect);socket.once('connect_error',onError);socket.connect();});
    if(this.resumePromise)await this.resumePromise;
    if(!this.room)this.status('Conectado. Crie uma sala ou entre com um código.');
  }
  installListeners(socket){
    socket.on(S2C.JOINED,payload=>{
      this.room=payload.room;this.you=payload.you;this.serverDelta=payload.room.serverTime-Date.now();this.refs.connection.hidden=true;this.disconnectAt=null;
      const me=this.room.players.find(p=>p.id===this.you.playerId);saveSession({serverUrl:this.endpoint,roomCode:this.room.id,playerId:this.you.playerId,sessionToken:this.you.sessionToken,name:me?.name||this.refs.name.value});
      this.status(payload.resumed?'Você voltou ao mesmo lugar.':'Sala pronta. Compartilhe o código com seus amigos.');this.render();
    });
    socket.on(S2C.STATE,({room})=>{this.room=room;this.serverDelta=room.serverTime-Date.now();if(room.state==='LOBBY'&&this.inRound){this.inRound=false;this.callbacks.waiting();this.open();}this.render();});
    socket.on(S2C.ERROR,error=>this.status(error.message||ERR[error.code]||'Não foi possível concluir a ação.'));
    socket.on(S2C.KICKED,()=>this.finish('Sua participação na sala foi encerrada.'));
    socket.on(S2C.CLOSED,()=>this.finish('A sala foi encerrada.'));
    socket.on(S2C.START,payload=>{this.inRound=true;this.dialog.close();this.callbacks.start(socket,payload);});
    socket.on(S2C.END,payload=>this.callbacks.end(payload));
    socket.on('disconnect',()=>{this.callbacks.connection(false);if(this.room){this.disconnectAt=Date.now();this.refs.connection.hidden=false;if(!this.dialog.open)this.dialog.showModal();this.render();}});
    socket.on('connect',()=>{
      this.callbacks.connection(true);const saved=loadSession();
      if(saved&&saved.serverUrl===this.endpoint){this.status('Recuperando sua sessão…');this.resumePromise=this.rpc(C2S.RESUME,{roomCode:saved.roomCode,playerId:saved.playerId,sessionToken:saved.sessionToken}).catch(()=>{clearSession();this.room=null;this.you=null;this.refs.connection.hidden=true;this.callbacks.waiting();this.inRound=false;this.open();this.status('Sua sessão expirou. Você pode criar outra sala ou entrar novamente.');this.render();}).finally(()=>{this.resumePromise=null;});}
    });
    socket.io.on('reconnect_failed',()=>this.finish('Não foi possível reconectar. Entre novamente para continuar.'));
    socket.on('connect_error',error=>{if(this.room&&error.message==='PROTOCOL_MISMATCH')this.finish(ERR.PROTOCOL_MISMATCH);});
  }
  async action(action){
    if(action==='close'){if(this.room){this.status('Para sair, use o botão “Sair da sala”.');return;}this.dialog.close();this.callbacks.resume?.();return;}
    if(action==='copy-code'||action==='copy-link'){
      const value=action==='copy-code'?this.room?.id:this.refs.link.value;
      try{await navigator.clipboard.writeText(value);this.status(action==='copy-code'?'Código copiado.':'Link de convite copiado.');}catch{this.refs.link.focus();this.refs.link.select();this.status('Selecione e copie o convite mostrado acima.');}return;
    }
    if(action==='leave'){
      if(this.inRound&&this.room?.state==='PLAYING'&&!window.confirm('Sair da sala? Sua participação nesta rodada será encerrada.'))return;
      await this.leave();return;
    }
    await this.run(async()=>{
      if(action==='create'||action==='join'){
        await this.ensureConnected();if(this.room)return;
        await this.rpc(action==='create'?C2S.CREATE:C2S.JOIN,action==='create'?{name:this.refs.name.value,settings:{mode:'classic',mapId:this.callbacks.mapId(),maxPlayers:5,isPrivate:true}}:{name:this.refs.name.value,code:this.refs.codeInput.value.trim().toUpperCase(),spectate:this.refs.spectate.checked});
      }
      if(action==='ready'){const me=this.room.players.find(p=>p.id===this.you.playerId);await this.rpc(C2S.READY,{ready:!me.ready});}
      if(action==='start')await this.rpc(this.room.state==='ENDED'?C2S.AGAIN:C2S.START);
      if(action==='cancel')await this.rpc(C2S.CANCEL);
    });
  }
  async leave(){if(this.socket?.connected&&this.room){try{await this.rpc(C2S.LEAVE);}catch{/* A reserva também expira no servidor. */}}this.finish('Você saiu da sala.',false);}
  finish(message,show=true){clearSession();this.room=null;this.you=null;this.inRound=false;this.disconnectAt=null;this.socket?.disconnect();this.refs.connection.hidden=true;this.callbacks.left();this.dialog.close();this.render();if(show){this.open();this.status(message);}}
  showRoom(){for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();this.open();}
  setAfk(afk){if(this.socket?.connected&&this.room?.state==='PLAYING')this.rpc(C2S.AFK,{afk}).catch(()=>{});}
  updateTime(){
    if(this.disconnectAt&&Date.now()-this.disconnectAt>30_000){this.finish('A reserva da sua sessão expirou. Entre novamente.');return;}
    if(this.room?.state==='STARTING'){const seconds=Math.max(0,Math.ceil((this.room.countdownEndsAt-(Date.now()+(this.serverDelta||0)))/1000));this.refs.blocker.textContent=`A partida começa em ${seconds}…`;}
    if(this.room?.state==='ENDED')this.updateStart();
    if(this.socket?.connected&&this.inRound&&(!this.pingAt||Date.now()-this.pingAt>2000)){this.pingAt=Date.now();const start=performance.now();this.rpc(C2S.PING).then(()=>this.callbacks.latency(Math.round(performance.now()-start))).catch(()=>{});}
  }
  updateStart(){
    const button=this.dialog.querySelector('[data-online="start"]');if(!this.room)return;
    const wait=Math.max(0,Math.ceil((this.room.nextRoundAt-(Date.now()+(this.serverDelta||0)))/1000));
    button.disabled=this.room.state==='ENDED'?(this.busy||wait>0):(!this.room.canStart||this.busy);
    button.textContent=this.room.state==='ENDED'?(wait?`Nova rodada em ${wait}s`:'Preparar nova rodada'):'Começar partida';
  }
  blocker(code){
    if(code==='NEED_MORE_PLAYERS')return 'Chame mais uma pessoa para começar.';
    if(code==='WAITING_RECONNECT')return 'Uma pessoa está reconectando. Aguarde ou remova a vaga.';
    if(code==='NEED_ONE_SEEKER')return 'Escolha um procurador ou deixe alguém em Sorteio.';
    if(code==='NEED_HIDER')return 'É preciso ter pelo menos um escondido.';
    if(code?.startsWith('NOT_READY:'))return `${this.room.players.find(p=>p.id===code.slice(10))?.name||'Alguém'} ainda não está pronto.`;
    return '';
  }
  render(){
    const room=this.room;this.refs.form.hidden=!!room;this.refs.room.hidden=!room;
    for(const button of this.refs.form.querySelectorAll('button'))button.disabled=this.busy;
    if(!room)return;
    const host=room.hostId===this.you?.playerId,lobby=room.state==='LOBBY',me=room.players.find(p=>p.id===this.you?.playerId);
    this.refs.code.textContent=room.id;this.refs.count.textContent=`${room.players.filter(p=>p.role!=='spectating').length} / ${room.settings.maxPlayers}`;
    const invite=new URL(location.href);invite.search='';invite.searchParams.set('join',room.id);invite.searchParams.set('server',this.endpoint);this.refs.link.value=invite.href;
    this.refs.map.value=room.settings.mapId;this.refs.max.value=room.settings.maxPlayers;this.refs.map.disabled=!host||!lobby||this.busy;this.refs.max.disabled=!host||!lobby||this.busy;
    const list=[];
    for(const p of room.players){
      const row=document.createElement('li');row.className='online-player';if(p.id===this.you?.playerId)row.classList.add('is-you');
      const name=document.createElement('strong');name.textContent=p.name+(p.id===this.you?.playerId?' (você)':'');row.append(name);
      const badges=document.createElement('span');badges.className='online-badges';
      for(const text of [p.isHost?'Anfitrião':null,!p.connected?'Reconectando':p.afk?'AFK':p.role==='spectating'?'Assistindo':p.ready?'Pronto':'Aguardando'].filter(Boolean)){const badge=document.createElement('span');badge.textContent=text;badges.append(badge);}row.append(badges);
      const select=document.createElement('select');select.dataset.rolePlayer=p.id;select.setAttribute('aria-label',`Papel de ${p.name}`);
      for(const [value,text]of [['unassigned','Sorteio'],['hider','Escondido'],['seeker','Procurador'],['spectating','Espectador']]){const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);}select.value=p.role;select.disabled=!host||!lobby||this.busy;row.append(select);
      if(host&&!p.isHost){const kick=document.createElement('button');kick.dataset.kick=p.id;kick.className='icon-button';kick.textContent='×';kick.setAttribute('aria-label',`Remover ${p.name}`);row.append(kick);}list.push(row);
    }
    this.refs.players.replaceChildren(...list);
    const ready=this.dialog.querySelector('[data-online="ready"]');ready.hidden=host||!lobby||me?.role==='spectating';ready.disabled=this.busy;ready.textContent=me?.ready?'Cancelar pronto':'Estou pronto';
    this.dialog.querySelector('[data-online="start"]').hidden=!host||!['LOBBY','ENDED'].includes(room.state);this.dialog.querySelector('[data-online="cancel"]').hidden=!host||room.state!=='STARTING';
    this.refs.blocker.textContent=room.state==='LOBBY'?this.blocker(room.startBlockers[0]):room.state==='ENDED'?'Rodada encerrada. Todos continuam nesta sala.':room.state==='PLAYING'?'A rodada continua enquanto você está aqui.':'';
    this.updateStart();
  }
}
