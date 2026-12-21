import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirGerente } from '../autenticacao.js';
import { ErroNegocio, naoEncontrado } from '../erros.js';
import { horizonteProjecao, projetarFuncionario, reaplicarMarcadores } from '../motor/geradorEscala.js';
import { hoje, somarDias } from '../motor/regrasTrabalhistas.js';
import { notificarGestao } from '../notificacoes.js';

/** Cadastro de funcionários e vínculo com padrões de escala. */
export const rotasFuncionarios = Router();

const dataSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato de data AAAA-MM-DD.');

const esquemaFuncionario = z.object({
  nome: z.string().trim().min(1, 'Informe o nome do funcionário.'),
  cargo: z.string().trim().default(''),
  telefone: z.string().trim().default(''),
  dataAdmissao: dataSchema.nullable().optional(),
  jornadaSemanalMin: z.number().int().min(60).max(5040).default(2640),
  jornadaDiariaMin: z.number().int().min(30).max(960).default(480),
  extrasDiariosMaxMin: z.number().int().min(0).max(480).default(120),
});

interface FuncionarioLinha {
  id: number;
  nome: string;
  cargo: string | null;
  telefone: string | null;
  foto: string | null;
  data_admissao: string | null;
  jornada_semanal_min: number;
  jornada_diaria_min: number;
  extras_diarios_max_min: number;
  usuario_id: number | null;
  ativo: number;
  criado_em: string;
}

function apresentar(f: FuncionarioLinha) {
  const vigente = db
    .prepare(
      `SELECT fe.padrao_id, fe.data_inicio, p.nome AS padrao_nome
       FROM funcionario_escalas fe JOIN padroes_escala p ON p.id = fe.padrao_id
       WHERE fe.funcionario_id = ? AND fe.ativo = 1 AND fe.data_fim IS NULL
       ORDER BY fe.data_inicio DESC LIMIT 1`,
    )
    .get(f.id) as { padrao_id: number; data_inicio: string; padrao_nome: string } | undefined;
  return {
    id: f.id,
    nome: f.nome,
    cargo: f.cargo,
    telefone: f.telefone,
    fotoUrl: f.foto ? `/api/funcionarios/${f.id}/foto` : null,
    dataAdmissao: f.data_admissao,
    jornadaSemanalMin: f.jornada_semanal_min,
    jornadaDiariaMin: f.jornada_diaria_min,
    extrasDiariosMaxMin: f.extras_diarios_max_min,
    usuarioId: f.usuario_id,
    ativo: f.ativo === 1,
    padraoAtual: vigente ? { id: vigente.padrao_id, nome: vigente.padrao_nome, desde: vigente.data_inicio } : null,
  };
}

function buscarFuncionario(id: number): FuncionarioLinha {
  const f = db.prepare('SELECT * FROM funcionarios WHERE id = ?').get(id) as FuncionarioLinha | undefined;
  if (!f) throw naoEncontrado('Funcionário não encontrado.');
  return f;
}

rotasFuncionarios.get('/', exigirGerente, (req, res) => {
  const incluirInativos = req.query.inativos === '1';
  const busca = typeof req.query.q === 'string' ? `%${req.query.q}%` : null;
  const linhas = db
    .prepare(
      `SELECT * FROM funcionarios
       WHERE ${incluirInativos ? '1=1' : 'ativo = 1'} ${busca ? 'AND nome LIKE ? COLLATE NOCASE' : ''}
       ORDER BY nome`,
    )
    .all(...(busca ? [busca] : [])) as FuncionarioLinha[];
  res.json({ funcionarios: linhas.map(apresentar) });
});

rotasFuncionarios.get('/:id', exigirGerente, (req, res) => {
  res.json({ funcionario: apresentar(buscarFuncionario(Number(req.params.id))) });
});

