import { readFile, writeFile } from 'node:fs/promises';
import { Game } from '../src/core/game.js';
import { botCommand } from '../src/ai/bots.js';
const scenarios=[{name:'Clássico · Casa · Normal',mode:'classic',map:'house',difficulty:'normal'},{name:'Relâmpago · Escola · Normal',mode:'lightning',map:'school',difficulty:'normal'},{name:'Caçada · Armazém · Normal',mode:'hunt',map:'warehouse',difficulty:'normal'}];
const runs=Number(process.argv[2]||20),results=[];
for(const scenario of scenarios){
  const data=JSON.parse(await readFile(new URL(`../maps/${scenario.map}.json`,import.meta.url),'utf8'));
  let hiderWins=0,seekerWins=0,seconds=0,captures=0;
  for(let i=0;i<runs;i++){
    const game=new Game(data,{...scenario,seed:1000+i,role:'hider'});game.player.human=false;
    for(let tick=0;tick<18000&&game.phase!=='finished';tick++){game.update(1/30,botCommand(game,game.player,1/30));game.drainEvents();}
    if(!game.result)throw new Error('A simulação excedeu o limite de tempo');
    if(game.result.team==='hiders')hiderWins++;else seekerWins++;
    seconds+=game.elapsed;captures+=game.seekers().reduce((sum,s)=>sum+s.tags,0);
  }
  const result={scenario:scenario.name,runs,hiderWins,seekerWins,hiderRate:hiderWins/runs,averageSeconds:Math.round(seconds/runs),averageCaptures:Number((captures/runs).toFixed(1))};results.push(result);console.log(JSON.stringify(result));
}
await writeFile(new URL('../playtest-results.json',import.meta.url),JSON.stringify({method:'Bots de mesma dificuldade; sementes 1000..; simulação acelerada a 30Hz. Não estima habilidade humana.',results},null,2)+'\n');
