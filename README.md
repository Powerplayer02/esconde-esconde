# Esconde-Esconde

Um jogo completo de esconde-esconde para navegador, em português, com visão de cima, mapas desenhados em Canvas 2D, seis modos solo com bots e Clássico multiplayer autoritativo. O projeto ocupa esta pasta independente e não utiliza arquivos dos outros jogos do workspace.

**Jogar online:** https://powerplayer02.github.io/esconde-esconde/


## Jogar com amigos

Clique em **Jogar com amigos**, escolha seu nome e **Criar sala**. Compartilhe o código de quatro caracteres ou o link de convite. As outras pessoas entram, marcam **Estou pronto**, e o anfitrião inicia a partida. O procurador pode ser sorteado ou escolhido na sala. A rede aceita 2–5 participantes e até dois espectadores.

O servidor simula a partida a 60Hz e envia snapshots individuais a 20Hz. O cliente envia comandos, nunca posições. Há predição de movimento, reconciliação, interpolação dos adversários, filtragem de escondidos, transferência de anfitrião e reconexão durante 30s. Recarregar a mesma aba recupera a sessão. Os outros cinco modos continuam disponíveis no solo.

Para rodar o multiplayer localmente, instale as dependências com `pnpm install` (ou `npm install`), execute `node tools/build.mjs` e `node server/index.js`, e abra **http://localhost:3000** em duas abas. `iniciar-multiplayer.bat` também inicia o servidor após a instalação. O solo estático continua funcionando sem instalar pacotes.

Esc e perda de foco marcam AFK: **a rodada online continua**. Quem é encontrado pode acompanhar a visão do procurador. Os resultados permanecem por 30s antes de o anfitrião preparar outra rodada. O servidor guarda salas apenas na memória; reiniciar ou suspender o serviço encerra as sessões.

Veja [o protocolo e os limites da entrega](docs/MULTIPLAYER.md). O cliente Socket.IO está incluído localmente; veja [créditos e licença do componente](THIRD_PARTY.md).

## Jogar no computador

No Windows, execute `iniciar.bat`. Ou, com Node.js 20 ou superior instalado:

```sh
node tools/serve.mjs
```

Abra **http://localhost:4173**. O jogo solo não exige instalação de pacotes. Se seu Node inclui npm, `npm start` é equivalente. Outra opção é `python -m http.server 4173 --bind 127.0.0.1`.

Não abra o HTML diretamente com `file://`: os módulos ES6 e os mapas JSON precisam de HTTP. Todos os recursos são locais; não há fontes, imagens, áudio, bibliotecas ou CDNs externos no núcleo. A versão online também funciona no celular.

## Modos

| Modo | Participantes padrão | Regra |
| --- | --- | --- |
| Clássico | 1 procurador × 2 escondidos | 30s de contagem dentro de uma rodada de 4min. Sobrevivência ou captura de todos. |
| Infecção | 1 procurador × 5 escondidos | 15s de preparação, rodada de 3min. Capturados mudam de lado. Um escondido resistindo até o fim dá a vitória aos escondidos. |
| Caçada | 1 procurador × 2 escondidos | 15s de preparação dentro de uma rodada de 90s. Gerador, chave e portão, em sequência. As tarefas são coletivas e cada estação aceita uma pessoa de cada vez. |
| Último sobrevivente | 6 participantes | Todos começam escondidos; um procurador é sorteado após 8s. Rodada de 2min. O último escondido vence. Se houver vários ao fim, sobrevivência e depois pontos desempatarão. |
| Relâmpago | 1 procurador × 2 escondidos | Rodada de 90s incluindo 10s de preparação, um toque, arena menor e recargas 35% mais curtas. |
| Personalizado | 6 participantes | 1–3 procuradores, velocidade, stamina, duração, esconderijos e habilidades configuráveis. Preset salvo no navegador. |

O jogador ocupa uma das vagas; o restante é controlado por bots. No solo, ser capturado encerra imediatamente sua partida, mesmo quando ainda há bots escondidos. Em Último sobrevivente, o papel é sorteado. O tutorial congela a preparação até você terminar os cinco passos ou escolher pular; depois inicia uma contagem de 5s.

## Controles

| Ação | Tecla padrão |
| --- | --- |
| Andar | WASD ou setas |
| Correr | Segurar Shift |
| Agachar | C, alterna |
| Entrar/sair, revistar, tarefa ou arrombar | E, uma vez para iniciar a ação |
| Transpor obstáculo baixo | Espaço, com direção ou orientação atual |
| Prender respiração enquanto escondido | Segurar B |
| Distração / Instinto | Q |
| Apagar luz / Lanterna | F |
| Armadilha | G |
| Trancar porta / Empurrar móvel | R, perto do objeto |
| Pausa | Esc |
| Hitboxes, ruídos e estados/rotas da IA | F3 |

