import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './ui/App';
import { GlobalStyle } from './ui/globalStyle';

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);

root.render(
  <React.StrictMode>
    <GlobalStyle />
    <App />
  </React.StrictMode>,
);
