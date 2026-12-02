import { HashRouter, Routes, Route } from 'react-router-dom';
import { SettingsProvider } from './store';
import Analyze from './pages/Analyze';
import Settings from './pages/Settings';
import Play from './pages/Play';
import Career from './pages/Career';

export default function App() {
  return (
    <SettingsProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<Analyze key="analise" />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/play" element={<Play />} />
          <Route path="/rating" element={<Career />} />
          <Route path="/treino" element={<Analyze key="treino" mode="threats" />} />
        </Routes>
      </HashRouter>
    </SettingsProvider>
  );
}
