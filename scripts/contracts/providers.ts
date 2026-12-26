import { LongbridgeFinancialDataProvider } from '../../packages/shared/src/providers/longbridge/adapter.ts';
import { LongbridgeBrokerAccountProvider } from '../../packages/shared/src/providers/longbridge/broker.ts';
import { MassiveFinancialDataProvider } from '../../packages/shared/src/providers/massive/adapter.ts';
import { TushareFinancialDataProvider } from '../../packages/shared/src/providers/tushare/adapter.ts';
import { ProviderRouter } from '../../packages/shared/src/providers/router.ts';

export function providerMatrix() {
  const router = new ProviderRouter();
  const offline = async (): Promise<never> => { throw new Error('Inventory must not access credentials'); };
  router.register(new LongbridgeFinancialDataProvider());
  router.register(new LongbridgeBrokerAccountProvider());
  router.register(new MassiveFinancialDataProvider({ getApiKey: offline }));
  // Tushare is selected separately by the desktop before the regular provider chain.
  const tushare = new TushareFinancialDataProvider({ getApiKey: offline });
  const matrix: Record<string, Record<string, string>> = {};
  const declarations = [...router.coverage(), {
    providerId: tushare.id, capabilities: tushare.capabilities(), markets: tushare.markets(),
  }];
  for (const { providerId, capabilities, markets } of declarations) {
    const scope = markets.map(market => market.id).join(', ') || 'account';
    for (const id of capabilities) (matrix[id] ??= {})[providerId] = scope;
  }
  return matrix;
}

if (import.meta.main) {
  const matrix = providerMatrix();
  if (process.argv.includes('--json')) console.log(JSON.stringify(matrix, null, 2));
  else console.table(matrix);
}
