# Desempenho local da versao web

Browser desktop, viewport 782 x 893, DPR 1; 1 jogador e 29 bots, 150 passos por caso e 30 descartados. Medicao de CPU sincronica; FPS/frame p95 indisponiveis porque o navegador automatizado limita requestAnimationFrame em segundo plano. Nao valida GPU ou celulares fisicos.

| Mapa/modo | Simulacao p95 antes/depois (ms) | Envio de render p95 antes/depois (ms) |
|---|---:|---:|
| house/classic | 1.50 / 1.50 | 0.70 / 0.50 |
| house/infection | 1.30 / 1.40 | 0.60 / 0.70 |
| house/hunt | 1.20 / 1.30 | 0.70 / 0.70 |
| house/last | 1.20 / 1.50 | 0.60 / 0.60 |
| house/lightning | 1.30 / 1.20 | 0.80 / 0.50 |
| house/custom | 1.60 / 1.60 | 0.70 / 0.60 |
| school/classic | 1.50 / 1.60 | 0.80 / 0.80 |
| school/infection | 1.30 / 1.40 | 0.70 / 0.70 |
| school/hunt | 1.00 / 1.10 | 0.70 / 0.60 |
| school/last | 1.30 / 1.30 | 0.70 / 0.60 |
| school/lightning | 1.30 / 1.10 | 0.80 / 0.40 |
| school/custom | 1.20 / 1.20 | 0.50 / 0.40 |
| warehouse/classic | 1.20 / 1.40 | 0.60 / 0.50 |
| warehouse/infection | 1.10 / 1.20 | 0.60 / 0.50 |
| warehouse/hunt | 0.90 / 1.00 | 0.70 / 0.50 |
| warehouse/last | 1.20 / 1.10 | 0.70 / 0.50 |
| warehouse/lightning | 1.20 / 1.20 | 0.70 / 0.50 |
| warehouse/custom | 1.10 / 1.20 | 0.50 / 0.50 |

O acabamento usa um passe WebGL. Draw calls completos do Canvas2D, tempo de GPU, FPS e frame p95: N/D. Heap JS nos JSONs e somente uma amostra do heap, nao memoria total do jogo.
O passe opcional e o atlas mantiveram o custo de envio baixo neste ensaio. Repetir em aparelhos fisicos antes de afirmar 60 FPS mobile.
