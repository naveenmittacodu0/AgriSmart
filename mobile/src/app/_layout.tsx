import { Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/icon';
import { colors, iconSize, touchTarget } from '@/constants/theme';
import { WeatherProvider } from '@/features/weather/provider';
import { LanguageProvider, useLanguage } from '@/i18n/language';

const tabs = [
  { route: 'index', label: 'home' },
  { route: 'crops', label: 'crops' },
  { route: 'scan', label: 'scan' },
  { route: 'assistant', label: 'assistant' },
  { route: 'profile', label: 'profile' },
] as const;

function LocalizedTabs() {
  const { t } = useLanguage();
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const labelSize = width < 360 ? 10 : 11;
  const labelScale = Math.min(fontScale, 1.7);

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarActiveTintColor: colors.forest,
        tabBarInactiveTintColor: colors.muted,
        tabBarHideOnKeyboard: true,
        tabBarLabelPosition: 'below-icon',
        tabBarStyle: [
          styles.bar,
          { height: insets.bottom + iconSize.md + Math.ceil(labelSize * labelScale * 3) + 12 },
        ],
        tabBarItemStyle: styles.tab,
      }}>
      {tabs.map(({ route, label }) => (
        <Tabs.Screen
          key={route}
          name={route}
          options={{
            title: t(label),
            tabBarAccessibilityLabel: t(label),
            tabBarIcon: ({ focused }) => (
              <AppIcon name={label} color={focused ? colors.forest : colors.muted} size={iconSize.md} />
            ),
            tabBarLabel: ({ color, focused }) => (
              <Text
                maxFontSizeMultiplier={1.7}
                style={[styles.label, { color, fontSize: labelSize }, focused && styles.selected]}>
                {t(label)}
              </Text>
            ),
          }}
        />
      ))}
      <Tabs.Screen name="crop-recommendation" options={{ href: null, title: t('cropRecommendation') }} />
      <Tabs.Screen name="weather" options={{ href: null, title: t('weatherAdvisory') }} />
      <Tabs.Screen name="soil-advisory" options={{ href: null, title: t('fieldSoilTitle') }} />
      <Tabs.Screen name="irrigation-advisory" options={{ href: null, title: t('irrigation') }} />
    </Tabs>
  );
}

export default function RootLayout() {
  return (
    <LanguageProvider>
      <StatusBar style="dark" />
      <WeatherProvider>
        <LocalizedTabs />
      </WeatherProvider>
    </LanguageProvider>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.surface, borderTopColor: colors.outline },
  tab: { minHeight: touchTarget },
  label: { textAlign: 'center', flexShrink: 1, paddingHorizontal: 2, fontWeight: '600' },
  selected: { fontWeight: '800' },
});
