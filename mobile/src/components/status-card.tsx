import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '@/constants/theme';

type StatusCardProps = {
  active: boolean;
  description: string;
  title: string;
};

export function StatusCard({ active, description, title }: StatusCardProps) {
  return (
    <View style={styles.card}>
      <View style={[styles.dot, active && styles.activeDot]} />
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'flex-start',
    backgroundColor: colors.surface,
    borderColor: colors.outline,
    borderRadius: radius.card,
    borderWidth: 1,
    flexDirection: 'row',
    gap: space.sm,
    padding: space.md,
  },
  dot: {
    borderColor: colors.muted,
    borderRadius: 5,
    borderWidth: 1.5,
    height: 10,
    marginTop: 5,
    width: 10,
  },
  activeDot: {
    backgroundColor: colors.forest,
    borderColor: colors.forest,
  },
  copy: {
    flex: 1,
    gap: space.xs,
  },
  title: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  description: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
});
