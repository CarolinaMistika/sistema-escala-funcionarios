import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirGerente, exigirLogin, type UsuarioSessao } from '../autenticacao.js';
import { ErroNegocio, naoEncontrado } from '../erros.js';
import { hoje, hhmmParaMinutos, formatarData } from '../motor/regrasTrabalhistas.js';
import { notificarGestao } from '../notificacoes.js';

/**
 * Ponto (SDD 2.4 / 5.7): 4 batidas quando o turno tem intervalo
 * (entrada → saída almoço → retorno → saída) ou 2 quando não tem
 * (entrada → saída). Cada batida grava o horário do SERVIDOR e o GPS
 * do navegador — que é só registrado, nunca bloqueia.
 */
export const rotasPonto = Router();

type TipoBatida = 'entrada' | 'saida_almoco' | 'retorno_almoco' | 'saida';
const TIPOS: TipoBatida[] = ['entrada', 'saida_almoco', 'retorno_almoco', 'saida'];

export const ROTULO_BATIDA: Record<TipoBatida, string> = {
  entrada: 'Entrada',
  saida_almoco: 'Saída para o almoço',
  retorno_almoco: 'Retorno do almoço',
  saida: 'Saída',
};

function usuarioAtual(req: Request): UsuarioSessao {
  return (req as Request & { usuario?: UsuarioSessao }).usuario as UsuarioSessao;
}

interface PontoLinha {
  id: number;
  funcionario_id: number;
  tipo: TipoBatida;
  batido_em: string;
  lat: number | null;
  lng: number | null;
  precisao_m: number | null;
  origem: string;
  registrado_por: number | null;
}

function apresentarPonto(p: PontoLinha) {
  return {
    id: p.id,
    tipo: p.tipo,
    rotulo: ROTULO_BATIDA[p.tipo],
    batidoEm: p.batido_em,
    local: p.lat !== null && p.lng !== null ? { lat: p.lat, lng: p.lng, precisaoM: p.precisao_m } : null,
    origem: p.origem,
  };
}

/** Sequência de batidas esperadas para o turno de hoje do funcionário. */
function diaDeHoje(funcionarioId: number) {
  const data = hoje();
  const dia = db
    .prepare(
      `SELECT e.status, e.turno_id, t.nome AS turno_nome, t.entrada, t.saida, t.intervalo_inicio, t.intervalo_fim
       FROM escala_dias e LEFT JOIN turnos t ON t.id = e.turno_id
       WHERE e.funcionario_id = ? AND e.data = ?`,
    )
    .get(funcionarioId, data) as
    | {
        status: string;
        turno_id: number | null;
        turno_nome: string | null;
        entrada: string | null;
        saida: string | null;
        intervalo_inicio: string | null;
        intervalo_fim: string | null;
      }
    | undefined;
  return { data, dia };
}

function batidasDe(funcionarioId: number, data: string): PontoLinha[] {
  return db
    .prepare("SELECT * FROM pontos WHERE funcionario_id = ? AND substr(batido_em, 1, 10) = ? ORDER BY batido_em")
    .all(funcionarioId, data) as PontoLinha[];
}

/** Tipos esperados hoje conforme o turno (com ou sem intervalo). */
function tiposEsperados(dia: ReturnType<typeof diaDeHoje>['dia']): TipoBatida[] {
  if (!dia || dia.status !== 'trabalha' || !dia.entrada || !dia.saida) return [];
  if (dia.intervalo_inicio && dia.intervalo_fim) return TIPOS;
  return ['entrada', 'saida'];
}

