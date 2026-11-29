# Esconde-Esconde

Um jogo completo de esconde-esconde para navegador, em português, com visão de cima, mapas desenhados em Canvas 2D, seis modos e bots. O projeto ocupa esta pasta independente e não utiliza arquivos dos outros jogos do workspace.

**Jogar online:** https://powerplayer02.github.io/esconde-esconde/

## Jogar no computador

No Windows, execute `iniciar.bat`. Ou, com Node.js 20 ou superior instalado:

```sh
node tools/serve.mjs
```

Abra **http://localhost:4173**. O jogo não exige instalação de pacotes. Se seu Node inclui npm, `npm start` é equivalente. Outra opção é `python -m http.server 4173 --bind 127.0.0.1`.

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

O jogador ocupa uma das vagas; o restante é controlado por bots. Em Último sobrevivente, o papel é sorteado. O tutorial congela a preparação até você terminar os cinco passos ou escolher pular; depois inicia uma contagem de 5s.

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

Use o mouse para orientar o personagem; sem mouse, a direção do movimento orienta a visão. No celular, use o direcional e os botões de toque. As três habilidades também são botões clicáveis. A entrada/saída de esconderijos leva tempo; mover-se cancela tarefas e outras interações, mas a saída de um esconderijo precisa terminar.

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

O loop usa acumulador a 60Hz e limita saltos de tempo a 250ms. O desenho é independente da simulação, usa mapa pré-renderizado e limita a resolução a DPR 2. Uma aba que perde visibilidade pausa a partida. O alvo é 60 FPS; o resultado depende do dispositivo e não equivale a uma garantia em todo hardware.

## Verificar

```sh
node --test tests/game.test.js
node tools/playtest.mjs 60
```

`npm test` e `npm run playtest` também funcionam quando npm estiver disponível. Os testes verificam regras, conectividade dos mapas, percepção e encerramento dos seis modos. As simulações usam sementes fixas e produzem `playtest-results.json` (ignorado pelo Git). O relatório observado e suas limitações estão em [docs/BALANCEAMENTO.md](docs/BALANCEAMENTO.md).

## Publicar

O workflow em `.github/workflows/pages.yml` executa os testes, empacota apenas `index.html`, CSS, `src`, `maps` e `assets`, e publica no GitHub Pages. Não há build ou dependências de execução. Veja [docs/PUBLICACAO.md](docs/PUBLICACAO.md).

Multiplayer online é uma fase futura e não está implementado. A interface de comandos/snapshots está pronta para receber um adaptador com servidor autoritativo; veja [docs/ARQUITETURA.md](docs/ARQUITETURA.md).
