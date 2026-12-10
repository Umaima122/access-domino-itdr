import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { EngineProvider, useEngine } from './engine/EngineContext';
import Shell from './components/Shell';
import { Logo } from './components/ui';
import './styles/app.css';

const CommandCenter = lazy(() => import('./pages/CommandCenter'));
const AccessGraph = lazy(() => import('./pages/AccessGraph'));
const AttackPathAnalysis = lazy(() => import('./pages/AttackPathAnalysis'));
const ExcessAccessAuditor = lazy(() => import('./pages/ExcessAccessAuditor'));
const WhatIfSimulation = lazy(() => import('./pages/WhatIfSimulation'));
const ThreatDetection = lazy(() => import('./pages/ThreatDetection'));
const EndpointDetection = lazy(() => import('./pages/EndpointDetection'));
const RiskIntelligence = lazy(() => import('./pages/RiskIntelligence'));
const Watchlist = lazy(() => import('./pages/Watchlist'));
const Reports = lazy(() => import('./pages/Reports'));

function Boot() {
  const { status, reload } = useEngine();
  return (
    <div className="boot">
      <div className="boot-card">
        <Logo size={64} />
        <h1>ACCESS DOMINO</h1>
        {status.state === 'error' ? (
          <>
            <p style={{ color: 'var(--accent-red)', fontWeight: 600 }}>The C++ engine could not start.</p>
            <pre className="console" style={{ textAlign: 'left', whiteSpace: 'pre-wrap', borderRadius: 4 }}>
              {status.message}
            </pre>
            <button className="btn primary" onClick={reload} style={{ marginTop: 14 }}>
              Try again
            </button>
          </>
        ) : (
          <>
            <p className="secondary">Starting the C++ engine (WebAssembly) and loading data/*.txt …</p>
            <div className="spinner" />
          </>
        )}
      </div>
    </div>
  );
}

function App() {
  const { status } = useEngine();
  if (status.state !== 'ready') return <Boot />;
  return (
    <Shell>
      <Suspense fallback={<div className="spinner" style={{ marginTop: 80 }} />}>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<CommandCenter />} />
          <Route path="/access-graph" element={<AccessGraph />} />
          <Route path="/attack-paths" element={<AttackPathAnalysis />} />
          <Route path="/excess-access" element={<ExcessAccessAuditor />} />
          <Route path="/simulation" element={<WhatIfSimulation />} />
          <Route path="/threat-detection" element={<ThreatDetection />} />
          <Route path="/endpoint-detection" element={<EndpointDetection />} />
          <Route path="/risk-intelligence" element={<RiskIntelligence />} />
          <Route path="/watchlist" element={<Watchlist />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </Shell>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <EngineProvider>
        <App />
      </EngineProvider>
    </BrowserRouter>
  </StrictMode>,
);
