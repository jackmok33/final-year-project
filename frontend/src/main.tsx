/** Browser entry point: mounts <App> with the Redux store, MUI theme, fonts and router. */
import React from 'react'
import '@fontsource/public-sans/latin-400.css'
import '@fontsource/public-sans/latin-500.css'
import '@fontsource/public-sans/latin-600.css'
import '@fontsource/public-sans/latin-700.css'
import ReactDOM from 'react-dom/client'
import { Provider } from 'react-redux'
import { CssBaseline, ThemeProvider } from '@mui/material'
import { BrowserRouter } from 'react-router-dom'
import { signIn, store } from './app/store'
import { restoreAccount } from './services/http/account'
import { theme } from './app/theme'
import { App } from './App'
// An unreachable server leaves the visitor signed out; signing in then explains the problem.
const account = await restoreAccount().catch(() => undefined)
if (account) store.dispatch(signIn(account))
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Provider store={store}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ThemeProvider>
    </Provider>
  </React.StrictMode>,
)
