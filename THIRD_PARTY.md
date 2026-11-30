# Componentes de terceiros

O cliente Socket.IO 4.8.4 está incluído em `assets/vendor/socket.io.esm.min.js`, para o multiplayer não depender de CDN. Sua licença MIT integral está em `assets/vendor/SOCKET.IO-LICENSE.txt`. A origem do arquivo é o pacote `socket.io-client` instalado e fixado em `package.json` e `pnpm-lock.yaml`; `tools/build.mjs` reproduz essa cópia.

O servidor usa `socket.io` 4.8.4 e suas dependências, cujas licenças acompanham os respectivos pacotes no registro npm. O núcleo da simulação, o renderer e o jogo solo não importam essas bibliotecas.