Use o mouse para orientar o personagem; sem mouse, a direção do movimento orienta a visão. No celular, arraste o direcional à esquerda para andar e mantenha Correr pressionado para acelerar. O procurador também tem o direcional Olhar, à direita. Agachar alterna com um toque; Fôlego funciona enquanto pressionado. A interface se ajusta ao modo retrato ou paisagem e às áreas seguras da tela. Os controles de toque são detectados automaticamente e podem ser ativados em Configurações → Controles. As três habilidades também são botões clicáveis. A entrada/saída de esconderijos leva tempo; mover-se cancela tarefas e outras interações, mas a saída de um esconderijo precisa terminar.

## Mecânicas

- Seis esconderijos: armários, camas, arbustos, caixotes, mesas e tubulações. Cada um tem duração de entrada/saída, ruído e isolamento de calor próprios. Armários e tubulações bloqueiam o instinto. No terceiro uso aparecem marcas. Uma revista pode capturar quem continua dentro; não há esconderijo invulnerável.
- Stamina, agachamento silencioso, fôlego limitado, ofegância, medo, batimento audível e tontura por exaustão. Cada toque dá aviso, 1,5s de proteção e impulso de fuga. Uma captura por revista tem aviso próprio durante a interação de 1,2s.
- Distrações finitas, luzes por setor, portas trancáveis e arrombáveis, móveis que bloqueiam por 8s e duas armadilhas de atordoamento.
- Visão frontal com paredes bloqueando os raios, lanterna, audição direcional com erro de localização, pegadas de 6s e instinto limitado por alcance e recarga.
- Bots escondidos alternam Esconder, Fugir, Reposicionar e Objetivo. Procuradores patrulham, investigam sons, seguem pistas e revistam móveis. Rotas usam A* com quatro vizinhos. A ocupação secreta de esconderijos não entra na decisão de revista.
- XP por sobrevivência, fuga, distrações, tarefas e capturas. As quatro cores desbloqueáveis são apenas cosméticas.
- Teclas remapeáveis, legendas de sons, símbolos/padrões para daltonismo, redução de tremor e som opcional. Configurações, preset, visual e progresso ficam no `localStorage`; se o navegador impedir a gravação, a sessão continua.

## Estrutura

```text
index.html / styles.css       Menus, HUD, diálogos e responsividade
maps/*.json                  Três tilemaps: Casa, Escola e Armazém
src/config/balance.js        Constantes e parâmetros dos modos
src/core/                    Simulação, comandos, áudio e persistência
src/world/map.js             Colisão, visão e pathfinding A*
src/ai/bots.js               Máquinas de estados e percepção
src/render/renderer.js       Desenho, luz, sombras, névoa e depuração
src/ui/interface.js          Interface e configurações
src/network/local-session.js Fronteira de comandos/snapshots para a fase 2
tests/game.test.js           Testes de regras e partidas completas
tools/playtest.mjs           Simulações reproduzíveis entre bots
docs/                        Arquitetura, balanceamento e publicação
```

O loop usa acumulador a 60Hz e limita saltos de tempo a 250ms. O desenho é independente da simulação, usa mapa pré-renderizado e limita a resolução a DPR 1,25 no celular e 1,5 no desktop. Uma aba que perde visibilidade pausa a partida. O alvo é 60 FPS; o resultado depende do dispositivo e não equivale a uma garantia em todo hardware.

## Verificar

Instale as dependências antes de executar os testes de rede.

```sh
node --test tests/*.test.js
node tools/check.mjs
node tools/build.mjs
node tools/playtest.mjs 60
node tools/loadtest.mjs --rooms=20 --seconds=60
```

`npm test` e `npm run playtest` também funcionam quando npm estiver disponível. Os testes verificam regras, conectividade dos mapas, percepção e encerramento dos seis modos. As simulações usam sementes fixas e produzem `playtest-results.json` (ignorado pelo Git). O relatório observado e suas limitações estão em [docs/BALANCEAMENTO.md](docs/BALANCEAMENTO.md).

## Publicar

O workflow em `.github/workflows/pages.yml` instala dependências fixadas, verifica sintaxe, executa testes, prepara `dist/` com o cliente Socket.IO local e publica no GitHub Pages. O servidor Node é publicado separadamente no Render. Veja [docs/PUBLICACAO.md](docs/PUBLICACAO.md).

O Clássico multiplayer já usa servidor autoritativo e lobby com reconexão. Os demais modos de rede ficam para uma próxima etapa; veja [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

## Remaster Meia-noite

A capa, paleta menta/azul/ambar, menus e HUD seguem a mesma identidade da adaptacao Roblox. O acabamento usa atlas gerado, lightmap com oclusao e um passe WebGL opcional, com fallback 2D. Som espacial, tutorial de tres acoes, escala 80-140%, sensibilidade de toque e efeitos opcionais ficam em Configuracoes.

53 testes aprovados; revisao visual em 360x640, 768x1024 e 1920x1080. [Relatorio antes/depois](reports/DESEMPENHO.md) com 30 atores locais. FPS e memoria total em celulares fisicos ainda nao medidos. `qa/benchmark.html` e uma ferramenta de desenvolvimento e nao entra em `dist/`.
