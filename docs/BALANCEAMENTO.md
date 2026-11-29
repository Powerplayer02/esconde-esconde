# Balanceamento e playtest

A fonte de verdade é `src/config/balance.js`. Alterar um valor ali afeta a simulação e as recargas da interface. Os números abaixo são do preset padrão; Personalizado pode alterar velocidade, stamina, duração, esconderijos e habilidades.

| Parâmetro | Escondido | Procurador | Motivo / contra-jogo |
| --- | --- | --- | --- |
| Velocidade base | 112 px/s (100%) | 117,6 px/s (105%) | O procurador alcança em linha reta; o escondido precisa de rota, silêncio e recursos. |
| Corrida | 145% da base | 150% da base, por 3s | A corrida deixa som e pegadas. A do procurador recarrega 8s depois da janela. |
| Agachado | 55% | — | Troca mobilidade por silêncio e ausência de pegadas. |
| Stamina | 100, drena 22/s | 100, drena 30/s | Ninguém corre para sempre. Recupera 14/s após 0,8s sem correr. |
| Exaustão | Tontura e passos audíveis por 3s | Corrida bloqueada por 3s | Impede gastar toda a barra sem consequência. |
| Captura exposta | 2 toques | Alcance de 29 px | Cada toque exige aviso contínuo de 0,8s. Um toque nos modos rápidos. |
| Após um toque | 1,5s de proteção, impulso e 22% de velocidade extra | Recuperação de 0,35s | Janela para quebrar visão e reagir. |
| Visão | Ambiente próximo | 70° / 9 tiles | Paredes e portas interrompem a visão. Periferia de 2 tiles detecta movimento. |
| Lanterna | Denuncia o procurador até 15 tiles com linha de visão | 100° / 13 tiles | Ganho de informação com maior exposição. |
| Revista | Aviso permite começar a saída | 1,2s + 1s se vazio | Custa tempo e dá oportunidade de reação. |
| Esconderijo revistado | Bloqueado por 5s | Bloqueado por 5s | Evita o ciclo de sair e reentrar no mesmo móvel durante a penalidade. |
| Instinto | Armários e tubulações bloqueiam | 8 tiles, 2s, recarga 45s | Não cobre o mapa inteiro e não captura automaticamente. |
| Pegadas | Desaparecem em 6s | Exigem proximidade e visão | Agachar quebra a trilha. |
| Distração | 3 cargas, recarga 12s | Só direção/estimativa do som | O lançamento para nas paredes e não identifica a posição real do escondido. |
| Luzes | Setor apagado por 10s, recarga 25s | Lanterna contorna a escuridão | Afeta somente um quarto do mapa. |
| Armadilhas | 2 cargas, recarga 18s, vida 45s | Atordoamento de 1,5s | Não causam captura/dano e exigem que o procurador passe por elas. |
| Porta | Trancar leva 0,9s | Arrombar leva 2,5s | Trancar denuncia por ruído; existem rotas alternativas. |
| Móvel | Empurrar leva 0,65s, bloqueio de 8s | Pode contornar | O bloqueio também impede o próprio escondido. |
| Vault | Custa 12 de stamina, recarga 2s | Também transpõe obstáculos baixos | Nunca atravessa parede ou porta. |
| Fôlego | 100, drena 25/s, recupera 18/s | Pode ouvir respiração e ofegância | Quatro segundos de silêncio, depois 2s de ruído alto se esgotar. |
| Medo | Sobe com ameaça/olhar, cai escondido ou afastado | Coração pode denunciar | A aproximação não revela automaticamente um esconderijo. |
| Objetivo | 8s, ruído a cada 2s | Pode investigar e patrulhar estações públicas | Uma pessoa interage por vez; andar cancela e o progresso feito permanece. |

No Relâmpago, as recargas das habilidades são multiplicadas por 0,65. Os mapas normais têm 24 esconderijos em seis regiões; a arena curta recorta uma faixa conectada com pelo menos oito, tornando a busca completa viável em 90s. As cargas e a limitação de informação continuam valendo.

## Método de simulação

Execute `node tools/playtest.mjs 60`. São 60 sementes por cenário (1000 a 1059), com todos os participantes controlados por bots em dificuldade Normal. O bot que ocupa a vaga humana recebe comandos pela mesma interface; ambos os lados usam os mesmos parâmetros de dificuldade. Os modos usam suas quantidades padrão: um procurador e dois escondidos nos três cenários abaixo.

O script usa passos de 1/30s para acelerar a simulação, enquanto o jogo real usa 1/60s. Não há desenho, entrada humana nem áudio nesse teste. A simulação mede as regras e políticas dos bots; não certifica igualdade de habilidade humana ou equilíbrio em todas as combinações de mapa, modo e preset. A aleatoriedade é reproduzível por semente.

## Três cenários e evidência

Os resultados finais estão também em `docs/playtest.json`. O conjunto aproxima a meta de 50% para cada equipe; a tabela preserva a diferença entre cenários, sem transformar a média em garantia para cada partida.

| Cenário | Vitórias dos escondidos | Vitórias do procurador | Leitura |
| --- | --- | --- | --- |
| Clássico / Casa / Normal | 21/60 (35%) | 39/60 (65%) | Procurador tem mais tempo; silêncio e mudança de região precisam compensar a velocidade. Este cenário ainda favorece a busca. |
| Relâmpago / Escola / Normal | 34/60 (56,7%) | 26/60 (43,3%) | Um toque favorece o procurador; recargas menores e saídas de arbustos dão fugas aos escondidos. |
| Caçada / Armazém / Normal | 35/60 (58,3%) | 25/60 (41,7%) | Permanecer na estação progride a vitória, mas emite ruído recorrente. Patrulhar a estação é informação pública legítima. |

**Conjunto: 90 vitórias para cada equipe em 180 partidas (50% / 50%).** Tempos médios de rodada, na mesma ordem: 191s, 74s e 69s. A dispersão por cenário importa: a Casa no Clássico não atingiu 50% isoladamente. O resultado agregado não deve ser usado para esconder essa diferença ou afirmar que todos os presets estão igualmente equilibrados.

Não existe invulnerabilidade permanente: esconderijos podem ser revistados, luzes têm lanterna como resposta, armadilhas têm cargas e corrida tem exaustão. O ruído ouvido gera uma posição aproximada com erro; o estado secreto de ocupação não decide a busca. A janela de 0,8s para toques e o aviso de revista são cobertos por testes.

Para um ajuste futuro, use outra faixa de sementes e sessões humanas com papéis alternados. O Clássico ainda deve ser observado separadamente: a média do conjunto não elimina uma vantagem localizada. Não se afirma taxa universal de 50%.
