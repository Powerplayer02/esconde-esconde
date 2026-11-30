// Contrato único entre navegador, servidor e testes. Posições nunca são comandos.
export const PROTOCOL_VERSION = 1;
export const C2S = Object.freeze({ CREATE:'lobby:create', JOIN:'lobby:join', LEAVE:'lobby:leave', READY:'lobby:ready', SETTINGS:'lobby:changeSettings', START:'lobby:start', CANCEL:'lobby:cancelStart', KICK:'lobby:kick', ROLE:'lobby:assignRole', AGAIN:'lobby:playAgain', RESUME:'session:resume', INPUT:'input:state', AFK:'player:afk', PING:'net:ping' });
export const S2C = Object.freeze({ JOINED:'lobby:joined', STATE:'lobby:state', ERROR:'lobby:error', KICKED:'lobby:kicked', CLOSED:'lobby:closed', HOST:'host:changed', DISCONNECTED:'player:disconnected', RECONNECTED:'player:reconnected', STARTING:'game:starting', START:'game:start', END:'game:end', SNAPSHOT:'snapshot', RESUME_FAILED:'session:resume-failed' });
export const LIMITS = Object.freeze({ codeLength:4, nameMin:3, nameMax:16, minPlayers:2, maxPlayers:5, maxSpectators:2, maxRooms:50, graceMs:30_000, emptyMs:300_000, countdownMs:3_000, resultMs:30_000, tickHz:60, snapshotHz:20, maxInputFrames:6, maxInputQueue:12, inputExpiryMs:250, historyMs:1_000, lagWindowMs:250 });
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ERR = Object.freeze({ ROOM_NOT_FOUND:'Sala não encontrada.', ROOM_FULL:'A sala está cheia.', ROOM_STARTING:'A partida está começando.', ROOM_IN_PROGRESS:'A partida já começou. Você pode entrar para assistir.', NAME_INVALID:'Use um nome com 3 a 16 caracteres e pelo menos uma letra ou número.', NAME_TAKEN:'Esse nome já está na sala.', NOT_HOST:'Só o anfitrião pode fazer isso.', NOT_IN_LOBBY:'Essa ação só está disponível na sala de espera.', ALREADY_IN_ROOM:'Saia da sala atual antes de entrar em outra.', INVALID_PAYLOAD:'Os dados enviados não são válidos.', RATE_LIMITED:'Muitas ações. Aguarde um pouco.', SESSION_INVALID:'A sessão expirou ou não pôde ser recuperada.', CANNOT_START:'Ainda não é possível começar.', SERVER_FULL:'O servidor está cheio. Tente novamente mais tarde.', TOO_EARLY:'Aguarde o fim da tela de resultados.', PROTOCOL_MISMATCH:'Atualize a página para usar a versão atual do jogo.', UNSUPPORTED_MODE:'Nesta versão, o multiplayer está disponível no Clássico.' });
export const ACTIONS = Object.freeze(['interact','vault','primary','lights','trap','context']);
export function validateCommand(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const allowed = new Set(['x','y','angle','sprint','crouch','breath',...ACTIONS]);
  if (Object.keys(raw).some(k=>!allowed.has(k))) return null;
  if (!Number.isFinite(raw.x)||!Number.isFinite(raw.y)||Math.abs(raw.x)>1||Math.abs(raw.y)>1) return null;
  if (raw.angle!==undefined&&(!Number.isFinite(raw.angle)||Math.abs(raw.angle)>Math.PI*4)) return null;
  if (['sprint','crouch','breath',...ACTIONS].some(k=>raw[k]!==undefined&&typeof raw[k]!=='boolean')) return null;
  const length=Math.max(1,Math.hypot(raw.x,raw.y)),command={x:raw.x/length,y:raw.y/length};
  if(raw.angle!==undefined)command.angle=raw.angle;
  for(const key of ['sprint','crouch','breath',...ACTIONS])command[key]=raw[key]===true;
  return command;
}
export function heldCommand(command={}) { return {x:command.x||0,y:command.y||0,angle:command.angle,sprint:!!command.sprint,crouch:!!command.crouch,breath:!!command.breath}; }
