import { createGlobalStyle } from 'styled-components';

export const GlobalStyle = createGlobalStyle`
  :root {
    color-scheme: dark;
    font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    background: #0f1115;
  }

  html, body, #root {
    width: 100%;
    height: 100%;
    margin: 0;
    overscroll-behavior: none;
  }

  body {
    overflow: hidden;
    background: #0f1115;
    color: #e8ecf3;
  }

  *, *::before, *::after {
    box-sizing: border-box;
  }

  button, input, select, textarea {
    font: inherit;
  }
`;
