import { useCallback, useEffect, useState } from 'react';
import Layout from './components/Layout';
import Overview from './components/Overview';
import Playground from './components/Playground';
import Benchmark from './components/Benchmark';
import Corpus from './components/Corpus';
import { getRecentRuns } from './lib/benchmark';
import type { BenchmarkRunSummary } from './lib/types';

function App() {
  const [page, setPage] = useState('overview');
  const [recentRuns, setRecentRuns] = useState<BenchmarkRunSummary[]>([]);

  const refreshRuns = useCallback(async () => {
    try {
      const runs = await getRecentRuns(10);
      setRecentRuns(runs);
    } catch (e) {
      console.error('Failed to load benchmark runs:', e);
    }
  }, []);

  useEffect(() => {
    refreshRuns();
  }, [refreshRuns]);

  return (
    <Layout active={page} onNavigate={setPage}>
      {page === 'overview' && <Overview onNavigate={setPage} recentRuns={recentRuns} />}
      {page === 'playground' && <Playground />}
      {page === 'benchmark' && (
        <Benchmark onRunsChanged={refreshRuns} recentRuns={recentRuns} />
      )}
      {page === 'corpus' && <Corpus />}
    </Layout>
  );
}

export default App;
