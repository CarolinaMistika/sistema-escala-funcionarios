import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const diretorioServidor = path.dirname(fileURLToPath(import.meta.url));
const diretorioDados = path.resolve(diretorioServidor, '..', 'data');
mkdirSync(diretorioDados, { recursive: true });

export const caminhoBanco = process.env.ESCALA_DB ?? path.join(diretorioDados, 'escala.db');

export const db = new Database(caminhoBanco);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

interface Migracao {
  versao: number;
  nome: string;
  sql: string;
}

/**
 * Migrações numeradas e em ordem. Nunca editar uma migração já aplicada;
 * correções devem virar uma nova migração.
 */
const migracoes: Migracao[] = [
  {
    versao: 1,
    nome: 'esquema-inicial',
    sql: `
      CREATE TABLE usuarios (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL,
        nome_usuario TEXT NOT NULL UNIQUE COLLATE NOCASE,
        senha_hash TEXT NOT NULL,
        papel TEXT NOT NULL DEFAULT 'funcionario' CHECK (papel IN ('admin', 'gerente', 'funcionario')),
        funcionario_id INTEGER,
        totp_secreto TEXT,
        totp_pendente TEXT,
        codigo_recuperacao_hash TEXT,
        ativo INTEGER NOT NULL DEFAULT 1,
        criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        atualizado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );

      CREATE TABLE sessoes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        token_hash TEXT NOT NULL UNIQUE,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
        expira_em TEXT NOT NULL,
        criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );

      CREATE INDEX idx_sessoes_token ON sessoes(token_hash);
      CREATE INDEX idx_sessoes_usuario ON sessoes(usuario_id);

      CREATE TABLE tentativas_login (
        chave TEXT PRIMARY KEY,
        falhas INTEGER NOT NULL DEFAULT 0,
        bloqueado_ate TEXT
      );

      CREATE TABLE configuracoes (
        chave TEXT PRIMARY KEY,
        valor TEXT NOT NULL
      );

      CREATE TABLE funcionarios (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL COLLATE NOCASE,
        cargo TEXT,
        telefone TEXT,
        foto TEXT,
        data_admissao TEXT,
        jornada_semanal_min INTEGER NOT NULL DEFAULT 2640,
        jornada_diaria_min INTEGER NOT NULL DEFAULT 480,
        usuario_id INTEGER REFERENCES usuarios(id),
        ativo INTEGER NOT NULL DEFAULT 1,
        criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        atualizado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );

      CREATE TABLE turnos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL COLLATE NOCASE,
        entrada TEXT NOT NULL,
        intervalo_inicio TEXT,
        intervalo_fim TEXT,
        saida TEXT NOT NULL,
        cor TEXT NOT NULL DEFAULT '#1447e6',
        ativo INTEGER NOT NULL DEFAULT 1,
        criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        atualizado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );

      CREATE TABLE padroes_escala (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL COLLATE NOCASE,
        ciclo_json TEXT NOT NULL,
        ativo INTEGER NOT NULL DEFAULT 1,
        criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        atualizado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );

      CREATE TABLE funcionario_escalas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id),
        padrao_id INTEGER NOT NULL REFERENCES padroes_escala(id),
        data_inicio TEXT NOT NULL,
        data_fim TEXT,
        ativo INTEGER NOT NULL DEFAULT 1,
        criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );

      CREATE INDEX idx_func_escalas_func ON funcionario_escalas(funcionario_id);

      -- A escala materializada, dia a dia. É o que o calendário lê.
      CREATE TABLE escala_dias (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id),
        data TEXT NOT NULL,
        turno_id INTEGER REFERENCES turnos(id),
        status TEXT NOT NULL CHECK (status IN ('trabalha', 'folga', 'ferias', 'feriado', 'falta', 'atestado', 'sem_cobertura')),
        origem TEXT NOT NULL DEFAULT 'padrao' CHECK (origem IN ('padrao', 'manual', 'cobertura')),
        cobre_funcionario_id INTEGER REFERENCES funcionarios(id),
        -- Quando status = 'sem_cobertura', guarda o motivo ('falta', 'atestado' ou 'ferias')
        -- para restaurar o status correto depois que a cobertura é atribuída.
        ausencia_tipo TEXT CHECK (ausencia_tipo IN ('falta', 'atestado', 'ferias')),
        atualizado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        UNIQUE (funcionario_id, data)
      );

      CREATE INDEX idx_escala_dias_data ON escala_dias(data);
      CREATE INDEX idx_escala_dias_func ON escala_dias(funcionario_id, data);

      CREATE TABLE pontos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id),
        tipo TEXT NOT NULL CHECK (tipo IN ('entrada', 'saida_almoco', 'retorno_almoco', 'saida')),
        batido_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        lat REAL,
        lng REAL,
        precisao_m REAL,
        origem TEXT NOT NULL DEFAULT 'proprio' CHECK (origem IN ('proprio', 'admin')),
        registrado_por INTEGER REFERENCES usuarios(id),
        criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );

      CREATE INDEX idx_pontos_func ON pontos(funcionario_id, batido_em);

      CREATE TABLE solicitacoes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id),
        tipo TEXT NOT NULL CHECK (tipo IN ('falta', 'atestado', 'ferias')),
        data_inicio TEXT NOT NULL,
        data_fim TEXT NOT NULL,
        motivo TEXT,
        arquivo TEXT,
        status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aprovada', 'recusada')),
        respondido_por INTEGER REFERENCES usuarios(id),
        respondido_em TEXT,
        resposta_motivo TEXT,
        criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );

      CREATE INDEX idx_solicitacoes_status ON solicitacoes(status);
      CREATE INDEX idx_solicitacoes_func ON solicitacoes(funcionario_id);

      CREATE TABLE faltas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id),
        data TEXT NOT NULL,
        justificada INTEGER NOT NULL DEFAULT 0,
        motivo TEXT,
        marcado_por INTEGER REFERENCES usuarios(id),
        criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        UNIQUE (funcionario_id, data)
      );

      CREATE TABLE ferias (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id),
        data_inicio TEXT NOT NULL,
        data_fim TEXT NOT NULL,
        origem TEXT NOT NULL DEFAULT 'admin' CHECK (origem IN ('admin', 'solicitacao')),
        solicitacao_id INTEGER REFERENCES solicitacoes(id),
        criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );

      CREATE INDEX idx_ferias_func ON ferias(funcionario_id);

      CREATE TABLE feriados (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        data TEXT NOT NULL,
        nome TEXT NOT NULL COLLATE NOCASE,
        fecha INTEGER NOT NULL DEFAULT 1,
        anual INTEGER NOT NULL DEFAULT 1,
        ativo INTEGER NOT NULL DEFAULT 1,
        UNIQUE (data, nome)
      );

      CREATE TABLE notificacoes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
        tipo TEXT NOT NULL,
        titulo TEXT NOT NULL,
        texto TEXT NOT NULL,
        dados_json TEXT,
        lida INTEGER NOT NULL DEFAULT 0,
        criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );

      CREATE INDEX idx_notificacoes_usuario ON notificacoes(usuario_id, lida);

      CREATE TABLE push_inscricoes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
        endpoint TEXT NOT NULL UNIQUE,
        chaves_json TEXT NOT NULL,
        criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );
    `,
  },
  {
    versao: 2,
    nome: 'funcionario-teto-extras',
    // Limite diário de horas extras por pessoa (SDD 2.6: até 2h/dia é o
    // padrão CLT, mas o dono pode permitir exceção por funcionário).
    sql: `
      ALTER TABLE funcionarios ADD COLUMN extras_diarios_max_min INTEGER NOT NULL DEFAULT 120;
    `,
  },
  {
    versao: 3,
    nome: 'padrao-folga-dominical',
    // A cada quantos domingos o padrão garante folga dominical (Lei
    // 10.101/2000, art. 6º: no mínimo 1 a cada 3). 0 = sem folga dominical
    // programada pelo padrão (o validador CLT barra violação do mesmo jeito).
    sql: `
      ALTER TABLE padroes_escala ADD COLUMN domingo_folga_n INTEGER NOT NULL DEFAULT 0;
    `,
  },
];

export function executarMigracoes(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS migracoes_aplicadas (
      versao INTEGER PRIMARY KEY,
      nome TEXT NOT NULL,
      aplicada_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
  `);

  const aplicadas = new Set(
    (db.prepare('SELECT versao FROM migracoes_aplicadas').all() as { versao: number }[]).map((m) => m.versao),
  );

  for (const migracao of migracoes) {
    if (aplicadas.has(migracao.versao)) continue;
    const aplicar = db.transaction(() => {
      db.exec(migracao.sql);
      db.prepare('INSERT INTO migracoes_aplicadas (versao, nome) VALUES (?, ?)').run(migracao.versao, migracao.nome);
    });
    aplicar();
    console.log(`Migração ${migracao.versao} (${migracao.nome}) aplicada.`);
  }
}
