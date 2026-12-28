import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import type { ComponentRef, PropsWithChildren, RefObject } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, space } from '@/constants/theme';

type ScreenProps = PropsWithChildren<{ resetOnFocus?: boolean; scrollRef?: RefObject<ComponentRef<typeof ScrollView> | null> }>;

export function Screen({ children, resetOnFocus = false, scrollRef }: ScreenProps) {
  const internalScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const scroll = scrollRef ?? internalScroll;

  useFocusEffect(useCallback(() => {
    if (resetOnFocus) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [resetOnFocus, scroll]));

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          overScrollMode="never">
          <View style={styles.content}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: colors.background,
    flex: 1,
  },
  fill: { flex: 1 },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.xl,
  },
  content: {
    gap: space.lg,
    maxWidth: 600,
    width: '100%',
  },
});
