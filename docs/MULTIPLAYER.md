# Clássico multiplayer — versão 1.1

Esta entrega segue a primeira etapa dos planos fornecidos: lobby completo e Clássico com humanos reais. Não mistura modos ainda não validados em rede. Infecção, Caçada, Último sobrevivente, Relâmpago e Personalizado permanecem no solo. Replay, ranking, chat, desafios diários e novas mecânicas da lista de ideias são etapas futuras.

## Sala e sessão

Uma sala usa um código de quatro caracteres do alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`. Os 32 símbolos permitem seleção uniforme por byte; a gerência verifica colisões antes de reservar o código. A sala comporta 2–5 participantes, um procurador e até quatro escondidos, mais dois espectadores. Há no máximo 50 salas por processo. Não há lista pública de salas: todas exigem código ou convite.

O anfitrião começa pronto. Somente ele altera mapa, vagas e papéis, remove participantes, inicia ou cancela a contagem de três segundos. Mudanças de configuração invalidam o pronto dos demais. Um jogador só ocupa uma sala por socket. O servidor valida nomes de 3–16 caracteres, unicidade, papéis e capacidade; o DOM usa `textContent` para nomes.

Estados: `LOBBY → STARTING → PLAYING → ENDED → LOBBY`. Uma saída ou desconexão durante STARTING cancela a contagem. Após o fim, o anfitrião pode preparar outra rodada depois de 30 segundos. Em LOBBY, alguém com desconexão pendente reserva a vaga e bloqueia o início até reconectar, expirar ou ser removido.

A sessão usa um token aleatório de 256 bits. Somente o dono recebe o token, guardado em `sessionStorage`; o servidor mantém seu hash SHA-256 e compara hashes em tempo constante. O token não aparece em convites, lobby público, snapshots, métricas ou logs. Uma sessão ainda conectada não pode ser tomada por outro socket.

O prazo de reconexão é de 30 segundos. Durante esse prazo o personagem permanece parado no mundo e pode ser encontrado; desconectar não concede proteção. O anfitrião é transferido imediatamente ao participante conectado mais antigo, sem passar para espectadores. Se todos caírem, `hostId` fica nulo durante a reserva e a primeira retomada restaura um anfitrião conectado. Essa exceção preserva a reconexão de quem estava sozinho na sala. O anfitrião anterior volta como membro, sem tomar o cargo de volta.

Após expirar a reserva ou sair voluntariamente, o jogador é removido da rodada. A saída definitiva do procurador dá vitória aos escondidos; a de um escondido o elimina. Salas sem participantes são removidas imediatamente, inclusive suas sessões. O teto para coleta de uma sala ociosa é cinco minutos. Tudo fica em memória e se perde quando o processo reinicia.

## Autoridade e percepção

O mesmo `src/core/game.js` roda em Node e no solo. `src/sim/movement.js` concentra os passos de locomoção compartilhados com a predição; não há cópia divergente do motor. O servidor usa acumulador a 60Hz, com limite de recuperação para impedir uma espiral de atraso. Cada três ticks, envia snapshots a 20Hz.

O cliente envia até seis frames de intenção por pacote, normalmente três frames a cada 50ms. Cada frame contém uma sequência monotônica e `{x,y,angle,sprint,crouch,breath,interact,vault,primary,lights,trap,context}`. Não recebe autoridade sobre posições, stamina, duração de passos, alvo de captura ou resultado. Campos desconhecidos, vetores inválidos e saltos de sequência são rejeitados. Cada tick consome no máximo um comando; excesso de comandos não acelera a física. Filas são limitadas a 12 frames, preservando ações pontuais ao descartar movimentos antigos. Input silencioso expira em 250ms.

`server/game-runtime.js` monta cada snapshot por uma whitelist. O jogador recebe seus recursos e ação confirmada. Outras pessoas só aparecem se forem vistas pela perspectiva autorizada ou reveladas pelo instinto. Esconderijos perfeitos continuam bloqueando o instinto; a silhueta dos demais é uma exceção deliberada e temporária da própria habilidade. Não se envia ocupação de móveis, caminhos de IA, memória ou estado completo do motor.

Sons de outras pessoas chegam somente como direção/intensidade, não como coordenadas. Marcas de esconderijos, pegadas, portas e móveis dinâmicos respeitam a observação. Espectadores e capturados seguem a visão do procurador: não existe câmera onisciente nem posição de escondidos fora dessa visão.

O servidor mantém um segundo de posições e aceita contato válido nos últimos 250ms, condicionado à linha de visão e a uma distância atual pequena. Essa compensação usa histórico do próprio servidor, sem aceitar timestamps ou coordenadas declarados pelo cliente. O aviso de 0,8s e a invulnerabilidade entre toques continuam obrigatórios.

## Cliente

`RemoteSession` prediz somente locomoção com o módulo compartilhado. Snapshots descartam frames confirmados (`ackSeq`), restauram o estado autoritativo e reaplicam os pendentes. Correções pequenas são suavizadas por aproximadamente 100ms; esconderijos, vaults, capturas, cargas e habilidades aguardam confirmação do servidor.

Adversários usam um buffer com interpolação pelo menor caminho angular e atraso de 150–300ms, adaptado a lacunas de recebimento. Um adversário removido do snapshot desaparece imediatamente, sem persistir no buffer visual. Não há extrapolação infinita. F3 mostra FPS, RTT, sequências confirmadas e pendentes; não recebe dados secretos para depuração.

No multiplayer, Esc, configurações ou perda de foco sinalizam AFK e neutralizam os comandos. O servidor continua simulando para todos. O solo mantém pausa completa. A confirmação de saída avisa sobre abandonar a rodada. O convite `?join=CODE&server=URL` preenche o formulário; criar/entrar exige a ação da pessoa, e nenhum token acompanha o link.

## Eventos e proteção

O contrato está em `shared/protocol.js`, versão 1. Principais eventos: `lobby:create`, `lobby:join`, `lobby:ready`, `lobby:changeSettings`, `lobby:assignRole`, `lobby:start`, `lobby:cancelStart`, `lobby:kick`, `lobby:leave`, `lobby:playAgain`, `session:resume`, `input:state`, `player:afk`, `net:ping`; respostas incluem `lobby:joined`, `lobby:state`, `snapshot`, `game:start` e `game:end`. As intenções de interação seguem no frame, para não criar uma segunda ordem concorrente de ações.

Criação é limitada a 3/min por socket e IP; entrada, a 10/min por socket e 20/min por IP; input, a 25 pacotes/s. Outros eventos têm janelas próprias ou limite conservador. Doze violações de payload/limite em um minuto desconectam o cliente. O tamanho máximo de mensagem é 16KiB. Buckets expiram e os de socket são descartados na desconexão.

`CORS_ORIGIN` permite a origem do GitHub Pages. `allowRequest` também valida a origem do handshake WebSocket, pois CORS por si só não o restringe. Clientes nativos continuam sujeitos ao protocolo, tokens e limites. `/health` e `/metrics` expõem somente contagens e desempenho agregado.

## Verificação observada

Há 43 testes: os 20 anteriores, integração com Socket.IO real, estados do lobby, tokens, permissões, retomada, filtragem para espectador, rejeição de teleporte/flood, preservação de ações na fila e histórico de contato. Testes de propriedades usam 60 sementes e 600 passos por semente; determinismo e equivalência da locomoção prevista/autoritativa também são verificados.

Teste local adicional: **20 salas × 5 clientes por 60s**, 121.275 snapshots recebidos, ping p95 **16,38ms**, tick do servidor p95 **8,85ms**, zero inputs rejeitados, erros ou ticks descartados. Ao sair, sobraram zero salas. O processo conjunto de servidor e clientes consumiu 58,8% de um núcleo em média; isso não mede CPU exclusiva do servidor nem comprova a meta de 30%. O heap cresceu 36,4MiB durante a carga, o que não equivale a uma prova de ausência de vazamentos. Veja `docs/loadtest.json` e reproduza com `pnpm run loadtest -- --rooms=20 --seconds=60` ou diretamente pelo script.

Também foram conferidos no navegador: criação/entrada por convite em duas abas, papéis, ready, início sincronizado, esconderijo confirmado, pausa AFK e recarga com restauração do personagem no mesmo esconderijo. A renderização em uma aba oculta pode ser limitada pelo navegador; por isso a fila precisa lidar com rajadas sem perder interações.

## Publicação

O frontend permanece no GitHub Pages. O servidor usa um Web Service Node no plano gratuito do Render, em uma única instância, com `CORS_ORIGIN=https://powerplayer02.github.io`, `NODE_VERSION=24`, build `corepack enable && pnpm install --frozen-lockfile && pnpm run build` e start `node server/index.js`. O endereço padrão fica em `network-config.json`; o campo Servidor permite testar outros endpoints sem alterar o código.

O serviço gratuito pode suspender após inatividade e demorar no primeiro acesso. Salas não sobrevivem a uma suspensão/reinício. Referência: [limites do plano gratuito do Render](https://render.com/docs/free). Para escalar horizontalmente serão necessários armazenamento de salas/sessões, roteamento persistente e adaptador de transporte apropriados; esta versão usa um processo.
