import {QueryClientProvider} from '@tanstack/react-query'
import {StrictMode} from 'react'
import {createRoot} from 'react-dom/client'
import {queries} from './api/watch'
import {App} from './App'
import {hasUnsaved} from './store'
import './styles/base.css'

//closing or reloading the tab loses what wasn't saved: the browser asks first
addEventListener('beforeunload', event => hasUnsaved() && event.preventDefault())

createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={queries}><App/></QueryClientProvider></StrictMode>)
