import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ThemeProvider } from './context/ThemeContext';
import { SchoolSettingsProvider } from './context/SchoolSettingsContext';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <SchoolSettingsProvider>
        <App />
      </SchoolSettingsProvider>
    </ThemeProvider>
  </React.StrictMode>
);
