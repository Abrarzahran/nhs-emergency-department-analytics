import { useRows } from '@/hooks/data';

export function useFinanceData() {
  const accounts = useRows('accounts'), txns = useRows('txns'), categories = useRows('categories'), positions = useRows('positions'), valuations = useRows('valuations');
  const recurring = useRows('recurring'), obligations = useRows('obligations');
  const loading = !accounts || !txns || !categories || !positions || !valuations || !recurring || !obligations;
  return { loading, accounts: accounts ?? [], txns: txns ?? [], categories: categories ?? [], positions: positions ?? [], valuations: valuations ?? [], recurring: recurring ?? [], obligations: obligations ?? [] };
}
