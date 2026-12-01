import React from 'react';
import { StaticRouter } from 'react-router-dom/server.js';
import { renderToString } from 'react-dom/server';
import App from './App';
import { CountdownRenderTime } from './components/Countdown/Countdown';

export function render(url, renderedAt = Date.now()) {
  return renderToString(
    <StaticRouter location={url}>
      <CountdownRenderTime.Provider value={renderedAt}>
        <App />
      </CountdownRenderTime.Provider>
    </StaticRouter>
  );
}
