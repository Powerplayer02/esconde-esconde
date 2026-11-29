import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root=path.resolve(fileURLToPath(new URL('../',import.meta.url))),port=Number(process.env.PORT||4173);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml'};
createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost'),name=decodeURIComponent(url.pathname),target=path.resolve(root,'.'+name);
    if(target!==root&&!target.startsWith(root+path.sep)){res.writeHead(403);res.end('Acesso negado');return;}
    // Metadados e scripts locais não são publicados pelo servidor de desenvolvimento.
    if(name.split('/').some(p=>p.startsWith('.')&&p!=='')){res.writeHead(404);res.end('Não encontrado');return;}
    const info=await stat(target),file=info.isDirectory()?path.join(target,'index.html'):target;
    const content=await readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(content);
  }catch{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});res.end('Não encontrado');}
}).listen(port,'127.0.0.1',()=>console.log(`Esconde-Esconde: http://localhost:${port}`));
