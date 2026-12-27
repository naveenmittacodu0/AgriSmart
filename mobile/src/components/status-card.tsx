import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { colors, space, surface, type } from '@/constants/theme';
import { IconTile } from './ui';
import type { IconName } from './icon';

export function StatusCard({
  title, description, icon, tone = 'neutral',
}: {
  title: string;
  description?: string;
  icon: IconName;
  tone?: 'neutral' | 'warning' | 'error' | 'loading';
}) {
  const color = tone === 'error' ? colors.danger : colors.ink;
  return (
    <View
      accessibilityLiveRegion={tone === 'error' ? 'polite' : undefined}
      accessibilityState={{ busy: tone === 'loading' }}
      style={[styles.card, tone === 'warning' && styles.warning, tone === 'error' && styles.error]}>
      {tone === 'loading'
        ? <ActivityIndicator color={colors.forest} />
        : <IconTile icon={icon} accent={tone === 'warning'} />}
      <View style={styles.copy}>
        <Text style={[styles.title, { color }]}>{title}</Text>
        {description && <Text style={styles.description}>{description}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    ...surface,
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.sm,
    padding: space.md,
  },
  warning: { backgroundColor: colors.amberTint, borderColor: colors.amber },
  error: { backgroundColor: colors.dangerTint, borderColor: colors.danger },
  copy: { flex: 1, gap: space.xs },
  title: { ...type.label },
  description: { ...type.small, color: colors.muted, lineHeight: 21 },
});
