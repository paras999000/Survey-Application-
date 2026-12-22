import React from 'react';
import { PublicSurvey } from './components/PublicSurvey.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';

export const App: React.FC = () => {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';

  if (path === '/admin') {
    return <AdminDashboard />;
  }

  return <PublicSurvey />;
};

export default App;