/** Situação de hoje para a tela "Marcar ponto". */
rotasPonto.get('/hoje', exigirLogin, (req, res) => {
  const usuario = usuarioAtual(req);
  if (!usuario.funcionarioId) {
    res.status(403).json({ codigo: 'SEM_VINCULO', mensagem: 'Seu usuário não está ligado a um cadastro de funcionário.' });
    return;
  }
  const { data, dia } = diaDeHoje(usuario.funcionarioId);
  const batidas = batidasDe(usuario.funcionarioId, data);
  const esperados = tiposEsperados(dia);
  const feitas = new Set(batidas.map((b) => b.tipo));
  const proxima = esperados.find((t) => !feitas.has(t)) ?? null;

  res.json({
    data,
    diaFormatado: formatarData(data),
    escala: dia
      ? {
          status: dia.status,
          turno: dia.turno_id ? { nome: dia.turno_nome, entrada: dia.entrada, saida: dia.saida, intervaloInicio: dia.intervalo_inicio, intervaloFim: dia.intervalo_fim } : null,
        }
      : null,
    batidas: batidas.map(apresentarPonto),
    proxima: proxima ? { tipo: proxima, rotulo: ROTULO_BATIDA[proxima] } : null,
    completo: proxima === null && esperados.length > 0,
  });
});

const esquemaBatida = z.object({
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  precisaoM: z.number().min(0).max(100000).nullable().optional(),
});

/** Bate a próxima batida esperada — o servidor decide qual é. */
rotasPonto.post('/batida', exigirLogin, (req, res) => {
  const usuario = usuarioAtual(req);
  if (!usuario.funcionarioId) {
    res.status(403).json({ codigo: 'SEM_VINCULO', mensagem: 'Seu usuário não está ligado a um cadastro de funcionário.' });
    return;
  }
  const dados = esquemaBatida.parse(req.body ?? {});
  const { data, dia } = diaDeHoje(usuario.funcionarioId);

  if (!dia || dia.status !== 'trabalha') {
    throw new ErroNegocio(400, 'DIA_SEM_TURNO', `Hoje (${formatarData(data)}) você não tem turno de trabalho na escala.`);
  }
  const esperados = tiposEsperados(dia);
  const batidas = batidasDe(usuario.funcionarioId, data);
  const feitas = new Set(batidas.map((b) => b.tipo));
  const proxima = esperados.find((t) => !feitas.has(t));
  if (!proxima) {
    throw new ErroNegocio(409, 'PONTO_COMPLETO', 'O ponto de hoje já está completo.');
  }

  // Trava anti-clique-duplo: 30s entre batidas (SDD: rate limiting no ponto).
  const ultima = batidas[batidas.length - 1];
  if (ultima && Date.now() - Date.parse(ultima.batido_em.replace(' ', 'T')) < 30_000) {
    throw new ErroNegocio(429, 'MUITO_RAPIDO', `A batida "${ROTULO_BATIDA[ultima.tipo]}" acabou de ser registrada. Espere alguns segundos.`);
  }

  const temLocal = dados.lat != null && dados.lng != null;
  const r = db
    .prepare("INSERT INTO pontos (funcionario_id, tipo, lat, lng, precisao_m, origem) VALUES (?, ?, ?, ?, ?, 'proprio')")
    .run(usuario.funcionarioId, proxima, temLocal ? dados.lat! : null, temLocal ? dados.lng! : null, dados.precisaoM ?? null);
  const criado = db.prepare('SELECT * FROM pontos WHERE id = ?').get(r.lastInsertRowid) as PontoLinha;
  res.status(201).json({ batida: apresentarPonto(criado), semLocalizacao: !temLocal });
});

/** Espelho do próprio ponto num mês. */
rotasPonto.get('/meu', exigirLogin, (req, res) => {
  const usuario = usuarioAtual(req);
  if (!usuario.funcionarioId) {
    res.status(403).json({ codigo: 'SEM_VINCULO', mensagem: 'Seu usuário não está ligado a um cadastro de funcionário.' });
    return;
  }
  const mes = z.string().regex(/^\d{4}-\d{2}$/).parse(req.query.mes);
  const linhas = db
    .prepare('SELECT * FROM pontos WHERE funcionario_id = ? AND substr(batido_em, 1, 7) = ? ORDER BY batido_em DESC')
    .all(usuario.funcionarioId, mes) as PontoLinha[];
  res.json({ batidas: linhas.map(apresentarPonto) });
});

// ---------- gestão: consulta e correção ----------

