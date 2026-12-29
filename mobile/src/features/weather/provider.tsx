import AsyncStorage from '@react-native-async-storage/async-storage';
import { getNetworkStateAsync } from 'expo-network';
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { PropsWithChildren } from 'react';

import { createWeatherStore, forecastTtlMs, weatherStatus } from './state';

const WeatherContext = createContext<ReturnType<typeof createWeatherStore> | null>(null);

export function WeatherProvider({ children }: PropsWithChildren) {
  const [store] = useState(() => createWeatherStore(AsyncStorage, async () => {
    const network = await getNetworkStateAsync();
    return network.isConnected === false || network.isInternetReachable === false;
  }));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const expiry = state.snapshot ? Date.parse(state.snapshot.forecast.updated_at) + forecastTtlMs : 0;

  useEffect(() => {
    void store.restore();
    return () => store.cancel();
  }, [store]);

  useEffect(() => {
    const timers = [expiry, state.retryAt]
      .filter((deadline) => deadline > state.checkedAt)
      .map((deadline) => setTimeout(store.updateClock, Math.min(2_147_483_647, Math.max(0, deadline - Date.now()))));
    return () => timers.forEach(clearTimeout);
  }, [expiry, state.retryAt, state.checkedAt, store]);

  return <WeatherContext.Provider value={store}>{children}</WeatherContext.Provider>;
}

export function useWeather() {
  const store = useContext(WeatherContext);
  if (!store) throw new Error('WeatherProvider is required');
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return { store, state, waiting: state.retryAt > state.checkedAt,
    status: state.snapshot ? weatherStatus(state.snapshot, !!state.weatherIssue, state.checkedAt) : null };
}
