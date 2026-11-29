// Valores em segundos e pixels. Custos e limites preservam o contra-jogo.
export const BALANCE = Object.freeze({
  step: 1 / 60, tile: 40, radius: 11,
  hiderSpeed: 112, seekerSpeed: 117.6, // Vantagem de 5% exige planejar uma rota de fuga.
  sprintMultiplier: 1.45, seekerSprintMultiplier: 1.5, crouchMultiplier: 0.55,
  stamina: 100, sprintDrain: 22, seekerDrain: 30, staminaRegen: 14, regenDelay: 0.8,
  exhaustionDuration: 3, seekerSprintDuration: 3, seekerSprintCooldown: 8,
  breath: 100, breathDrain: 25, breathRegen: 18, gaspDuration: 2,
  fearRise: 19, fearFall: 12, fearHiddenFall: 5,
  visionAngle: 70 * Math.PI / 180, flashlightAngle: 100 * Math.PI / 180,
  visionRange: 9, flashlightRange: 13, peripheralRange: 2,
  searchTime: 1.2, emptySearchPenalty: 1, hideSearchCooldown: 5,
  markedUses: 3, captureHits: 2, invulnerability: 1.5,
  reactionWindow: 0.8, tagRange: 29, // Um aviso visível e sonoro precede cada toque.
  instinctCooldown: 45, instinctRange: 8, instinctDuration: 2,
  footprintDuration: 6, noiseDuration: 2.5,
  distractionCooldown: 12, distractionCharges: 3,
  lightsCooldown: 25, blackoutDuration: 10,
  trapCooldown: 18, trapCharges: 2, stunDuration: 1.5,
  breakDoorTime: 2.5, lockDoorTime: 0.9, pushTime: 0.65, blockDuration: 8,
  vaultCooldown: 2, objectiveTime: 8, // Exposição suficiente para o ruído de uma tarefa ter consequência.
  classicHideTime: 30, classicDuration: 240, lightningDuration: 90,
  lastSelectionTime: 8, lastDuration: 120,
  maxFrameTime: 0.25,
});

export const HIDE_TYPES = Object.freeze({
  wardrobe: { name: 'Armário', enter: 0.8, exit: 0.6, noise: 0.16, heat: 0.4, perfect: true },
  bed: { name: 'Cama', enter: 1, exit: 0.7, noise: 0.22, heat: 0.55 },
  bush: { name: 'Arbusto', enter: 0.4, exit: 0.4, noise: 0.28, heat: 0.8 },
  crate: { name: 'Caixote', enter: 0.7, exit: 0.6, noise: 0.2, heat: 0.5 },
  table: { name: 'Mesa', enter: 0.5, exit: 0.5, noise: 0.3, heat: 0.9 },
  pipe: { name: 'Tubulação', enter: 1.2, exit: 0.9, noise: 0.12, heat: 0.25, perfect: true },
});

export const DIFFICULTIES = Object.freeze({
  easy: { name: 'Fácil', reaction: 1.25, noiseError: 115, searchChance: 0.35, ability: 0.35 },
  normal: { name: 'Normal', reaction: 0.85, noiseError: 75, searchChance: 0.65, ability: 0.65 },
  hard: { name: 'Difícil', reaction: 0.55, noiseError: 40, searchChance: 0.9, ability: 0.9 },
});

export const MODES = Object.freeze({
  classic: { name: 'Clássico', icon: '◈', label: 'O ritual original', description: '30 segundos para se esconder. Sobreviva à busca até 4 minutos de rodada. O procurador vence ao pegar todos.', duration: 240, preparation: 30, hits: 2 },
  infection: { name: 'Infecção', icon: '✣', label: 'Ninguém está a salvo', description: 'Quem é pego se torna procurador. Escondidos pontuam por sobrevivência e vencem se alguém resistir por 3 minutos.', duration: 180, preparation: 15, hits: 2 },
  hunt: { name: 'Caçada', icon: '⌘', label: 'Um plano de fuga', description: '90 segundos para religar o gerador, buscar a chave e abrir o portão, nesta ordem. O barulho das tarefas atrai a busca.', duration: 90, preparation: 15, hits: 2 },
  last: { name: 'Último sobrevivente', icon: '♜', label: 'Cada segundo conta', description: 'Todos começam escondidos. Após 8 segundos, um procurador é sorteado. O último escondido vence; empates usam o maior tempo sobrevivido.', duration: 120, preparation: 8, hits: 1 },
  lightning: { name: 'Relâmpago', icon: 'ϟ', label: 'Pense rápido', description: '90 segundos, arena compacta, um toque e recargas 35% menores. Escondidos vencem se o tempo terminar.', duration: 90, preparation: 10, hits: 1 },
  custom: { name: 'Personalizado', icon: '⚙', label: 'Suas próprias regras', description: 'Ajuste procuradores, velocidade, stamina, duração, esconderijos e habilidades. Seu preset fica salvo neste navegador.', duration: 180, preparation: 15, hits: 2 },
});

// Menos participantes nos modos curtos mantém possível encontrar todos a tempo.
export const MODE_BOTS = Object.freeze({ classic: 2, infection: 5, hunt: 2, last: 5, lightning: 2, custom: 5 });
export const DEFAULT_CUSTOM = Object.freeze({ seekers: 1, speed: 100, stamina: 100, duration: 180, hideouts: 16, abilities: true });
