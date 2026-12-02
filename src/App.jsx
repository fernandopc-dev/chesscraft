import { HashRouter, Routes, Route } from 'react-router-dom';
import { SettingsProvider } from './store';
import Analyze from './pages/Analyze';
import Settings from './pages/Settings';

export default function App() {
  return (
    <SettingsProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<Analyze />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </HashRouter>
    </SettingsProvider>
  );
}
