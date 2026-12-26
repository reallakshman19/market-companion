import React, { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import ErrorBoundary from '../shared/base/ErrorBoundary.jsx';
import MarketWeb from './MarketWeb.jsx';
import { MARKET_S_PATH } from './registry.js';

const Settings = lazy(() => import('./settings/Settings.jsx')), Shared = lazy(() => import('./settings/Shared.jsx'));

export function App() {
  return <Routes>
    <Route path={MARKET_S_PATH} element={<MarketWeb />} />
    <Route path="/settings" element={<ErrorBoundary label="Settings"><Suspense fallback={null}><Settings /></Suspense></ErrorBoundary>} />
    <Route path="/shared" element={<ErrorBoundary label="The shared file"><Suspense fallback={null}><Shared /></Suspense></ErrorBoundary>} />
    <Route path="*" element={<Navigate to={MARKET_S_PATH} replace />} />
  </Routes>;
}
