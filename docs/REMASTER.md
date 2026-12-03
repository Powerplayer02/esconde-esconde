# Remaster Meia-noite - Web

Direcao escolhida: infantil sombrio. Madeira de brinquedo, corredores azul-escuro, luz ambar e detalhes menta. A alternativa realista exigiria novas malhas/texturas; formas low-poly foram incorporadas para controlar custo no celular.

## Sistema visual

Paleta: primaria #ACE8CF, perigo #FFAD94, fundo #0B1722, superficie #172C38, texto #F0F5ED, secundario #B5C9C5. Fonte de sistema sem serifa; tamanhos 32/24/16/14, espacos em multiplos de 4/8, cantos 10, botoes principais de pelo menos 48px. Tokens em `src/ui/theme.js` e acabamento em `src/ui/remaster.css`.

## Mudancas

- Capa original compartilhada com a adaptacao Roblox; ilustracao promocional, nao screenshot de gameplay.
- Atlas Canvas2D de moveis/personagens, lightmap com oclusao e um passe WebGL opcional para bloom, vinheta e grao. Fallback Canvas2D quando indisponivel ou desligado.
- Pool limitado de efeitos, som espacial com HRTF e drone sintetizado com tensao.
- HUD com ruido 1-10, barras de recursos e recargas legiveis. Menu e botoes reorganizados para 360px.
- Tutorial de tres acoes pulavel; escala 80-140%, reducao de movimento, daltonismo, legendas, sensibilidade do direcional e remapeamento conservado.

## Verificacao

53 testes aprovados, sintaxe de 33 modulos e build estatico. Conferidos inicio, partida, esconder por toque, pausa e configuracoes em 360x640, 768x1024 e 1920x1080; console sem erros nessas acoes. Corrigidos corte de imagem e habilidades fora da tela.

[Desempenho antes/depois](../reports/DESEMPENHO.md): 18 cenarios com um jogador e 29 bots locais. A ferramenta `qa/benchmark.html?cpu` mede CPU; `?baseline&cpu` compara com a copia anterior de `src` em `qa/baseline/src` (ignorada no Git, versao c4699ac). A ferramenta nao entra em dist.

FPS em celulares fisicos, memoria total, tempo de GPU, draw calls completos, 30 conexoes reais e playtest com cinco pessoas externas continuam sem verificacao. Nao interpretar um envio rapido de comandos Canvas/WebGL como garantia de 60 FPS.

[Versao publicada](https://powerplayer02.github.io/esconde-esconde/). Relatorio completo do Roblox e screenshots ficam na pasta separada `esconde-esconde-roblox/REMASTER.md` do workspace.