/** Batidas de um dia, todos os funcionários (visão do gerente). */
rotasPonto.get('/admin/dia', exigirGerente, (req, res) => {
  const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(req.query.data);
  const linhas = db
    .prepare(
      `SELECT p.*, f.nome AS funcionario_nome FROM pontos p
       JOIN funcionarios f ON f.id = p.funcionario_id
       WHERE substr(p.batido_em, 1, 10) = ? ORDER BY f.nome, p.batido_em`,
    )
    .all(data) as (PontoLinha & { funcionario_nome: string })[];
  res.json({ data, batidas: linhas.map((p) => ({ ...apresentarPonto(p), funcionarioId: p.funcionario_id, funcionarioNome: p.funcionario_nome, registradoPor: p.registrado_por })) });
});

const esquemaCorrecao = z.object({
  funcionarioId: z.number().int().positive(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tipo: z.enum(TIPOS as [TipoBatida, ...TipoBatida[]]),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM.'),
});

/** Registro/correção de batida pelo gerente (origem 'admin'). */
rotasPonto.post('/admin', exigirGerente, (req, res) => {
  const dados = esquemaCorrecao.parse(req.body);
  const funcionario = db.prepare('SELECT id, ativo FROM funcionarios WHERE id = ?').get(dados.funcionarioId) as
    | { id: number; ativo: number }
    | undefined;
  if (!funcionario || funcionario.ativo !== 1) throw naoEncontrado('Funcionário não encontrado.');

  const duplicada = db
    .prepare('SELECT id FROM pontos WHERE funcionario_id = ? AND tipo = ? AND substr(batido_em, 1, 10) = ?')
    .get(dados.funcionarioId, dados.tipo, dados.data);
  if (duplicada) throw new ErroNegocio(409, 'CONFLITO', 'Já existe essa batida nesse dia.');

  const r = db
    .prepare("INSERT INTO pontos (funcionario_id, tipo, batido_em, origem, registrado_por) VALUES (?, ?, ?, 'admin', ?)")
    .run(dados.funcionarioId, dados.tipo, `${dados.data} ${dados.hora}:00`, usuarioAtual(req).id);
  const criado = db.prepare('SELECT * FROM pontos WHERE id = ?').get(r.lastInsertRowid) as PontoLinha;
  res.status(201).json({ batida: apresentarPonto(criado) });
});

// ---------- alerta de ponto ausente (SDD: sem falta automática, só alerta) ----------

const MARGEM_ALERTA_MIN = 60;

/**
 * Verifica quem deveria ter batido a entrada e não bateu; avisa a gestão
 * uma única vez por pessoa por dia. Chamado pela rotina periódica.
 */
export function verificarPontosAusentes(): void {
  const data = hoje();
  const agora = new Date();
  const minutosAgora = agora.getHours() * 60 + agora.getMinutes();

  const linhas = db
    .prepare(
      `SELECT e.funcionario_id, f.nome, t.entrada
       FROM escala_dias e
       JOIN funcionarios f ON f.id = e.funcionario_id AND f.ativo = 1
       JOIN turnos t ON t.id = e.turno_id
       WHERE e.data = ? AND e.status = 'trabalha'`,
    )
    .all(data) as { funcionario_id: number; nome: string; entrada: string }[];

  for (const l of linhas) {
    if (hhmmParaMinutos(l.entrada) + MARGEM_ALERTA_MIN > minutosAgora) continue;
    const bateu = db
      .prepare("SELECT 1 FROM pontos WHERE funcionario_id = ? AND tipo = 'entrada' AND substr(batido_em, 1, 10) = ? LIMIT 1")
      .get(l.funcionario_id, data);
    if (bateu) continue;
    const jaAvisou = db
      .prepare(
        "SELECT 1 FROM notificacoes WHERE tipo = 'ponto_ausente' AND dados_json LIKE ? AND date(criado_em) = date(?, 'localtime') LIMIT 1",
      )
      .get(`%"funcionarioId":${l.funcionario_id}%`, data);
    if (jaAvisou) continue;
    notificarGestao('ponto_ausente', 'Ponto não batido', `${l.nome} não bateu a entrada de hoje (${formatarData(data)}). Verifique se é uma falta.`, {
      funcionarioId: l.funcionario_id,
      data,
    });
  }
}
