// Fonte editorial dos mapas. Os JSON gerados são os tilemaps carregados pelo jogo.
import { writeFile, mkdir } from 'node:fs/promises';
const folder = new URL('../maps/', import.meta.url); await mkdir(folder, { recursive: true });
const specs = [
  { id: 'house', name: 'Casa da meia-noite', short: 'Casa', subtitle: 'Há alguém no corredor.', theme: 'house', floor: '#30343c', accent: '#b58f78', rooms: ['SALA DE ESTAR', 'COZINHA', 'JARDIM', 'QUARTO', 'BIBLIOTECA', 'OFICINA'], vertical: [12, 24], horizontal: [8, 17], doors: [[12,4],[24,12],[18,8],[7,17],[29,17]], lows: [[7,5],[19,12],[29,21],[17,4],[6,21]] },
  { id: 'school', name: 'Escola vazia', short: 'Escola', subtitle: 'O sinal já tocou.', theme: 'school', floor: '#293d43', accent: '#7faeb1', rooms: ['SALA 01', 'LABORATÓRIO', 'PÁTIO', 'CANTINA', 'SALA 02', 'DIRETORIA'], vertical: [10,25], horizontal: [9,18], doors: [[10,5],[25,13],[18,9],[6,18],[29,18]], lows: [[5,5],[19,5],[29,13],[19,22],[6,21]] },
  { id: 'warehouse', name: 'Armazém 13', short: 'Armazém', subtitle: 'Nem todo barulho é o vento.', theme: 'warehouse', floor: '#38363d', accent: '#d3a276', rooms: ['CARGA A', 'ESTOQUE', 'DOCA', 'ESCRITÓRIO', 'CARGA B', 'MANUTENÇÃO'], vertical: [13,23], horizontal: [7,18], doors: [[13,4],[23,13],[18,7],[7,18],[29,18]], lows: [[6,4],[18,12],[28,21],[28,12],[6,22]] },
];
for (const spec of specs) {
  const grid = Array.from({ length: 26 }, (_, y) => Array.from({ length: 36 }, (_, x) => x === 0 || y === 0 || x === 35 || y === 25 ? 1 : 0));
  for (const x of spec.vertical) for (let y = 1; y < 25; y++) grid[y][x] = 1;
  for (const y of spec.horizontal) for (let x = 1; x < 35; x++) grid[y][x] = 1;
  // Portas duplas e cruzamentos mantêm ao menos duas rotas entre os setores.
  for (const x of spec.vertical) for (const y of [4, 12, 21]) for (let d = 0; d < 2; d++) grid[y + d][x] = 0;
  for (const y of spec.horizontal) for (const x of [5, 17, 28]) for (let d = 0; d < 3; d++) grid[y][x + d] = 0;
  for (const [x,y] of spec.lows) grid[y][x] = 2;
  const types = spec.id === 'warehouse' ? ['crate','pipe','table','wardrobe','bush','bed'] : spec.id === 'school' ? ['wardrobe','table','bush','crate','pipe','bed'] : ['bed','wardrobe','table','bush','crate','pipe'];
  const positions = [[3,3],[8,6],[15,3],[21,5],[28,3],[32,6],[3,11],[8,14],[15,11],[21,14],[28,11],[32,15],[3,20],[9,22],[15,20],[21,23],[27,20],[32,23],[18,15],[8,23],[30,5],[3,15],[20,3],[29,23]];
  const hideouts = positions.filter(([x,y]) => grid[y][x] === 0).map(([x,y], i) => ({ x,y,type:types[i % types.length] }));
  const doors = spec.doors.filter(([x,y]) => grid[y][x] === 0).map(([x,y]) => {
    if(spec.vertical.includes(x)){
      let top=y,bottom=y;while(grid[top-1]?.[x]===0)top--;while(grid[bottom+1]?.[x]===0)bottom++;
      return {x,y:(top+bottom)/2,width:40,height:(bottom-top+1)*40};
    }
    let left=x,right=x;while(grid[y][left-1]===0)left--;while(grid[y][right+1]===0)right++;
    return {x:(left+right)/2,y,width:(right-left+1)*40,height:40};
  });
  const furniture = [[5,12],[17,8],[28,17],[12,21]].filter(([x,y]) => grid[y][x] === 0).map(([x,y])=>({x,y}));
  const data = { ...spec, cols:36, rows:26, tiles: grid.map(row => row.join('')), hideouts, doors, furniture,
    compactBounds:{x:1,y:1,w:12,h:24},
    objectives:[{x:4,y:4},{x:30,y:12},{x:19,y:22}],
    spawns:[{x:18,y:12},{x:3,y:3},{x:30,y:3},{x:4,y:21},{x:31,y:22},{x:17,y:4},{x:19,y:22},{x:8,y:13}],
    patrol:[{x:5,y:4},{x:18,y:4},{x:29,y:4},{x:5,y:12},{x:18,y:12},{x:29,y:12},{x:5,y:21},{x:18,y:21},{x:29,y:21}],
  };
  // Evita conteúdo editorial no meio de uma parede ao variar o desenho de cada mapa.
  for (const p of [...data.objectives,...data.spawns,...data.patrol]) grid[p.y][p.x]=0;
  data.tiles=grid.map(row=>row.join(''));
  await writeFile(new URL(`${spec.id}.json`,folder),JSON.stringify(data,null,2)+'\n');
  console.log(`Mapa criado: ${spec.name} (${hideouts.length} esconderijos)`);
}
