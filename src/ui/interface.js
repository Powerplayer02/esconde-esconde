import { THEME } from './theme.js';
import { MODES, MODE_BOTS, BALANCE as B } from '../config/balance.js';
import { ACTION_NAMES, DEFAULT_BINDINGS, keyLabel } from '../core/input.js';
import { saveProfile, SKINS } from '../core/storage.js';
const $ = id => document.getElementById(id);
export const clockText = seconds => { const n=Math.max(0,Math.ceil(seconds));return `${Math.floor(n/60).toString().padStart(2,'0')}:${(n%60).toString().padStart(2,'0')}`; };

export class Interface {
  constructor(maps, profile, input, callbacks) {
    this.maps=maps;this.profile=profile;this.input=input;this.callbacks=callbacks;
    this.selection={mode:'classic',map:'house',role:'hider',difficulty:'normal',bots:3};this.queued={};this.subtitleLeft=0;this.soundLeft=0;this.lastTutorial=-1;this.lastRole=null;this.lastCooldowns='';
    this.buildMenu();this.buildSettings();this.buildRules();this.bind();this.refreshProfile();
  }
  save(){if(!saveProfile(this.profile))$('storage-notice').hidden=false;}
  buildMenu(){
    $('mode-grid').innerHTML=Object.entries(MODES).map(([id,m])=>`<button class="mode-button ${id===this.selection.mode?'selected':''}" data-mode="${id}" aria-pressed="${id===this.selection.mode}" title="${m.description}"><span class="mode-icon">${m.icon}</span>${m.name}</button>`).join('');
    $('map-grid').innerHTML=this.maps.map(m=>`<button class="map-button ${m.id===this.selection.map?'selected':''}" data-map="${m.id}" aria-pressed="${m.id===this.selection.map}" title="${m.name}: ${m.subtitle}"><canvas width="192" height="112" aria-hidden="true"></canvas><span>${m.short}</span></button>`).join('');
    for(const button of $('map-grid').children){
      const m=this.maps.find(m=>m.id===button.dataset.map),c=button.querySelector('canvas').getContext('2d');
      c.fillStyle=m.floor;c.fillRect(0,0,192,112);const sx=192/m.cols,sy=112/m.rows;
      for(let y=0;y<m.rows;y++)for(let x=0;x<m.cols;x++)if(m.tiles[y][x]==='1'){c.fillStyle='#79877f';c.fillRect(x*sx,y*sy,sx,sy);c.fillStyle='#182b30';c.fillRect(x*sx+1,y*sy+1,sx,sy);}
      for(const h of m.hideouts){c.fillStyle=h.type==='bush'?'#80af84':m.accent;c.fillRect(h.x*sx-1,h.y*sy-1,5,4);}
      const g=c.createLinearGradient(0,0,0,112);g.addColorStop(0,'#0a1b2420');g.addColorStop(1,'#0a1b2460');c.fillStyle=g;c.fillRect(0,0,192,112);
    }
    const fields=[['seekers','Procuradores',1,3,1,''],['speed','Velocidade',75,140,5,'%'],['stamina','Stamina',60,150,10,''],['duration','Duração',60,360,30,'s'],['hideouts','Esconderijos',8,24,1,'']];
    $('custom-panel').innerHTML=fields.map(([key,label,min,max,step,suffix])=>`<label>${label}<output id="custom-${key}-value">${this.profile.custom[key]}${suffix}</output><input id="custom-${key}" data-custom="${key}" data-suffix="${suffix}" type="range" min="${min}" max="${max}" step="${step}" value="${this.profile.custom[key]}"></label>`).join('')+`<label>Habilidades ativas<input type="checkbox" data-custom="abilities" ${this.profile.custom.abilities?'checked':''}></label>`;
    this.updateSelection();
  }
  updateSelection(){
    this.selection.bots=MODE_BOTS[this.selection.mode];
    for(const button of document.querySelectorAll('[data-mode]')){const selected=button.dataset.mode===this.selection.mode;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected));}
    for(const button of document.querySelectorAll('[data-map]')){const selected=button.dataset.map===this.selection.map;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected));}
    for(const button of document.querySelectorAll('[data-role]')){const selected=button.dataset.role===this.selection.role;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected));button.disabled=this.selection.mode==='last';}
    $('mode-rules').textContent=MODES[this.selection.mode].description;
    $('custom-panel').hidden=this.selection.mode!=='custom';
  }
  buildSettings(){
    const labels={sound:'Sons do jogo',subtitles:'Legendas de sons importantes',reduceMotion:'Reduzir tremor e efeitos',colorblind:'Símbolos e padrões para daltonismo',effects:'Bloom e acabamento WebGL'};
    $('settings-options').innerHTML=Object.entries(labels).map(([key,label])=>`<label class="setting-row">${label}<input type="checkbox" data-setting="${key}" ${this.profile.settings[key]?'checked':''}></label>`).join('')+`<label class="setting-row">Controles<select data-setting="touchControls" aria-label="Modo dos controles"><option value="auto">Automático</option><option value="touch">Toque / celular</option><option value="keyboard">Teclado e mouse</option></select></label>`;
    $('settings-options').querySelector('[data-setting="touchControls"]').value=this.profile.settings.touchControls||'auto';
    $('settings-options').insertAdjacentHTML('beforeend',`<label class="setting-row">Escala da interface<select data-setting="uiScale" aria-label="Escala da interface">${[80,90,100,110,120,130,140].map(n=>`<option value="${n}">${n}%</option>`).join('')}</select></label><label class="setting-row">Sensibilidade do direcional<select data-setting="touchSensitivity" aria-label="Sensibilidade do direcional"><option value="0.75">Suave</option><option value="1">Padrão</option><option value="1.25">Rápida</option></select></label>`);
    $('settings-options').querySelector('[data-setting="uiScale"]').value=this.profile.settings.uiScale;
    $('settings-options').querySelector('[data-setting="touchSensitivity"]').value=this.profile.settings.touchSensitivity;
    this.buildSkins();this.buildBindings();this.applySettings();
  }
  buildSkins(){
    $('skin-options').innerHTML=SKINS.map(s=>`<button class="skin-button ${this.profile.skin===s.id?'selected':''}" data-skin="${s.id}" style="--skin:${s.color}" ${this.profile.xp<s.xp?'disabled':''} aria-pressed="${this.profile.skin===s.id}"><i></i>${s.name}<small>${this.profile.xp<s.xp?s.xp+' XP':'Disponível'}</small></button>`).join('');
  }
  buildBindings(){
    $('keybindings').innerHTML=Object.entries(ACTION_NAMES).map(([id,label])=>`<div class="keybinding"><span>${label}</span><button data-binding="${id}" title="Alterar tecla: ${label}">${keyLabel(this.input.bindings[id])}</button></div>`).join('');
  }
  applySettings(){document.body.classList.toggle('colorblind',this.profile.settings.colorblind);document.body.classList.toggle('reduced-motion',this.profile.settings.reduceMotion);document.documentElement.style.setProperty('--ui-scale',Math.min(1.4,Math.max(.8,Number(this.profile.settings.uiScale)/100)));this.callbacks.settings?.(this.profile.settings);}
  bind(){
    $('mode-grid').addEventListener('click',e=>{const b=e.target.closest('[data-mode]');if(b){this.selection.mode=b.dataset.mode;this.updateSelection();}});
    $('map-grid').addEventListener('click',e=>{const b=e.target.closest('[data-map]');if(b){this.selection.map=b.dataset.map;this.updateSelection();this.callbacks.map(b.dataset.map);}});
    document.querySelector('.segmented').addEventListener('click',e=>{const b=e.target.closest('[data-role]');if(b){this.selection.role=b.dataset.role;this.updateSelection();}});
    $('difficulty').addEventListener('change',e=>this.selection.difficulty=e.target.value);
    $('custom-panel').addEventListener('input',e=>{const key=e.target.dataset.custom;if(!key)return;this.profile.custom[key]=e.target.type==='checkbox'?e.target.checked:Number(e.target.value);const out=$(`custom-${key}-value`);if(out)out.textContent=e.target.value+e.target.dataset.suffix;this.save();});
    $('quick-play').addEventListener('click',()=>this.callbacks.start({...this.selection,mode:'classic',role:'hider',bots:3,tutorial:false}));
    $('start-game').addEventListener('click',()=>this.callbacks.start({...this.selection,custom:{...this.profile.custom}}));
    $('tutorial-start').addEventListener('click',()=>this.callbacks.start({...this.selection,mode:'classic',role:'hider',bots:MODE_BOTS.classic,tutorial:true}));
    $('tutorial-skip').addEventListener('click',()=>this.callbacks.skipTutorial());
    $('pause-button').addEventListener('click',()=>this.callbacks.pause());
    $('resume-game').addEventListener('click',()=>{$('pause-dialog').close();this.callbacks.resume();});
    $('pause-dialog').addEventListener('cancel',e=>{e.preventDefault();$('pause-dialog').close();this.callbacks.resume();});
    $('leave-game').addEventListener('click',()=>this.callbacks.menu());
    $('result-menu').addEventListener('click',()=>this.callbacks.menu());
    $('result-dialog').addEventListener('cancel',e=>{e.preventDefault();this.callbacks.menu();});
    $('play-again').addEventListener('click',()=>this.callbacks.again());
    const openSettings=()=>{this.callbacks.suspend();$('settings-dialog').showModal();};
    $('settings-open').addEventListener('click',openSettings);$('pause-settings').addEventListener('click',openSettings);
    $('settings-dialog').addEventListener('close',()=>{this.input.remapping=null;this.buildBindings();if(!$('pause-dialog').open)this.callbacks.resume();});
    $('rules-open').addEventListener('click',()=>$('rules-dialog').showModal());
    document.querySelectorAll('.close-dialog').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
    $('settings-options').addEventListener('change',e=>{this.profile.settings[e.target.dataset.setting]=e.target.type==='checkbox'?e.target.checked:e.target.value;this.save();this.applySettings();});
    $('skin-options').addEventListener('click',e=>{const b=e.target.closest('[data-skin]');if(b&&!b.disabled){this.profile.skin=b.dataset.skin;this.save();this.buildSkins();}});
    $('keybindings').addEventListener('click',e=>{
      const b=e.target.closest('[data-binding]');if(!b)return;
      this.buildBindings();const current=$('keybindings').querySelector(`[data-binding="${b.dataset.binding}"]`);current.textContent='…';current.classList.add('listening');
      this.input.remapping=code=>{if(!['Escape','F3','Enter'].includes(code)){const action=b.dataset.binding,previous=this.input.bindings[action],other=Object.keys(this.input.bindings).find(k=>this.input.bindings[k]===code);if(other)this.input.bindings[other]=previous;this.input.bindings[action]=code;this.profile.bindings={...this.input.bindings};this.save();}this.buildBindings();};
    });
    $('reset-bindings').addEventListener('click',()=>{this.input.bindings={...DEFAULT_BINDINGS};this.profile.bindings={};this.save();this.buildBindings();});
    $('ability-dock').addEventListener('click',e=>{const b=e.target.closest('[data-ability]');if(b&&!b.disabled)this.queued[b.dataset.ability]=true;});
    document.addEventListener('keydown',e=>{if(e.code==='Enter'&&!$('menu').hidden&&!document.querySelector('dialog[open]')&&!e.target.matches('button,input,select'))this.callbacks.start({...this.selection,custom:{...this.profile.custom}});});
  }
  refreshProfile(){$('profile-level').innerHTML=`Nível ${Math.floor(this.profile.xp/300)+1} <span>${this.profile.xp} XP</span>`;this.buildSkins();}
  buildRules(){
    $('rules-content').innerHTML=`<h3>Escondido: o silêncio deixa menos pistas.</h3><p>Use WASD ou as setas para andar, Shift para correr e C para agachar. Chegue perto de um móvel e pressione E para entrar. E novamente faz você sair. Segure B no esconderijo para prender a respiração: o fôlego é limitado. O terceiro uso do mesmo esconderijo deixa marcas visíveis.</p><p>Q arremessa uma distração (3 cargas, 12s). F apaga as luzes do setor (25s). G instala um cabo ou balde (2 cargas, 18s). R tranca uma porta ou empurra um móvel próximo. Espaço transpõe bancos e obstáculos baixos, custa 12 de stamina e recarrega em 2s. Essas teclas podem ser alteradas nas configurações.</p><h3>Procurador: investigue as pistas.</h3><p>Use o mouse ou a direção de movimento para orientar a visão. F alterna a lanterna. Sons aparecem em uma bússola, sem posição exata. Pegadas duram 6s. E revista esconderijos ou arromba portas trancadas. Q ativa o instinto: revela silhuetas próximas por 2s, exceto em armários e tubulações. O instinto recarrega em 45s.</p><p>Aproxime-se e mantenha o escondido no alcance por 0,8s para dar um toque. O arco e o som avisam antes do toque. São necessários 2 toques (1 em Relâmpago e Último sobrevivente), com 1,5s de proteção e impulso para escapar. Uma revista completa captura quem permanece dentro, mas leva 1,2s e avisa o escondido. Revistar um móvel vazio custa 1s adicional.</p><h3>Regras de cada modo</h3>${Object.values(MODES).map(m=>`<p><strong>${m.name}.</strong> ${m.description}</p>`).join('')}<h3>Valores que você pode conferir</h3><table><thead><tr><th>Recurso</th><th>Escondido</th><th>Procurador</th></tr></thead><tbody><tr><td>Velocidade</td><td>100% / corrida 145%</td><td>105% / corrida 150%</td></tr><tr><td>Stamina</td><td>100 · gasta 22/s</td><td>100 · gasta 30/s</td></tr><tr><td>Recuperação</td><td colspan="2">14/s após 0,8s sem correr</td></tr><tr><td>Visão</td><td>Ambiente em volta</td><td>70° / 9 tiles; lanterna 100° / 13 tiles</td></tr></tbody></table><h3>Pequenos detalhes que ajudam</h3><p>Medo alto deixa o coração audível. Correr sem stamina causa tontura por 3s. Portas levam 2,5s para arrombar; móveis bloqueiam por 8s. Na Caçada, as tarefas são coletivas e seguem a ordem gerador, chave, portão. No solo, sua captura encerra a partida. No multiplayer, você pode assistir à rodada após ser encontrado. XP desbloqueia apenas cores. Esc pausa; F3 mostra hitboxes, ruídos, rotas e estados dos bots.</p><p>No celular, arraste o direcional à esquerda para andar. Como procurador, use o direcional Olhar à direita para orientar a visão. Toque em Agachar para alternar; mantenha Fôlego pressionado para segurar a respiração. As habilidades ficam acima dos controles de movimento. Em Configurações, escolha Controles para ativar ou desativar os botões de toque.</p>`;
  }
  showMenu(){for(const d of document.querySelectorAll('dialog[open]'))d.close();$('menu').hidden=false;$('hud').hidden=true;document.body.classList.remove('playing','seeker','captured','read-only');this.refreshProfile();}
  showGame(){for(const d of document.querySelectorAll('dialog[open]'))d.close();$('menu').hidden=true;$('hud').hidden=false;document.body.classList.add('playing');this.lastRole=null;this.lastTutorial=-1;this.queued={};$('subtitle').textContent='';}
  takeCommands(){const q=this.queued;this.queued={};return q;}
  pause(network=false){const dialog=$('pause-dialog');dialog.querySelector('h2').textContent=network?'A rodada continua.':'Um instante de silêncio.';dialog.querySelector('p:not(.eyebrow)').textContent=network?'Você está AFK. Seus comandos ficam parados, mas a partida continua para todos.':'A partida está pausada.';if(!dialog.open)dialog.showModal();}
  subtitle(text,seconds=3){if(!this.profile.settings.subtitles)return;$('subtitle').textContent=text;this.subtitleLeft=seconds;}
  hear(event,player){this.soundLeft=2.5;this.soundAngle=event.angle;$('sound-compass').hidden=false;$('sound-label').textContent=event.text;}
  update(game,dt){
    const p=game.player,role=p.role;
    if(role!==this.lastRole){
      this.lastRole=role;document.body.classList.toggle('seeker',role==='seeker');$('role-name').textContent=(game.readOnly?'Assistindo · ':'')+(role==='seeker'?'Procurador':'Escondido');$('role-symbol').textContent=role==='seeker'?THEME.icons.seeker:THEME.icons.hider;
      const abilities=role==='hider'?[['primary',THEME.icons.primary,'Distração','distraction'],['lights',THEME.icons.lights,'Luzes','lights'],['trap',THEME.icons.trap,'Armadilha','trap']]:[['primary','◎','Instinto','instinct'],['lights','☼','Lanterna','flashlight']];
      $('ability-dock').innerHTML=abilities.map(([action,icon,name,key])=>`<button class="ability-button" data-ability="${action}" data-cooldown="${key}" aria-label="${name}" ${!game.abilities?'disabled':''}><kbd>${keyLabel(this.input.bindings[action])}</kbd><strong>${icon}</strong><span>${name}</span><small></small><span class="cooldown" hidden></span></button>`).join('');
      $('round-map').textContent=`${game.map.data.short} · ${game.mode.name}`;
      $('movement-tip').innerHTML=role==='hider'?`<kbd>${keyLabel(this.input.bindings.crouch)}</kbd> agachar <kbd>${keyLabel(this.input.bindings.breath)}</kbd> fôlego`:'Use o mouse para orientar a visão';
    }
    document.body.classList.toggle('captured',p.captured);
    document.body.classList.toggle('read-only',!!game.readOnly);
    $('phase-label').textContent=game.phase==='preparation'?'BUSCA COMEÇA EM':p.captured?'ACOMPANHANDO A RODADA':'TEMPO RESTANTE';
    $('clock').textContent=clockText(game.phase==='preparation'?game.prepLeft:game.remaining);
    const remaining=game.remainingHiders??game.hiders().length;
    $('remaining-count').textContent=`${remaining} escondido${remaining!==1?'s':''}`;
    $('counting').hidden=!(role==='seeker'&&game.phase==='preparation');$('counting-number').textContent=Math.ceil(game.prepLeft);
    for(const [name,value,max] of [['stamina',p.stamina,game.staminaMax],['fear',p.fear,100],['breath',p.breath,100]]){$(`${name}-value`).textContent=Math.ceil(value);$(`${name}-fill`).style.width=`${value/max*100}%`;}
    $('noise-top').textContent=`≋ RUÍDO ${Math.max(1,Math.ceil(p.noise*10))}/10 · ${p.noise>.65?'ALTO':p.noise>.25?'MÉDIO':'BAIXO'}`;
    document.documentElement.style.setProperty('--fear-opacity',this.profile.settings.reduceMotion?'0':String(p.fear/100*.3));
    $('breath-fill').closest('.meter').hidden=!p.hiding;
    $('noise-value').textContent=p.noise>.65?'ALTO':p.noise>.25?'MÉDIO':'SILENCIOSO';$('noise-bars').style.opacity=.25+p.noise*.75;
    $('interaction-prompt').textContent=game.readOnly?'Você está assistindo pela visão do procurador.':role==='seeker'&&game.phase==='preparation'?'':game.prompt();
    $('interaction-prompt').hidden=role==='seeker'&&game.phase==='preparation';
    const interact=document.querySelector('[data-touch="interact"]'),prompt=game.prompt();
    interact.textContent=p.hiding?'Sair':/^Interagir: arrombar/i.test(prompt)?'Arrombar':/^Interagir: revistar/i.test(prompt)?'Revistar':/^Interagir: esconder/i.test(prompt)?'Esconder':/^Interagir: /i.test(prompt)?'Tarefa':'Interagir';
    $('action-progress').hidden=!p.action;
    if(p.action){$('action-name').textContent=p.action.label;$('action-fill').style.width=`${(1-p.action.left/p.action.duration)*100}%`;}
    const obj=game.activeObjective();$('objective-banner').hidden=game.options.mode!=='hunt';
    if(game.options.mode==='hunt')$('objective-banner').textContent=obj?`OBJETIVO ${obj.id+1}/3 · ${obj.name} ${Math.round(obj.progress/B.objectiveTime*100)}%`:'PORTÃO ABERTO';
    for(const button of $('ability-dock').children){const key=button.dataset.cooldown,cooldown=p.cooldowns[key]||0,charges=p.charges[key],overlay=button.querySelector('.cooldown');overlay.hidden=cooldown<=0;overlay.textContent=`${Math.ceil(cooldown)}s`;overlay.style.setProperty('--cooldown-angle',`${Math.max(0,Math.min(360,cooldown/(key==='instinct'?45:key==='distraction'?12:key==='trap'?18:25)*360))}deg`);button.querySelector('small').textContent=charges!==undefined?`×${charges}`:key==='flashlight'?(p.flashlight?'ON':'OFF'):'';button.disabled=!!game.readOnly||!game.abilities||p.captured||cooldown>0||charges===0;}
    this.subtitleLeft-=dt;if(this.subtitleLeft<=0)$('subtitle').textContent='';
    this.soundLeft-=dt;if(this.soundLeft<=0)$('sound-compass').hidden=true;
    else $('sound-direction').style.transform=`rotate(${(this.soundAngle-p.angle)*180/Math.PI}deg)`;
    const t=game.tutorial;$('tutorial-banner').hidden=!t||t.completed;
    const tutorialKey=`${t?.step}:${this.input.touchEnabled}`;
    if(t&&!t.completed&&tutorialKey!==this.lastTutorial){
      this.lastTutorial=tutorialKey;const key=a=>keyLabel(this.input.bindings[a]);
      const steps=[['Corra até um esconderijo',this.input.touchEnabled?'Use o direcional e segure Correr.':`Use ${key('up')}, ${key('left')}, ${key('down')} e ${key('right')}. Segure ${key('sprint')} para correr.`],['Encontre seu cantinho',this.input.touchEnabled?'Perto de um móvel, toque em Esconder.':`Perto de um móvel, use Interagir (${key('interact')}).`],['Segure a respiração',this.input.touchEnabled?'Mantenha Fôlego pressionado por um instante.':`Dentro do esconderijo, segure Fôlego (${key('breath')}) por um instante.`]];
      $('tutorial-counter').textContent=`${t.step+1} / 3`;$('tutorial-title').textContent=steps[t.step][0];$('tutorial-description').textContent=steps[t.step][1];
    }
  }
  showResult(result){
    const previous=this.profile.xp;this.profile.xp+=result.xp;this.profile.rounds++;if(result.won)this.profile.wins++;this.save();this.refreshProfile();
    $('result-icon').textContent=result.won?'◈':'◎';$('result-title').textContent=result.won?'Essa rodada foi sua.':result.role==='seeker'?'Eles escaparam desta vez.':'Desta vez, encontraram você.';
    $('result-reason').textContent=result.reason;$('result-xp').textContent=`+${result.xp} XP`;
    $('result-stats').innerHTML=`<div><strong>${clockText(result.survived)}</strong><span>Sobrevivência</span></div><div><strong>${result.score}</strong><span>Pontos</span></div><div><strong>${result.captures||result.objectives||result.distractions}</strong><span>${result.captures?'Capturas':result.objectives?'Objetivos':'Distrações'}</span></div>`;
    const unlocked=SKINS.filter(s=>s.xp>previous&&s.xp<=this.profile.xp);$('skin-unlock').hidden=!unlocked.length;$('skin-unlock').textContent=`Novo visual: ${unlocked.map(s=>s.name).join(', ')}. Escolha nas configurações.`;
    if(!$('result-dialog').open)$('result-dialog').showModal();
  }
}
