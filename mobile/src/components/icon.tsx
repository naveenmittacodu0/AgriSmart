import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';

const symbols = {
  home: { android: 'home', ios: 'house', web: 'home' },
  crops: { android: 'potted_plant', ios: 'leaf', web: 'potted_plant' },
  scan: { android: 'photo_camera', ios: 'camera', web: 'photo_camera' },
  assistant: { android: 'forum', ios: 'bubble.left.and.bubble.right', web: 'forum' },
  profile: { android: 'person', ios: 'person.crop.circle', web: 'person' },
  open: { android: 'north_east', ios: 'arrow.up.right', web: 'north_east' },
  weather: { android: 'partly_cloudy_day', ios: 'cloud.sun', web: 'partly_cloudy_day' },
  file: { android: 'description', ios: 'doc.text', web: 'description' },
  globe: { android: 'language', ios: 'globe', web: 'language' },
  history: { android: 'history', ios: 'clock.arrow.circlepath', web: 'history' },
  contact: { android: 'chat_bubble', ios: 'bubble.left', web: 'chat_bubble' },
  next: { android: 'chevron_right', ios: 'chevron.right', web: 'chevron_right' },
  season: { android: 'calendar_month', ios: 'calendar', web: 'calendar_month' },
  water: { android: 'water_drop', ios: 'drop', web: 'water_drop' },
  nutrients: { android: 'science', ios: 'flask', web: 'science' },
  soil: { android: 'layers', ios: 'square.3.layers.3d', web: 'layers' },
  yield: { android: 'trending_up', ios: 'chart.line.uptrend.xyaxis', web: 'trending_up' },
  plug: { android: 'power', ios: 'powerplug', web: 'power' },
  focus: { android: 'crop_free', ios: 'viewfinder', web: 'crop_free' },
  image: { android: 'add_photo_alternate', ios: 'photo.badge.plus', web: 'add_photo_alternate' },
  severity: { android: 'thermostat', ios: 'thermometer', web: 'thermostat' },
  heatmap: { android: 'visibility', ios: 'eye', web: 'visibility' },
  treatment: { android: 'health_and_safety', ios: 'cross.case', web: 'health_and_safety' },
  alert: { android: 'error_outline', ios: 'exclamationmark.circle', web: 'error_outline' },
  keyboard: { android: 'keyboard_hide', ios: 'keyboard.chevron.compact.down', web: 'keyboard_hide' },
  send: { android: 'send', ios: 'paperplane', web: 'send' },
  microphone: { android: 'mic', ios: 'mic.fill', web: 'mic' },
  speaker: { android: 'volume_up', ios: 'speaker.wave.2.fill', web: 'volume_up' },
  stop: { android: 'stop', ios: 'stop.fill', web: 'stop' },
  selected: { android: 'check_circle', ios: 'checkmark.circle', web: 'check_circle' },
  unselected: { android: 'radio_button_unchecked', ios: 'circle', web: 'radio_button_unchecked' },
  info: { android: 'info', ios: 'info.circle', web: 'info' },
} as const satisfies Record<string, ComponentProps<typeof SymbolView>['name']>;

export type IconName = keyof typeof symbols;

export function AppIcon({ name, color, size }: { name: IconName; color: string; size: number }) {
  return <SymbolView name={symbols[name]} tintColor={color} size={size} />;
}
