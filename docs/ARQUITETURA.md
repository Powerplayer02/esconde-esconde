# Arquitetura e extensão

`Game` contém toda a simulação e não acessa DOM, Canvas, áudio ou rede. Recebe comandos com direção, corrida e ações; atualiza atores, mapa e regras; emite eventos de domínio. Assim, os mesmos módulos rodam nos testes do Node e no navegador. Uma fonte pseudoaleatória com semente torna as partidas reproduzíveis.

`main.js` controla o acumulador de passos de 1/60s, o ciclo de telas e a tradução dos eventos para áudio e legendas. `Input` converte teclado, mouse, toque e remapeamento no mesmo formato de comando. O desenho não altera a simulação.

`LocalSession` é a fronteira para uma futura sessão remota: `sendCommand(playerId, command)`, `tick(dt)`, `snapshot()` e `close()`. Na fase 2, um servidor Node.js deve executar `Game` em 60Hz, validar frequência/ações, atribuir IDs, sincronizar ticks e emitir snapshots filtrados pela percepção do receptor. Socket.io será somente transporte; o cliente não decidirá capturas, posições, stamina ou resultados. Não há servidor nem multiplayer implementados nesta entrega.

## Percepção dos bots

O procurador recebe observações por cone/visão periférica e linha de visão, ou uma estimativa de ruído com erro dependente da dificuldade/distância. A memória mantém coordenadas percebidas e tempo de expiração, sem referência ao alvo. O instinto é a única revelação deliberada através de paredes, por 2s em um raio de 8 tiles, respeitando esconderijos perfeitos.

Patrulhas usam POIs públicos. Decidir revistar considera proximidade, marcas públicas e pistas, nunca `occupants`. A lista de ocupantes só é consultada para avisar da revista e resolver a interação. Escondidos reagem a procuradores visíveis e aos avisos de revista; a reação do bot tem atraso. A equipe conhece a ordem e o local das estações de objetivos. A* consulta apenas células e bloqueios físicos.

## Mapas e renderização

Os JSON têm grade retangular em linhas de dígitos: `0` piso, `1` parede e `2` obstáculo baixo. Metadados posicionam esconderijos, portas, móveis, tarefas, spawns e patrulhas. `tools/create-maps.mjs` regenera os três arquivos a partir da fonte editorial; edite os JSON diretamente para novas fases ou altere o gerador para mudanças reproduzíveis.

Móveis de esconderijo não têm colisão própria para permitir interação em todas as direções. Paredes, portas trancadas, móveis empurrados e obstáculos baixos têm colisão. Um vault só atravessa tiles baixos; não atravessa paredes ou portas. Os tipos perfeitos têm isolamento térmico completo para o instinto; os demais emitem silhueta com essa habilidade.

O piso/arquitetura é pré-renderizado; personagens e objetos interativos são desenhados a cada frame. O cone usa raios incrementais interrompidos por paredes/portas. A névoa é um Canvas auxiliar reutilizado. F3 ativa hitboxes, raios de ruído e trajetórias/estados da IA.

## Dados locais e acessibilidade

A chave `esconde-esconde-v1` do localStorage guarda XP, vitórias, tutorial, visual, preset e preferências. Não há telemetria, login, monetização ou envio de dados da partida. Limpar os dados do site reinicia a progressão. A gravação é tolerante a bloqueios do armazenamento.

Os diálogos usam `<dialog>` com foco nativo. Os controles têm rótulos acessíveis, opções selecionadas expõem `aria-pressed`, e legendas usam região de status. Os atalhos são remapeáveis, preservando Esc/Enter/F3. O modo de daltonismo adiciona E/P e padrões às barras. Reduzir efeitos desativa tremor e partículas ambientes. Ainda se trata de um jogo visual; a navegação do menu por leitor de tela não substitui a percepção visual do mapa.
