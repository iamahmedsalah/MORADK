import { ApiError, expectData, type BasketRecommendation } from '@moradk/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';

import { basketSnapshotError, basketStrategyKey } from './basket-snapshot';
import { isolate, useLocale } from './locale';
import { Heading } from './screens';
import { session } from './session';
import { useTheme } from './theme';
import { Button, Copy, Problem } from './ui';

type Strategy = BasketRecommendation['results'][number]['strategy'];
const { api } = session;

export function BasketRecommendations({
  addressId,
  revision,
  disabled,
}: {
  addressId: string;
  revision: number;
  disabled: boolean;
}) {
  const { t, amount, date, dayCount, percent } = useLocale();
  const { styles } = useTheme();
  const client = useQueryClient();
  const key = basketStrategyKey(addressId, revision);
  const comparison = useQuery<BasketRecommendation>({
    queryKey: key,
    enabled: !disabled,
    retry: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    staleTime: (query) =>
      query.state.data?.snapshotExpiresAt
        ? Math.max(0, Date.parse(query.state.data.snapshotExpiresAt) - query.state.dataUpdatedAt)
        : 30000,
    queryFn: async ({ signal }) => {
      const result = expectData(
        await api.POST('/recommendations/strategies', { signal, body: { addressId, allowMultipleSuppliers: false } }),
      );
      const issue = basketSnapshotError(result, addressId, revision, Date.now());
      if (issue) throw new ApiError(issue);
      return result;
    },
  });
  const [now, setNow] = useState(Date.now);
  const [withdrawnId, setWithdrawnId] = useState<string>();
  const snapshot = comparison.data;
  const snapshotError =
    snapshot && basketSnapshotError(snapshot, addressId, revision, Math.max(now, comparison.dataUpdatedAt));
  const withdrawn = !!snapshot?.recommendationId && snapshot.recommendationId === withdrawnId;
  const expired = snapshotError === 'RECOMMENDATION_EXPIRED' || withdrawn;
  const recommendation = disabled || comparison.isError || snapshotError || withdrawn ? undefined : snapshot;
  const [problem, setProblem] = useState<unknown>();
  const [pending, setPending] = useState<Strategy>();
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!snapshot?.snapshotExpiresAt || expired) return;
    const deadline = Date.parse(snapshot.snapshotExpiresAt);
    const timer = setTimeout(() => setNow(Math.max(Date.now(), deadline)), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [snapshot?.snapshotExpiresAt, expired]);
  useEffect(() => {
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now());
    });
    return () => foreground.remove();
  }, []);
  useEffect(() => {
    if (comparison.error instanceof ApiError && comparison.error.code === 'RECOMMENDATION_INPUT_CHANGED')
      void client.invalidateQueries({ queryKey: ['cart'], exact: true });
  }, [client, comparison.error]);

  async function run(kind: Strategy, operation: (signal: AbortSignal) => Promise<void>) {
    if (disabled || request.current) return;
    const current = new AbortController();
    request.current = current;
    setPending(kind);
    setProblem(undefined);
    try {
      await operation(current.signal);
    } catch (error) {
      if (current.signal.aborted) return;
      if (error instanceof ApiError && error.code === 'RECOMMENDATION_INPUT_CHANGED')
        void client.invalidateQueries({ queryKey: ['cart'], exact: true });
      if (
        error instanceof ApiError &&
        ['RECOMMENDATION_EXPIRED', 'RECOMMENDATION_INPUT_CHANGED', 'RECOMMENDATION_NOT_FOUND'].includes(error.code)
      ) {
        setWithdrawnId(recommendation?.recommendationId ?? undefined);
      }
      setProblem(error);
    } finally {
      request.current = null;
      if (!current.signal.aborted) setPending(undefined);
    }
  }

  async function choose(strategy: Strategy, signal: AbortSignal) {
    if (!recommendation?.recommendationId || !recommendation.snapshotExpiresAt || recommendation.selection) return;
    const issue = basketSnapshotError(recommendation, addressId, revision, Date.now());
    if (issue) throw new ApiError(issue);
    const params = { path: { id: recommendation.recommendationId } };
    try {
      const selection = expectData(
        await api.POST('/recommendations/{id}/feedback', { signal, params, body: { strategy } }),
      );
      if (!signal.aborted) {
        client.setQueryData<BasketRecommendation>(key, (current) =>
          current && current.recommendationId === params.path.id ? { ...current, selection } : current,
        );
      }
    } catch (error) {
      if (signal.aborted || !(error instanceof ApiError) || error.code !== 'RECOMMENDATION_ALREADY_SELECTED')
        throw error;
      const existing = expectData(await api.GET('/recommendations/{id}', { signal, params }));
      if (!signal.aborted) {
        client.setQueryData<BasketRecommendation>(key, (current) =>
          current?.recommendationId === params.path.id ? existing : current,
        );
      }
    }
  }

  return (
    <>
      <Button
        icon="compare"
        light
        label={t(expired || comparison.isError ? 'refreshStrategies' : 'compareStrategies')}
        busy={comparison.isFetching}
        disabled={disabled || pending !== undefined}
        onPress={() => {
          setProblem(undefined);
          void comparison.refetch();
        }}
      />
      {problem !== undefined && <Problem error={problem} />}
      {comparison.isError && <Problem error={comparison.error} />}
      {expired && problem === undefined && <Copy muted>{t('expiredComparison')}</Copy>}
      {recommendation && (
        <>
          {recommendation.snapshotExpiresAt && (
            <Copy muted>{t('expires', { date: date(recommendation.snapshotExpiresAt) })}</Copy>
          )}
          {recommendation.results.map((option) => (
            <View key={option.strategy} style={styles.card}>
              <Heading section title={t(option.strategy)} />
              {option.available ? (
                <>
                  <Copy>{isolate(option.items[0]?.supplierName ?? '')}</Copy>
                  <Copy strong>{t('payableTotal', { amount: amount(Number(option.totalCost.replace('.', ''))) })}</Copy>
                  <Copy>
                    {t('delivery', {
                      amount: amount(Number(option.deliveryCost.replace('.', ''))),
                      days: dayCount(option.deliveryDays),
                    })}
                  </Copy>
                  {option.strategy === 'balanced' && option.rankingWeights && (
                    <Copy muted>
                      {t('basketRankingWeights', {
                        cost: percent(option.rankingWeights.costWeightBps / 10000),
                        delivery: percent(option.rankingWeights.deliveryWeightBps / 10000),
                      })}
                    </Copy>
                  )}
                  <Copy muted>{t('availability')}</Copy>
                  {recommendation.selection?.strategy === option.strategy && <Copy strong>{t('strategySaved')}</Copy>}
                  {!recommendation.selection && (
                    <Button
                      icon="check"
                      label={t('chooseStrategy')}
                      accessibilityLabel={t('chooseNamedStrategy', { strategy: t(option.strategy) })}
                      busy={pending === option.strategy}
                      disabled={disabled || comparison.isFetching || pending !== undefined}
                      onPress={() => void run(option.strategy, (signal) => choose(option.strategy, signal))}
                    />
                  )}
                </>
              ) : (
                <Copy muted>{t(option.unavailableReason)}</Copy>
              )}
            </View>
          ))}
        </>
      )}
    </>
  );
}
