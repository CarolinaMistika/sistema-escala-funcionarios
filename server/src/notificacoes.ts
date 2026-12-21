import { db } from './db.js';
import { enviarPush } from './rotas/push.js';

/**
 * Central de notificações (SDD 2.9): grava na tabela para o sino dentro
 * do sistema e dispara web-push para os dispositivos inscritos.
 */

export type TipoNotificacao =
  | 'escala_mudou'
  | 'aprovacao_pendente'
  | 'solicitacao_respondida'
  | 'sem_cobertura'
  | 'cobertura_atribuida'
  | 'ponto_ausente';

export function notificar(
  usuarioIds: number[],
  tipo: TipoNotificacao,
  titulo: string,
  texto: string,
  dados?: Record<string, unknown>,
): void {
  if (usuarioIds.length === 0) return;
  const inserir = db.prepare('INSERT INTO notificacoes (usuario_id, tipo, titulo, texto, dados_json) VALUES (?, ?, ?, ?, ?)');
  const json = dados ? JSON.stringify(dados) : null;
  for (const id of usuarioIds) {
    inserir.run(id, tipo, titulo, texto, json);
  }
  enviarPush(usuarioIds, { titulo, texto });
}

/** Todos os usuários ativos de gestão (dono + gerentes). */
export function usuariosGestao(): number[] {
  const linhas = db
    .prepare("SELECT id FROM usuarios WHERE ativo = 1 AND papel IN ('admin', 'gerente')")
    .all() as { id: number }[];
  return linhas.map((l) => l.id);
}

export function notificarGestao(tipo: TipoNotificacao, titulo: string, texto: string, dados?: Record<string, unknown>): void {
  notificar(usuariosGestao(), tipo, titulo, texto, dados);
}

/** Usuário de acesso vinculado a um funcionário (se houver). */
export function usuarioDoFuncionario(funcionarioId: number): number | null {
  const linha = db
    .prepare('SELECT id FROM usuarios WHERE funcionario_id = ? AND ativo = 1')
    .get(funcionarioId) as { id: number } | undefined;
  return linha?.id ?? null;
}
