import React from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import ErrorBoundary from '../shared/base/ErrorBoundary.jsx';
import { SettingsProvider } from '../shared/base/settings.jsx';
import '../shared/base/base.css';
import { App } from './App.jsx';
import { registerSW } from './registerSW.js';

createRoot(document.getElementById('root')).render(
  <ErrorBoundary label="Market_Web"><SettingsProvider><HashRouter><App /></HashRouter></SettingsProvider></ErrorBoundary>);
registerSW();
