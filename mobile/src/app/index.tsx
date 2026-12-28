import { router } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { AppIcon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { StatusCard } from '@/components/status-card';
import { ActionButton, FeatureRow, IconTile, SectionTitle } from '@/components/ui';
import { services } from '@/constants/services';
import { colors, iconSize, radius, shadow, space, surface, type } from '@/constants/theme';
import { languageOptions, useLanguage } from '@/i18n/language';

const cropLink = (service: 'fertilizer' | 'irrigation' | 'yield') =>
  () => router.navigate({ pathname: '/crops', params: { service } });

const shortcuts = [
  { ...services.crop, open: () => router.navigate('/crop-recommendation') },
  { label: 'scanTitle', icon: 'scan', open: () => router.navigate('/scan') },
  { ...services.fertilizer, open: cropLink('fertilizer') },
  { ...services.irrigation, open: cropLink('irrigation') },
  { ...services.yield, open: cropLink('yield') },
  { label: 'assistantTitle', icon: 'assistant', open: () => router.navigate('/assistant') },
] as const;

export default function Dashboard() {
  const { t, language } = useLanguage();
  const { width, fontScale } = useWindowDimensions();
  const twoColumns = width >= 350 && fontScale <= 1.3;
  const languageLabel = languageOptions.find(({ code }) => code === language)?.label ?? 'English';

  return (
    <Screen>
      <View style={styles.masthead}>
        <View style={styles.brand}>
          <View style={styles.brandMark}><AppIcon name="crops" color={colors.surface} size={24} /></View>
          <Text style={styles.brandName}>AgriSmart</Text>
        </View>
        <ActionButton
          icon="globe"
          label={languageLabel}
          accessibilityLabel={`${t('language')}, ${languageLabel}`}
          onPress={() => router.navigate({ pathname: '/profile', params: { section: 'language' } })}
        />
      </View>

      <View style={styles.hero}>
        <Image
          accessible
          accessibilityLabel={t('farmPhoto')}
          resizeMode="cover"
          source={require('@/assets/images/rice-terraces.jpg')}
          style={styles.photo}
        />
        <View style={styles.heroCopy}>
          <Text accessibilityRole="header" style={styles.greeting}>{t('hello')}</Text>
          <Text style={styles.heroDescription}>{t('homeIntro')}</Text>
        </View>
      </View>

      <StatusCard title={t('weather')} description={t('weatherUnavailable')} icon="weather" />

      <View style={styles.section}>
        <SectionTitle>{t('tools')}</SectionTitle>
        <View style={styles.grid}>
          {shortcuts.map(({ label, icon, open }, index) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              onPress={open}
              style={({ pressed }) => [styles.shortcut, twoColumns && styles.half, pressed && styles.pressed]}>
              <View style={styles.shortcutTop}>
                <IconTile icon={icon} accent={index === 1 || index === 4} />
                <AppIcon name="open" color={colors.muted} size={iconSize.sm} />
              </View>
              <Text style={styles.shortcutLabel}>{t(label)}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <SectionTitle>{t('records')}</SectionTitle>
        <FeatureRow icon="history" title={t('history')} status={t('pending')}
          onPress={() => router.navigate({ pathname: '/profile', params: { section: 'history' } })} />
        <FeatureRow icon="file" title={t('reports')} status={t('pending')}
          onPress={() => router.navigate({ pathname: '/profile', params: { section: 'reports' } })} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  masthead: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' },
  brand: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  brandMark: {
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.forest,
    height: 44, width: 44, borderRadius: radius.control,
  },
  brandName: { ...type.heading, color: colors.ink },
  hero: { ...shadow, backgroundColor: colors.deepForest, borderRadius: radius.hero, overflow: 'hidden' },
  photo: { width: '100%', height: 156, backgroundColor: colors.sage },
  heroCopy: { padding: space.lg, paddingTop: space.md, gap: space.xs },
  greeting: { ...type.display, color: colors.surface },
  heroDescription: { ...type.body, color: colors.sageTint, lineHeight: 24 },
  section: { gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.sm },
  shortcut: { ...surface, ...shadow, width: '100%', padding: space.md, gap: space.sm },
  half: { width: '48.5%' },
  shortcutTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.xs },
  shortcutLabel: { ...type.label, color: colors.ink },
  pressed: { backgroundColor: colors.sageTint },
});
