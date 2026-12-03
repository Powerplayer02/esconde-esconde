// Mesmos tokens de ReplicatedStorage/UI/Theme no Roblox.
export const THEME = Object.freeze({
  colors: { primary: '#ACE8CF', danger: '#FFAD94', background: '#0B1722', surface: '#172C38', text: '#F0F5ED', muted: '#B5C9C5', success: '#A9E8B4', warning: '#F2CA83', line: '#36505A' },
  icons: { hider: '◇', seeker: '◎', primary: '◌', lights: '☼', trap: '⋈', breath: '≋', sprint: 'ϟ', crouch: '⌄', interact: '◇', vault: '⌁', context: '▣' },
  type: { title: 32, section: 24, body: 16, caption: 14 },
  gap: 8, corner: 10, target: 48,
  maps: { house: { warm: '#F2CA83', cool: '#83BCD7', tint: [1.02, 1, .96] }, school: { warm: '#AEDDD9', cool: '#83BBDD', tint: [.97, 1.02, 1.03] }, warehouse: { warm: '#EDA76C', cool: '#9BB1CD', tint: [1.03, .99, .96] } },
});
export function applyTheme() {
  const names = { primary: 'mint', danger: 'coral', background: 'background', surface: 'surface', text: 'ink', muted: 'muted', success: 'success', warning: 'warning', line: 'line' };
  for (const [key, value] of Object.entries(THEME.colors)) document.documentElement.style.setProperty(`--${names[key]}`, value);
}
