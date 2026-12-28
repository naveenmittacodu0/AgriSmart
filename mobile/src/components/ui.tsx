import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PropsWithChildren } from 'react';

import { colors, iconSize, radius, space, surface, touchTarget, type } from '@/constants/theme';
import { AppIcon } from './icon';
import type { IconName } from './icon';

export function PageHeading({ title, description }: { title: string; description: string }) {
  return (
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <Text style={styles.body}>{description}</Text>
    </View>
  );
}

export function SectionTitle({ children }: PropsWithChildren) {
  return <Text accessibilityRole="header" style={styles.section}>{children}</Text>;
}

export function IconTile({ icon, accent = false }: { icon: IconName; accent?: boolean }) {
  return (
    <View accessible={false} style={[styles.iconTile, accent && styles.accent]}>
      <AppIcon name={icon} size={iconSize.md} color={accent ? colors.amberInk : colors.forest} />
    </View>
  );
}

export function FeatureRow({
  title, description, status, icon, onPress, highlighted = false,
}: {
  title: string;
  description?: string;
  status?: string;
  icon?: IconName;
  onPress?: () => void;
  highlighted?: boolean;
}) {
  const content = (
    <>
      {icon && <IconTile icon={icon} />}
      <View style={styles.copy}>
        <Text style={styles.label}>{title}</Text>
        {description && <Text style={styles.small}>{description}</Text>}
        {status && <Text style={styles.status}>{status}</Text>}
      </View>
      {onPress && <AppIcon name="next" size={iconSize.sm} color={colors.muted} />}
    </>
  );
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [styles.row, highlighted && styles.highlighted, pressed && styles.pressed]}>
        {content}
      </Pressable>
    );
  }
  return <View style={[styles.row, highlighted && styles.highlighted]}>{content}</View>;
}

export function ActionButton({
  label, accessibilityLabel, icon, onPress, disabled = false, expand = false, primary = false,
}: {
  label: string;
  accessibilityLabel?: string;
  icon?: IconName;
  onPress?: () => void;
  disabled?: boolean;
  expand?: boolean;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button, expand && styles.expand, primary && !disabled && styles.primaryButton,
        disabled && styles.disabled, pressed && styles.pressed,
      ]}>
      {icon && <AppIcon name={icon} size={iconSize.sm} color={primary && !disabled ? colors.surface : colors.muted} />}
      <Text style={[styles.buttonLabel, primary && !disabled && styles.primaryLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heading: { gap: space.xs },
  title: { ...type.display, color: colors.ink },
  section: { ...type.heading, color: colors.ink },
  body: { ...type.body, color: colors.muted, lineHeight: 24 },
  small: { ...type.small, color: colors.muted, lineHeight: 21 },
  label: { ...type.label, color: colors.ink },
  status: { ...type.small, color: colors.muted, fontWeight: '600' },
  iconTile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.control,
    backgroundColor: colors.sageTint,
    height: 42,
    width: 42,
  },
  accent: { backgroundColor: colors.amberTint },
  row: {
    ...surface,
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget,
    padding: space.md,
  },
  highlighted: { borderColor: colors.forest, backgroundColor: colors.sageTint },
  copy: { flex: 1, gap: space.xs },
  button: {
    ...surface,
    alignItems: 'center',
    borderRadius: radius.control,
    flexDirection: 'row',
    gap: space.xs,
    justifyContent: 'center',
    minHeight: touchTarget,
    padding: space.sm,
  },
  expand: { flexGrow: 1, flexBasis: 138 },
  primaryButton: { backgroundColor: colors.forest, borderColor: colors.forest },
  primaryLabel: { color: colors.surface },
  disabled: { backgroundColor: colors.sageTint, borderColor: colors.outline },
  pressed: { opacity: 0.75 },
  buttonLabel: { ...type.label, flexShrink: 1, color: colors.ink, textAlign: 'center' },
});