rotasFuncionarios.post('/', exigirGerente, (req, res) => {
  const dados = esquemaFuncionario.parse(req.body);
  const r = db
    .prepare(
      `INSERT INTO funcionarios (nome, cargo, telefone, data_admissao, jornada_semanal_min, jornada_diaria_min, extras_diarios_max_min)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      dados.nome,
      dados.cargo || null,
      dados.telefone || null,
      dados.dataAdmissao ?? null,
      dados.jornadaSemanalMin,
      dados.jornadaDiariaMin,
      dados.extrasDiariosMaxMin,
    );
  const criado = buscarFuncionario(Number(r.lastInsertRowid));
  res.status(201).json({ funcionario: apresentar(criado) });
});

rotasFuncionarios.put('/:id', exigirGerente, (req, res) => {
  const f = buscarFuncionario(Number(req.params.id));
  const dados = esquemaFuncionario.parse(req.body);
  db.prepare(
    `UPDATE funcionarios SET nome = ?, cargo = ?, telefone = ?, data_admissao = ?,
     jornada_semanal_min = ?, jornada_diaria_min = ?, extras_diarios_max_min = ?,
     atualizado_em = datetime('now', 'localtime') WHERE id = ?`,
  ).run(
    dados.nome,
    dados.cargo || null,
    dados.telefone || null,
    dados.dataAdmissao ?? null,
    dados.jornadaSemanalMin,
    dados.jornadaDiariaMin,
    dados.extrasDiariosMaxMin,
    f.id,
  );
  res.json({ funcionario: apresentar(buscarFuncionario(f.id)) });
});

rotasFuncionarios.post('/:id/alternar-ativo', exigirGerente, (req, res) => {
  const f = buscarFuncionario(Number(req.params.id));
  const novo = f.ativo === 1 ? 0 : 1;
  const transacao = db.transaction(() => {
    db.prepare("UPDATE funcionarios SET ativo = ?, atualizado_em = datetime('now', 'localtime') WHERE id = ?").run(novo, f.id);
    if (novo === 0) {
      // Encerra a vigência do padrão; a escala projetada no futuro some.
      db.prepare("UPDATE funcionario_escalas SET data_fim = ?, ativo = 0 WHERE funcionario_id = ? AND ativo = 1 AND data_fim IS NULL").run(
        hoje(),
        f.id,
      );
      db.prepare("DELETE FROM escala_dias WHERE funcionario_id = ? AND data > ? AND origem = 'padrao'").run(f.id, hoje());
    }
  });
  transacao();
  res.json({ ativo: novo === 1 });
});

const esquemaPadraoFuncionario = z.object({
  padraoId: z.number().int().positive(),
  dataInicio: dataSchema,
});

/** Vincula/troca o padrão do funcionário e projeta a escala a partir do início. */
rotasFuncionarios.put('/:id/padrao', exigirGerente, (req, res) => {
  const f = buscarFuncionario(Number(req.params.id));
  const dados = esquemaPadraoFuncionario.parse(req.body);
  const padrao = db.prepare('SELECT id, nome, ativo FROM padroes_escala WHERE id = ?').get(dados.padraoId) as
    | { id: number; nome: string; ativo: number }
    | undefined;
  if (!padrao || padrao.ativo !== 1) throw new ErroNegocio(400, 'VALIDACAO_FALHOU', 'Padrão de escala não encontrado ou desativado.');

  const transacao = db.transaction(() => {
    // Encerra a vigência atual na véspera do novo início.
    db.prepare(
      "UPDATE funcionario_escalas SET data_fim = ? WHERE funcionario_id = ? AND ativo = 1 AND data_fim IS NULL",
    ).run(somarDias(dados.dataInicio, -1), f.id);
    db.prepare('INSERT INTO funcionario_escalas (funcionario_id, padrao_id, data_inicio) VALUES (?, ?, ?)').run(
      f.id,
      dados.padraoId,
      dados.dataInicio,
    );
    // Remove a projeção automática futura para gerar de novo com o novo padrão.
    db.prepare("DELETE FROM escala_dias WHERE funcionario_id = ? AND data >= ? AND origem = 'padrao'").run(f.id, dados.dataInicio);
    projetarFuncionario(f.id, dados.dataInicio, horizonteProjecao());
    reaplicarMarcadores(f.id, dados.dataInicio, horizonteProjecao());
  });
  transacao();

  notificarGestao('escala_mudou', 'Padrão de escala alterado', `${f.nome} agora segue o padrão "${padrao.nome}" desde ${dados.dataInicio}.`, {
    funcionarioId: f.id,
  });
  res.json({ funcionario: apresentar(buscarFuncionario(f.id)) });
});

const esquemaFerias = z.object({
  dataInicio: dataSchema,
  dataFim: dataSchema,
});

/** Lançamento direto de férias pelo dono/gerente (SDD 2.8). */
rotasFuncionarios.post('/:id/ferias', exigirGerente, (req, res) => {
  const f = buscarFuncionario(Number(req.params.id));
  const dados = esquemaFerias.parse(req.body);
  if (dados.dataFim < dados.dataInicio) {
    throw new ErroNegocio(400, 'VALIDACAO_FALHOU', 'O fim das férias não pode ser antes do início.');
  }
  const conflito = db
    .prepare('SELECT COUNT(*) AS total FROM ferias WHERE funcionario_id = ? AND NOT (data_fim < ? OR data_inicio > ?)')
    .get(f.id, dados.dataInicio, dados.dataFim) as { total: number };
  if (conflito.total > 0) throw new ErroNegocio(409, 'CONFLITO', 'Já existem férias registradas nesse período.');

  let buracos = 0;
  const transacao = db.transaction(() => {
    db.prepare("INSERT INTO ferias (funcionario_id, data_inicio, data_fim, origem) VALUES (?, ?, ?, 'admin')").run(
      f.id,
      dados.dataInicio,
      dados.dataFim,
    );
    // Dias trabalhados viram buraco de cobertura; folgas só ganham o rótulo.
    const dias = db
      .prepare('SELECT id, status FROM escala_dias WHERE funcionario_id = ? AND data BETWEEN ? AND ?')
      .all(f.id, dados.dataInicio, dados.dataFim) as { id: number; status: string }[];
    for (const dia of dias) {
      if (dia.status === 'trabalha') {
        db.prepare("UPDATE escala_dias SET status = 'sem_cobertura', ausencia_tipo = 'ferias', atualizado_em = datetime('now', 'localtime') WHERE id = ?").run(dia.id);
        buracos++;
      }
    }
    // reaplicarMarcadores respeita 'sem_cobertura' e rotula as folgas como 'ferias'.
    reaplicarMarcadores(f.id, dados.dataInicio, dados.dataFim);
  });
  transacao();
  if (buracos > 0) {
    notificarGestao('sem_cobertura', 'Férias lançadas com buracos', `Férias de ${f.nome}: ${buracos} dia(s) ficaram sem cobertura.`, {
      funcionarioId: f.id,
      buracos,
    });
  }
  res.status(201).json({ ok: true, buracos });
});

rotasFuncionarios.get('/:id/ferias', exigirGerente, (req, res) => {
  const f = buscarFuncionario(Number(req.params.id));
  const ferias = db
    .prepare('SELECT id, data_inicio AS dataInicio, data_fim AS dataFim, origem FROM ferias WHERE funcionario_id = ? ORDER BY data_inicio DESC')
    .all(f.id);
  res.json({ ferias });
});
