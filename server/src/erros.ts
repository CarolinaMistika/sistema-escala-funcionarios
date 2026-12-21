import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

/**
 * Padrão de erro da API (SDD 10.6):
 * - codigo: identificador estável do erro;
 * - mensagem: texto simples em português, adequado para ser falado;
 * - detalhes: validações por campo, quando houver.
 */
export interface ErroPadrao {
  codigo: string;
  mensagem: string;
  detalhes?: Record<string, string>;
}

export class ErroNegocio extends Error {
  constructor(
    public readonly statusHttp: number,
    public readonly codigo: string,
    mensagem: string,
    public readonly detalhes?: Record<string, string>,
  ) {
    super(mensagem);
  }
}

export function naoEncontrado(mensagem: string): ErroNegocio {
  return new ErroNegocio(404, 'NAO_ENCONTRADO', mensagem);
}

export function validacaoFalhou(detalhes: Record<string, string>): ErroNegocio {
  return new ErroNegocio(400, 'VALIDACAO_FALHOU', 'Verifique os campos informados.', detalhes);
}

export function middlewareErros(
  erro: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (erro instanceof ErroNegocio) {
    const corpo: ErroPadrao = { codigo: erro.codigo, mensagem: erro.message, detalhes: erro.detalhes };
    res.status(erro.statusHttp).json(corpo);
    return;
  }

  if (erro instanceof ZodError) {
    const detalhes: Record<string, string> = {};
    for (const problema of erro.issues) {
      const campo = problema.path.join('.') || 'corpo';
      if (!detalhes[campo]) detalhes[campo] = problema.message;
    }
    res.status(400).json({ codigo: 'VALIDACAO_FALHOU', mensagem: 'Verifique os campos informados.', detalhes });
    return;
  }

  // Conflito de unicidade do SQLite (ex.: nome duplicado)
  if (erro instanceof Error && erro.message.includes('UNIQUE constraint failed')) {
    res.status(409).json({ codigo: 'CONFLITO', mensagem: 'Já existe um registro com esses dados.' });
    return;
  }

  console.error('Erro inesperado:', erro);
  res.status(500).json({ codigo: 'ERRO_INTERNO', mensagem: 'Ocorreu um erro inesperado. Tente novamente.' });
}
