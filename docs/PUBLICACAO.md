# GitHub Pages

Repositório independente: https://github.com/Powerplayer02/esconde-esconde

Endereço do jogo: https://powerplayer02.github.io/esconde-esconde/

O workflow roda em pushes de `main`, pull requests e acionamento manual. A validação instala as versões do lockfile com pnpm, verifica sintaxe, executa os testes no Node.js 24 e prepara `dist/` com os arquivos públicos e o cliente Socket.IO local. O deploy publica o artefato com identidade OIDC. Pull requests são validados sem publicar.

Em **Settings → Pages → Build and deployment**, a origem deve ser **GitHub Actions**. A configuração usa o domínio padrão e HTTPS. Todos os caminhos do jogo são relativos, portanto funcionam dentro do prefixo `/esconde-esconde/` e em localhost.

Depois de alterar o jogo, execute os testes, faça commit e push em `main` e acompanhe Actions. Uma falha nos testes impede a publicação. A CI instala dependências automaticamente; não se fornece token ao frontend.

GitHub Pages serve apenas o frontend. O Clássico multiplayer usa um Web Service Node separado no plano gratuito do Render, região Virginia, configurado conforme `render.yaml`. O build é `corepack enable && pnpm install --frozen-lockfile && pnpm run build`; o start é `node server/index.js`.

O Render fornece PORT. As variáveis do serviço são NODE_VERSION=24 e CORS_ORIGIN=https://powerplayer02.github.io. O endereço do serviço fica em `network-config.json`, usado pelo botão Jogar com amigos. O servidor também consegue servir o frontend diretamente.

O serviço acompanha a branch main. Aguarde o deploy live e uma resposta de `/health` antes de anunciar uma atualização. `/metrics` mostra somente indicadores agregados. Nenhum token de jogador fica no repositório.

O plano gratuito pode suspender por inatividade e demorar no primeiro acesso. Reinicializações encerram as salas em memória. Consulte [os limites do Render gratuito](https://render.com/docs/free). Recursos pagos exigem decisão do proprietário.
