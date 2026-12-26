import React from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import ErrorBoundary from '../../shared/base/ErrorBoundary.jsx';
import { SettingsProvider } from '../../shared/base/settings.jsx';
import '../../shared/base/base.css';
import MarketDesk from './MarketDesk.jsx';
import { MARKET_B_PATH } from './registry.js';

createRoot(document.getElementById('root')).render(<ErrorBoundary label="Market_Desk"><SettingsProvider><HashRouter><Routes>
  <Route path={MARKET_B_PATH} element={<MarketDesk />} />
  <Route path="*" element={<Navigate to={MARKET_B_PATH} replace />} />
</Routes></HashRouter></SettingsProvider></ErrorBoundary>);
