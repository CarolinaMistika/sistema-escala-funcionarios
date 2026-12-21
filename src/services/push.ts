import { api } from './api';

// Inscrição de web-push (PWA): pede permissão, registra o service worker
// e manda a inscrição para o servidor.

function base64ParaUint8(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalizado = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const bruto = atob(normalizado);
  return Uint8Array.from(bruto, (c) => c.charCodeAt(0));
}

export function pushDisponivel(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** Inscreve o dispositivo para receber notificações push. Devolve mensagem de resultado. */
export async function inscreverPush(): Promise<string> {
  if (!pushDisponivel()) return 'Este navegador não aceita notificações push.';

  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') return 'A permissão de notificação foi negada no navegador.';

  const { chavePublica } = await api.get<{ chavePublica: string }>('/api/push/chave-publica');
  const registro = await navigator.serviceWorker.register('/sw.js');
  const inscricao = await registro.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: base64ParaUint8(chavePublica) as BufferSource,
  });
  const json = inscricao.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await api.post('/api/push/inscrever', { endpoint: json.endpoint, chaves: json.keys });
  return 'Avisos ativados neste aparelho!';
}

/** Remove a inscrição push deste dispositivo. */
export async function removerPush(): Promise<string> {
  const registro = await navigator.serviceWorker.getRegistration('/sw.js');
  const inscricao = await registro?.pushManager.getSubscription();
  if (!inscricao) return 'Este aparelho não estava inscrito.';
  await api.post('/api/push/remover', { endpoint: inscricao.endpoint }).catch(() => {});
  await inscricao.unsubscribe();
  return 'Avisos desativados neste aparelho.';
}
