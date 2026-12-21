// Cliente HTTP da API local. Centraliza o tratamento do padrão de erros do backend.

export interface ErroApi {
  codigo: string;
  mensagem: string;
  detalhes?: Record<string, string>;
}

export class FalhaApi extends Error {
  readonly statusHttp: number;
  readonly erro: ErroApi;

  constructor(statusHttp: number, erro: ErroApi) {
    super(erro.mensagem);
    this.statusHttp = statusHttp;
    this.erro = erro;
  }
}

async function requisicao<T>(caminho: string, opcoes?: RequestInit): Promise<T> {
  const resposta = await fetch(caminho, {
    headers: { 'Content-Type': 'application/json' },
    ...opcoes,
  });

  if (!resposta.ok) {
    let erro: ErroApi;
    try {
      erro = await resposta.json();
    } catch {
      erro = { codigo: 'ERRO_INTERNO', mensagem: 'Não foi possível comunicar com o sistema.' };
    }
    // Sessão expirada ou inexistente: volta para a entrada — exceto nas
    // telas livres (login, recuperação de senha).
    if (resposta.status === 401 && erro.codigo === 'NAO_AUTENTICADO') {
      const caminhoAtual = window.location.pathname;
      const livre = caminhoAtual === '/login' || caminhoAtual === '/recuperar-senha';
      if (!livre) {
        window.location.href = '/login';
      }
    }
    if (resposta.status === 403 && erro.codigo === 'AUTENTICADOR_PENDENTE' && window.location.pathname !== '/configurar-autenticador') {
      window.location.href = '/configurar-autenticador';
    }
    throw new FalhaApi(resposta.status, erro);
  }

  return resposta.json() as Promise<T>;
}

export const api = {
  get: <T>(caminho: string) => requisicao<T>(caminho),
  post: <T>(caminho: string, corpo: unknown) => requisicao<T>(caminho, { method: 'POST', body: JSON.stringify(corpo) }),
  patch: <T>(caminho: string, corpo: unknown) => requisicao<T>(caminho, { method: 'PATCH', body: JSON.stringify(corpo) }),
  put: <T>(caminho: string, corpo: unknown) => requisicao<T>(caminho, { method: 'PUT', body: JSON.stringify(corpo) }),
  delete: <T>(caminho: string) => requisicao<T>(caminho, { method: 'DELETE' }),
};

// Tipos compartilhados com o backend são declarados aqui conforme as
// telas do domínio forem sendo criadas (funcionários, escala, ponto...).
