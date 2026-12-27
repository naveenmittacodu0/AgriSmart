import { Image, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { StatusCard } from '@/components/status-card';
import { apiConfiguration } from '@/config/api';
import { colors, radius, space } from '@/constants/theme';

const apiMessages = {
  configured: 'The API URL is set for future backend features.',
  missing: 'Set the API URL in the mobile environment when you connect the backend.',
  invalid: 'Enter a valid HTTP or HTTPS backend URL in the mobile environment.',
} as const;

export default function WelcomeScreen() {
  return (
    <Screen>
      <View style={styles.brand}>
        <View accessible={false} style={styles.mark}>
          <View style={styles.leafLeft} />
          <View style={styles.leafRight} />
        </View>
        <Text style={styles.brandName}>AgriSmart</Text>
      </View>

      <Image
        accessibilityLabel="Green rice terraces framed by leaves"
        accessible
        resizeMode="cover"
        source={require('@/assets/images/rice-terraces.jpg')}
        style={styles.hero}
      />

      <View style={styles.welcome}>
        <Text accessibilityRole="header" style={styles.title}>
          Smarter care for your crops
        </Text>
        <Text style={styles.description}>
          Welcome to AgriSmart. Crop recommendations and plant disease checks will be available here.
        </Text>
      </View>

      <StatusCard
        active={apiConfiguration.status === 'configured'}
        title="Backend setup"
        description={apiMessages[apiConfiguration.status]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.sm,
  },
  mark: {
    backgroundColor: colors.forest,
    borderRadius: 13,
    height: 38,
    width: 38,
  },
  leafLeft: {
    backgroundColor: colors.sage,
    borderBottomLeftRadius: 10,
    borderTopRightRadius: 10,
    height: 11,
    left: 8,
    position: 'absolute',
    top: 17,
    transform: [{ rotate: '65deg' }],
    width: 13,
  },
  leafRight: {
    backgroundColor: colors.sage,
    borderBottomLeftRadius: 13,
    borderTopRightRadius: 13,
    height: 13,
    position: 'absolute',
    right: 7,
    top: 9,
    transform: [{ rotate: '-20deg' }],
    width: 16,
  },
  brandName: {
    color: colors.ink,
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  hero: {
    aspectRatio: 1.52,
    backgroundColor: colors.sage,
    borderRadius: radius.hero,
    width: '100%',
  },
  welcome: {
    gap: space.sm,
  },
  title: {
    color: colors.ink,
    fontSize: 43,
    fontWeight: '800',
    letterSpacing: -1.7,
    lineHeight: 47,
  },
  description: {
    color: colors.muted,
    fontSize: 17,
    lineHeight: 25,
  },
});
