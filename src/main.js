import { Game } from './core/game.js';
import { BALANCE as B } from './config/balance.js';
import { Input } from './core/input.js';
import { AudioSystem } from './core/audio.js';
import { loadProfile, saveProfile, SKINS } from './core/storage.js';
import { Renderer } from './render/renderer.js';
import { LocalSession } from './network/local-session.js';
import { Interface } from './ui/interface.js';

async function boot(){
  const maps=await Promise.all(['house','school','warehouse'].map(async name=>{const response=await fetch(new URL(`../maps/${name}.json`,import.meta.url));if(!response.ok)throw new Error(`Não foi possível carregar ${name}: ${response.status}`);return response.json();}));
  const profile=loadProfile(),canvas=document.getElementById('world'),input=new Input(canvas,profile.bindings),audio=new AudioSystem(),renderer=new Renderer(canvas);
  let game=null,session=null,paused=false,inMenu=true,lastOptions=null,accumulator=0,lastTime=performance.now(),resultShown=false;
  let fpsTime=0,fpsFrames=0,fps=60;
  let showcase=new Game(maps[0],{role:'seeker',bots:5,mode:'classic',seed:421});showcase.prepLeft=0;showcase.player.human=false;showcase.remaining=99999;
  renderer.camera.x=showcase.map.width/2;renderer.camera.y=showcase.map.height/2;
  function suspend(){if(!inMenu){paused=true;input.clear();accumulator=0;}}
  function resume(){if(!inMenu&&game.phase!=='finished'){paused=false;input.clear();accumulator=0;}}
  function start(options){
    audio.unlock();lastOptions={...options};session?.close();
    const tutorial=options.tutorial||(!profile.tutorialDone&&options.role==='hider'&&options.mode!=='last');
    game=new Game(maps.find(m=>m.id===options.map),{...options,tutorial,seed:Date.now()});session=new LocalSession(game);
    inMenu=false;paused=false;resultShown=false;input.active=true;input.crouched=false;input.clear();accumulator=0;
    ui.showGame();renderer.camera.x=game.player.x;renderer.camera.y=game.player.y;ui.update(game,0);
  }
  const ui=new Interface(maps,profile,input,{
    start,suspend,resume,settings:s=>{audio.enabled=s.sound;},
    pause:()=>{if(inMenu||game.phase==='finished')return;suspend();ui.pause();},
    map:id=>{showcase=new Game(maps.find(m=>m.id===id),{role:'seeker',bots:5,mode:'classic',seed:421});showcase.prepLeft=0;showcase.remaining=99999;},
    skipTutorial:()=>game?.skipTutorial(),
    again:()=>start({...lastOptions,tutorial:false}),
    menu:()=>{inMenu=true;paused=false;input.active=false;input.clear();session?.close();game=null;ui.showMenu();accumulator=0;},
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&!inMenu&&!paused&&game.phase!=='finished'){suspend();ui.pause();}});
  function events(){
    for(const event of game.drainEvents()){
      const isPlayer=event.actorId===game.player.id;
      if(event.type==='heard'){ui.hear(event,game.player);audio.play('noise',event.intensity);}
      if(isPlayer||['start','objective','capture','selection'].includes(event.type)){
        if(event.type!=='noise')ui.subtitle(event.text,event.type==='warning'?2:3);
        if(isPlayer&&event.type==='noise')audio.play(event.text==='Batimento acelerado'?'heartbeat':event.text.startsWith('Passos')?'step':'noise',event.intensity);
        if(['warning','tag','hide','objective','instinct','win','lose','trap'].includes(event.type))audio.play(event.type);
      }
      if(event.type==='tutorialComplete'||event.type==='tutorialSkipped'){profile.tutorialDone=true;saveProfile(profile);}
    }
  }
  function frame(now){
    const frameDt=Math.min(B.maxFrameTime,(now-lastTime)/1000);lastTime=now;
    fpsTime+=frameDt;fpsFrames++;if(fpsTime>=1){fps=Math.round(fpsFrames/fpsTime);fpsTime=0;fpsFrames=0;}
    if(input.take('F3'))renderer.debug=!renderer.debug;
    if(input.take('Escape')&&!inMenu&&!document.querySelector('dialog[open]')){suspend();ui.pause();}
    accumulator+=frameDt;
    while(accumulator>=B.step){
      if(inMenu){if(showcase.phase==='finished'){showcase=new Game(maps.find(m=>m.id===ui.selection.map),{role:'seeker',bots:5,seed:421});showcase.prepLeft=0;showcase.remaining=99999;}showcase.update(B.step,{});showcase.drainEvents();}
      else if(!paused&&game.phase!=='finished'){
        const command={...input.command(),...ui.takeCommands()};
        if(input.pointer&&!game.player.hiding){const p=renderer.screenToWorld(input.pointer);command.angle=Math.atan2(p.y-game.player.y,p.x-game.player.x);}
        session.sendCommand(game.player.id,command);session.tick(B.step);events();
      }
      accumulator-=B.step;
    }
    const skin=SKINS.find(s=>s.id===profile.skin)?.color||'#9ce9cb';
    renderer.draw(inMenu?showcase:game,frameDt,inMenu,profile.settings,skin);
    if(!inMenu){ui.update(game,paused?0:frameDt);const debug=document.getElementById('debug-info');debug.hidden=!renderer.debug;debug.textContent=`${fps} FPS · simulação 60 Hz\n${game.actors.filter(a=>!a.human).map(a=>`${a.id}: ${a.state}`).join('\n')}`;if(game.result&&!resultShown){resultShown=true;ui.showResult(game.result);input.clear();}}
    requestAnimationFrame(frame);
  }
  document.getElementById('loading').hidden=true;ui.showMenu();requestAnimationFrame(frame);
}
boot().catch(error=>{
  console.error(error);const loading=document.getElementById('loading');loading.replaceChildren();const title=document.createElement('strong'),text=document.createElement('p');title.textContent='Não conseguimos acender as luzes.';text.textContent='Abra o jogo por um servidor HTTP. Na pasta do projeto, execute npm start e acesse http://localhost:4173. Se já estiver online, recarregue a página.';loading.append(title,text);
});
