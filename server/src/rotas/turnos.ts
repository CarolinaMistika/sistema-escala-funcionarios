import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirGerente } from '../autenticacao.js';
import { ErroNegocio, naoEncontrado } from '../erros.js';
import { hhmmParaMinutos, duracaoTrabalhoMin } from '../motor/regrasTrabalhistas.js';

/**
 * Turnos: modelos de horário usados nos padrões de escala
 * (entrada, intervalo opcional, saída e cor do calendário).
 */
export const rotasTurnos = Router();

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use o formato HH:MM, por exemplo 08:00.');

const esquemaTurno = z
  .object({
    nome: z.string().trim().min(1, 'Informe o nome do turno.'),
    entrada: hhmm,
    saida: hhmm,
    intervaloInicio: hhmm.nullable().optional(),
    intervaloFim: hhmm.nullable().optional(),
    cor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida.').default('#1447e6'),
  })
  .refine((d) => (d.intervaloInicio == null) === (d.intervaloFim == null), {
    message: 'Informe o início e o fim do intervalo, ou deixe os dois vazios.',
    path: ['intervaloInicio'],
  });

interface TurnoLinha {
  id: number;
  nome: string;
  entrada: string;
  saida: string;
  intervalo_inicio: string | null;
  intervalo_fim: string | null;
  cor: string;
  ativo: number;
}

function apresentar(t: TurnoLinha) {
  return {
    id: t.id,
    nome: t.nome,
    entrada: t.entrada,
    saida: t.saida,
    intervaloInicio: t.intervalo_inicio,
    intervaloFim: t.intervalo_fim,
    cor: t.cor,
    ativo: t.ativo === 1,
    duracaoMin: duracaoTrabalhoMin(t),
  };
}

function validarTurno(dados: z.infer<typeof esquemaTurno>): void {
  const dur = duracaoTrabalhoMin({
    entrada: dados.entrada,
    saida: dados.saida,
    intervalo_inicio: dados.intervaloInicio ?? null,
    intervalo_fim: dados.intervaloFim ?? null,
  });
  if (dur <= 0) throw new ErroNegocio(400, 'VALIDACAO_FALHOU', 'O turno precisa ter tempo de trabalho maior que zero.');
  if (dur > 960) throw new ErroNegocio(400, 'VALIDACAO_FALHOU', 'Um turno com mais de 16 horas de trabalho não é permitido.');
  if (dados.intervaloInicio && dados.intervaloFim) {
    const ini = hhmmParaMinutos(dados.intervaloInicio);
    let fim = hhmmParaMinutos(dados.intervaloFim);
    if (fim <= ini) fim += 1440;
    if (fim - ini > 480) throw new ErroNegocio(400, 'VALIDACAO_FALHOU', 'O intervalo não pode passar de 8 horas.');
  }
}

rotasTurnos.get('/', (req, res) => {
  const incluirInativos = req.query.inativos === '1';
  const turnos = db
    .prepare(`SELECT * FROM turnos ${incluirInativos ? '' : 'WHERE ativo = 1'} ORDER BY nome`)
    .all() as TurnoLinha[];
  res.json({ turnos: turnos.map(apresentar) });
});

rotasTurnos.post('/', exigirGerente, (req, res) => {
  const dados = esquemaTurno.parse(req.body);
  validarTurno(dados);
  const r = db
    .prepare('INSERT INTO turnos (nome, entrada, saida, intervalo_inicio, intervalo_fim, cor) VALUES (?, ?, ?, ?, ?, ?)')
    .run(dados.nome, dados.entrada, dados.saida, dados.intervaloInicio ?? null, dados.intervaloFim ?? null, dados.cor);
  const criado = db.prepare('SELECT * FROM turnos WHERE id = ?').get(r.lastInsertRowid) as TurnoLinha;
  res.status(201).json({ turno: apresentar(criado) });
});

rotasTurnos.put('/:id', exigirGerente, (req, res) => {
  const id = Number(req.params.id);
  const existente = db.prepare('SELECT * FROM turnos WHERE id = ?').get(id) as TurnoLinha | undefined;
  if (!existente) throw naoEncontrado('Turno não encontrado.');
  const dados = esquemaTurno.parse(req.body);
  validarTurno(dados);
  db.prepare(
    "UPDATE turnos SET nome = ?, entrada = ?, saida = ?, intervalo_inicio = ?, intervalo_fim = ?, cor = ?, atualizado_em = datetime('now', 'localtime') WHERE id = ?",
  ).run(dados.nome, dados.entrada, dados.saida, dados.intervaloInicio ?? null, dados.intervaloFim ?? null, dados.cor, id);
  const atualizado = db.prepare('SELECT * FROM turnos WHERE id = ?').get(id) as TurnoLinha;
  res.json({ turno: apresentar(atualizado) });
});

rotasTurnos.post('/:id/alternar-ativo', exigirGerente, (req, res) => {
  const id = Number(req.params.id);
  const turno = db.prepare('SELECT ativo FROM turnos WHERE id = ?').get(id) as { ativo: number } | undefined;
  if (!turno) throw naoEncontrado('Turno não encontrado.');
  const novo = turno.ativo === 1 ? 0 : 1;
  db.prepare("UPDATE turnos SET ativo = ?, atualizado_em = datetime('now', 'localtime') WHERE id = ?").run(novo, id);
  res.json({ ativo: novo === 1 });
});
