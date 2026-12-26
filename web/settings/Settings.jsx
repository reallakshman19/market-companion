import React from 'react';
import { Link } from 'react-router-dom';
import { TEXT_SIZES, useSettings } from '../../shared/base/settings.jsx';
import { MARKET_S_PATH } from '../registry.js';
import MarketRecords from './Records.jsx';

export default function Settings() {
  const { settings, updateSettings } = useSettings();
  const change = part => updateSettings({ ...settings, ...part });
  return <main className="settings">
    <p><Link to={MARKET_S_PATH}>Back to Market_Web</Link></p>
    <h1>Settings</h1>
    <section aria-labelledby="look-title">
      <h2 id="look-title">Look</h2>
      <label>Colours <select value={settings.theme} onChange={event => change({ theme: event.target.value })}><option value="dark">Dark</option><option value="light">Light</option></select></label>
      <label>Text size <input type="range" min={TEXT_SIZES.smallest} max={TEXT_SIZES.largest} value={settings.textSize} onChange={event => change({ textSize: Number(event.target.value) })} /> {settings.textSize}</label>
    </section>
    <MarketRecords />
  </main>;
}
