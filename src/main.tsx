import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { aplicarTemaEmCache, carregarTema } from './services/tema'

// Cores do sistema: aplica o último tema conhecido na hora (sem piscar) e
// confirma com o servidor em seguida.
aplicarTemaEmCache()
carregarTema()

// Registra o service worker para o sistema poder ser instalado como
// aplicativo (web app) na tela inicial de celulares e computadores.
// A estratégia dele é rede primeiro, então o conteúdo nunca fica velho.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Sem service worker o sistema funciona normalmente como site.
    })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
