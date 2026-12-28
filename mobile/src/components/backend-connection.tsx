import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import type { ApiFailure } from '@/api/client';
import { apiErrorMessage } from '@/api/error-message';
import { checkBackendHealth } from '@/api/health';
import type { HealthResponse } from '@/api/health';
import { apiConfiguration } from '@/config/api';
import { space } from '@/constants/theme';
import { useLanguage } from '@/i18n/language';

import { StatusCard } from './status-card';
import { ActionButton } from './ui';

type Connection =
  | { state: 'checking' }
  | { state: 'reachable'; health: HealthResponse }
  | { state: 'failed'; failure: ApiFailure };

export function BackendConnection() {
  const { t } = useLanguage();
  const [attempt, setAttempt] = useState(0);
  const [connection, setConnection] = useState<Connection>({ state: 'checking' });
  const failure = connection.state === 'failed' ? connection.failure : null;
  const retryAfterMs = failure?.kind === 'http' ? failure.retryAfterMs : null;
  const waiting = retryAfterMs !== null && retryAfterMs > 0;

  useEffect(() => {
    if (apiConfiguration.status !== 'configured') return;

    const controller = new AbortController();
    checkBackendHealth({ signal: controller.signal }).then(
      (health) => {
        if (!controller.signal.aborted) setConnection({ state: 'reachable', health });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const failure: ApiFailure = error instanceof ApiError ? error.failure : { kind: 'network' };
        setConnection({ state: 'failed', failure });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (failure?.kind !== 'http' || !retryAfterMs) return;

    const retryAt = Date.now() + retryAfterMs;
    let timer: ReturnType<typeof setTimeout>;
    function enableRetry() {
      const remaining = retryAt - Date.now();
      if (remaining > 0) {
        timer = setTimeout(enableRetry, Math.min(remaining, 2_147_483_647));
        return;
      }
      if (failure?.kind === 'http') {
        setConnection((current) => current.state === 'failed' && current.failure === failure
          ? { state: 'failed', failure: { ...failure, retryAfterMs: null } }
          : current);
      }
    }
    enableRetry();
    return () => clearTimeout(timer);
  }, [failure, retryAfterMs]);

  if (apiConfiguration.status !== 'configured') {
    return <StatusCard icon="plug" tone="error" title={t('connection')}
      description={t(apiConfiguration.status === 'missing' ? 'connectionMissing' : 'connectionInvalid')} />;
  }

  const checking = connection.state === 'checking';
  const message = failure && apiErrorMessage(failure);
  let description = t('connectionChecking');
  if (connection.state === 'reachable') {
    description = t(connection.health.status === 'degraded' ? 'connectionDegraded' : 'connectionReachable');
  } else if (message) {
    description = waiting ? `${t(message)} ${t('apiRetryWait')}` : t(message);
  }

  return (
    <View style={styles.section}>
      <StatusCard icon="plug" title={t('connection')} description={description}
        tone={checking ? 'loading' : failure ? 'error' : 'neutral'} />
      <ActionButton label={t(failure ? 'connectionRetry' : 'connectionCheckAgain')}
        disabled={checking || waiting}
        onPress={() => {
          setConnection({ state: 'checking' });
          setAttempt((previous) => previous + 1);
        }} />
    </View>
  );
}

const styles = StyleSheet.create({ section: { gap: space.sm } });
