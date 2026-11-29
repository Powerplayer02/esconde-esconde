# GitHub Pages

Repositório independente: https://github.com/Powerplayer02/esconde-esconde

Endereço do jogo: https://powerplayer02.github.io/esconde-esconde/

O workflow `Publicar jogo no GitHub Pages` roda a cada push na branch `main` ou por acionamento manual na aba Actions. O job `validate` executa os testes no Node.js e prepara `_site/` contendo somente os arquivos públicos. O job `deploy` publica o artefato com identidade OIDC e permissões `pages: write` e `id-token: write`.

Em **Settings → Pages → Build and deployment**, a origem deve ser **GitHub Actions**. A configuração usa o domínio padrão e HTTPS. Todos os caminhos do jogo são relativos, portanto funcionam dentro do prefixo `/esconde-esconde/` e em localhost.

Depois de alterar o jogo, execute os testes, faça commit e push em `main` e acompanhe o workflow em Actions. Uma falha nos testes impede a publicação. Não é necessário cadastrar tokens, instalar pacotes ou fornecer uma chave ao site.

Para publicar em outro repositório, envie todos os arquivos deste projeto, selecione a mesma origem e atualize os links do README e deste documento. Multiplayer e serviços externos exigiriam outra infraestrutura; GitHub Pages serve apenas os arquivos estáticos.
