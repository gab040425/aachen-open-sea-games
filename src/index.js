import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './fonts';
import App from './App';
import { CountdownRenderTime } from './components/Countdown/Countdown';

const root = document.getElementById('root');
if (root.hasChildNodes()) {
  const renderedAt = Number(root.dataset.renderedAt);
  ReactDOM.hydrateRoot(root,
  <React.StrictMode>
    <BrowserRouter>
      <CountdownRenderTime.Provider value={Number.isFinite(renderedAt) ? renderedAt : null}>
        <App />
      </CountdownRenderTime.Provider>
    </BrowserRouter>
  </React.StrictMode>
  );
} else {
  ReactDOM.createRoot(root).render(
    <React.StrictMode><BrowserRouter><App /></BrowserRouter></React.StrictMode>
  );
}
