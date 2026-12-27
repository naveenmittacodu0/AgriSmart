export const colors = {
  background: '#F7F6EF',
  surface: '#FFFFFF',
  ink: '#18332A',
  muted: '#4F6257',
  forest: '#166534',
  deepForest: '#143E2A',
  sage: '#84A98C',
  sageTint: '#E8F0E5',
  outline: '#DBE4D8',
  amber: '#E9B44C',
  amberTint: '#FFF2D6',
  amberInk: '#704A15',
  danger: '#9D332D',
  dangerTint: '#FCEBE7',
} as const;

export const space = { xs: 6, sm: 10, md: 16, lg: 24, xl: 32 } as const;
export const radius = { control: 12, card: 18, hero: 24, pill: 999 } as const;
export const iconSize = { sm: 17, md: 22, lg: 30 } as const;
export const touchTarget = 48;

export const type = {
  display: { fontSize: 31, fontWeight: '800', letterSpacing: -0.6 },
  heading: { fontSize: 21, fontWeight: '800' },
  label: { fontSize: 15, fontWeight: '700' },
  body: { fontSize: 16 },
  small: { fontSize: 14 },
} as const;

export const surface = {
  backgroundColor: colors.surface,
  borderColor: colors.outline,
  borderRadius: radius.card,
  borderWidth: 1,
} as const;

export const shadow = {
  shadowColor: colors.deepForest,
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.08,
  shadowRadius: 5,
  elevation: 1,
} as const;
