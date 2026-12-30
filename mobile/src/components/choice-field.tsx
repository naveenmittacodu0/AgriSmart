import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space, touchTarget, type } from '@/constants/theme';

export type ChoiceOption = { value: string; label: string };

export function ChoiceField({ label, placeholder, value, open, disabled, onToggle, onSelect, options }: {
  label: string; placeholder: string; value: string; open: boolean; disabled: boolean;
  onToggle: () => void; onSelect: (value: string) => void; options: readonly ChoiceOption[];
}) {
  const selected = options.find((option) => option.value === value)?.label ?? placeholder;
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable style={styles.control} accessibilityRole="button" accessibilityLabel={`${label}, ${selected}`}
        accessibilityState={{ expanded: open, disabled }} disabled={disabled} onPress={onToggle}>
        <Text style={styles.label}>{selected} {open ? '▴' : '▾'}</Text>
      </Pressable>
      {open && !disabled && (
        <View style={styles.options} accessibilityRole="radiogroup">
          {options.map((option) => (
            <Pressable key={option.value} style={[styles.control, option.value === value && styles.selected]}
              accessibilityRole="radio" accessibilityState={{ checked: option.value === value }}
              onPress={() => onSelect(option.value)}>
              <Text style={styles.label}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  selected: { backgroundColor: colors.sageTint, borderColor: colors.forest },
  label: { ...type.label, color: colors.ink },
  control: {
    backgroundColor: colors.background, minHeight: touchTarget, padding: space.sm, justifyContent: 'center',
    borderRadius: radius.control, borderWidth: 1, borderColor: colors.outline,
  },
});
