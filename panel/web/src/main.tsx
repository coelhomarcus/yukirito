import {QueryClientProvider} from '@tanstack/react-query'
import {StrictMode} from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter} from 'react-router'
import {moved} from './address'
import {queries} from './api/watch'
import {App} from './App'
import {hasUnsaved} from './store'
import './styles.css'

const before = moved(location.hash)
if (before) history.replaceState(null, '', before)
//one of before opened over the page that is already here only changes what comes after the #
addEventListener('hashchange', () => { const to = moved(location.hash); if (to) location.replace(to) })

//closing or reloading the tab loses what wasn't saved: the browser asks first
addEventListener('beforeunload', event => hasUnsaved() && event.preventDefault())

createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={queries}><BrowserRouter><App/></BrowserRouter></QueryClientProvider></StrictMode>)
