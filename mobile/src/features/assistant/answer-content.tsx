import { Linking, StyleSheet, Text, View } from 'react-native';

import { colors, space, type } from '@/constants/theme';

import { safeAnswerLink } from './markdown';
import type { AnswerBlock, AnswerInline } from './markdown';

export function AnswerContent({ blocks, onLinkError }: { blocks: AnswerBlock[]; onLinkError: () => void }) {
  function renderInline(parts: AnswerInline[]) {
    return parts.map(({ text, bold, href }, index) => (
      <Text key={index} style={[bold && styles.bold, href && styles.link]}
        accessibilityRole={href ? 'link' : undefined} accessibilityLabel={href ? `${text}, ${href}` : undefined}
        onPress={href ? () => {
          const target = safeAnswerLink(href);
          if (target) void Linking.openURL(target).catch(onLinkError);
        } : undefined}>
        {text}
      </Text>
    ));
  }

  return (
    <View accessibilityLiveRegion="polite" style={styles.content}>
      {blocks.map((block, index) => {
        if (block.kind === 'item') {
          return (
            <View key={index} style={styles.item}>
              <Text style={styles.marker}>{block.marker}</Text>
              <Text selectable textBreakStrategy="simple" style={[styles.text, styles.itemText]}>
                {renderInline(block.content)}
              </Text>
            </View>
          );
        }
        if (block.kind === 'tableRow') {
          return (
            <View key={index} style={styles.tableRow}>
              {block.cells.map(({ label, content }, column) => (
                <Text key={column} selectable textBreakStrategy="simple" style={styles.text}>
                  {renderInline(label)}{label.length && content.length ? ': ' : null}{renderInline(content)}
                </Text>
              ))}
            </View>
          );
        }
        const heading = block.kind === 'heading';
        return (
          <Text key={index} selectable textBreakStrategy="simple" accessibilityRole={heading ? 'header' : undefined}
            style={[styles.text, heading && styles.heading]}>
            {renderInline(block.content)}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.sm, minWidth: 0, alignSelf: 'stretch' },
  text: { ...type.body, color: colors.ink, lineHeight: 25 },
  bold: { fontWeight: '700' },
  heading: { fontWeight: '800', color: colors.forest },
  link: { color: colors.forest, textDecorationLine: 'underline' },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xs, minWidth: 0 },
  marker: { ...type.body, color: colors.forest, lineHeight: 25 },
  itemText: { flex: 1, minWidth: 0 },
  tableRow: { borderLeftWidth: 2, borderLeftColor: colors.sage, paddingLeft: space.sm, gap: space.xs, minWidth: 0 },
});
