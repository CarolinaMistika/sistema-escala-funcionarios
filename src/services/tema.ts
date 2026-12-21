import { api } from './api';

/**
 * Cores do sistema por FUNÇÃO. Cada função recolore uma escala do Tailwind,
 * então qualquer tela que use essa escala acompanha a troca:
 *
 *   primaria -> azul     ação principal e navegação (menu lateral, "Cadastrar", "Buscar")
 *   sucesso  -> verde    confirmar, salvar, concluir, pagar, imprimir
 *   perigo   -> vermelho desativar, remover, reduzir estoque
 *   aviso    -> âmbar    atenção: vender sem estoque, redefinir senha, desbloquear
 *
 * A cor escolhida vale como o tom 700 (cor dos botões, com texto branco);
 * os demais tons (50 a 950) são gerados a partir dela.
 */

export type PapelCor = 'primaria' | 'sucesso' | 'perigo' | 'aviso';
export type CoresTema = Record<PapelCor, string | null>;

export const PAPEIS: PapelCor[] = ['primaria', 'sucesso', 'perigo', 'aviso'];

const ESCALA_TAILWIND: Record<PapelCor, string> = {
  primaria: 'blue',
  sucesso: 'green',
  perigo: 'red',
  aviso: 'yellow',
};

/** Cores padrão do sistema (tom 700 da paleta do Tailwind). */
export const CORES_PADRAO: Record<PapelCor, string> = {
  primaria: '#1447e6',
  sucesso: '#008236',
  perigo: '#c10007',
  aviso: '#a65f00',
};

export const TEMA_VAZIO: CoresTema = { primaria: null, sucesso: null, perigo: null, aviso: null };

const TONS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
const CHAVE_CACHE = 'escala-tema';

/** Contraste mínimo (WCAG AA para texto normal) entre o tom 700 e o texto branco dos botões. */
export const CONTRASTE_MINIMO = 4.5;
/** Distância mínima entre duas funções, para não confundir botões de funções diferentes. */
const DISTANCIA_MINIMA = 90;

function hexParaRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbParaHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
}

function hexParaHsl(hex: string): [number, number, number] {
  const [r, g, b] = hexParaRgb(hex).map((x) => x / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l * 100];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s * 100, l * 100];
}

function hslParaHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const lum = l / 100;
  const c = (1 - Math.abs(2 * lum - 1)) * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lum - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return rgbParaHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function luminancia(hex: string): number {
  const [r, g, b] = hexParaRgb(hex).map((x) => {
    const v = x / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste entre a cor e o branco (1 a 21). */
export function contrasteComBranco(hex: string): number {
  return 1.05 / (luminancia(hex) + 0.05);
}

function distancia(a: string, b: string): number {
  const [r1, g1, b1] = hexParaRgb(a);
  const [r2, g2, b2] = hexParaRgb(b);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

/** Gera os tons 50 a 950 tendo a cor escolhida como o tom 700. */
export function gerarEscala(base: string): Record<number, string> {
  const [h, s, l] = hexParaHsl(base);
  const claros: Record<number, number> = { 50: 97, 100: 94, 200: 87, 300: 78, 400: 66, 500: 55 };
  const escala: Record<number, string> = {};
  for (const tom of TONS) {
    let luz: number;
    let sat = s;
    if (tom in claros) {
      luz = Math.max(claros[tom], l + (600 - tom) / 100 * 4 + 6);
      sat = tom <= 200 ? Math.min(s, 85) : s;
    } else if (tom === 600) luz = l + 6;
    else if (tom === 700) luz = l;
    else if (tom === 800) luz = Math.max(l - 8, 8);
    else if (tom === 900) luz = Math.max(l - 15, 6);
    else luz = Math.max(l - 22, 4);
    escala[tom] = tom === 700 ? base.toLowerCase() : hslParaHex(h, sat, Math.min(luz, 98));
  }
  return escala;
}

/** Valida o conjunto de cores; devolve a mensagem do problema ou null se estiver tudo certo. */
export function validarTema(cores: CoresTema): string | null {
  const efetivas = PAPEIS.map((p) => ({ papel: p, hex: cores[p] ?? CORES_PADRAO[p] }));
  for (const { papel, hex } of efetivas) {
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return 'Cor inválida.';
    if (contrasteComBranco(hex) < CONTRASTE_MINIMO) {
      return `A cor de "${ROTULOS_PAPEL[papel]}" é clara demais: o texto branco dos botões ficaria difícil de ler. Escolha uma cor mais escura.`;
    }
  }
  for (let i = 0; i < efetivas.length; i++) {
    for (let j = i + 1; j < efetivas.length; j++) {
      if (distancia(efetivas[i].hex, efetivas[j].hex) < DISTANCIA_MINIMA) {
        return `As cores de "${ROTULOS_PAPEL[efetivas[i].papel]}" e "${ROTULOS_PAPEL[efetivas[j].papel]}" estão parecidas demais. Cada função precisa de uma cor bem diferente para não confundir.`;
      }
    }
  }
  return null;
}

export const ROTULOS_PAPEL: Record<PapelCor, string> = {
  primaria: 'Principal',
  sucesso: 'Confirmar',
  perigo: 'Perigo',
  aviso: 'Atenção',
};

/** Aplica as cores na página. Cor nula volta ao padrão do sistema. */
export function aplicarTema(cores: CoresTema): void {
  const raiz = document.documentElement.style;
  for (const papel of PAPEIS) {
    const escala = ESCALA_TAILWIND[papel];
    const base = cores[papel];
    if (!base || !/^#[0-9a-fA-F]{6}$/.test(base)) {
      for (const tom of TONS) raiz.removeProperty(`--color-${escala}-${tom}`);
      continue;
    }
    const gerada = gerarEscala(base);
    for (const tom of TONS) raiz.setProperty(`--color-${escala}-${tom}`, gerada[tom]);
  }
}

function lerCache(): CoresTema {
  try {
    return { ...TEMA_VAZIO, ...JSON.parse(localStorage.getItem(CHAVE_CACHE) ?? '{}') };
  } catch {
    return TEMA_VAZIO;
  }
}

/** Aplica o último tema conhecido imediatamente, evitando piscar as cores padrão. */
export function aplicarTemaEmCache(): void {
  aplicarTema(lerCache());
}

/** Busca o tema salvo no servidor, aplica e guarda no navegador. */
export async function carregarTema(): Promise<CoresTema> {
  try {
    const dados = await api.get<{ cores: Partial<CoresTema> }>('/api/configuracoes/tema');
    const cores = { ...TEMA_VAZIO, ...dados.cores };
    localStorage.setItem(CHAVE_CACHE, JSON.stringify(cores));
    aplicarTema(cores);
    return cores;
  } catch {
    return lerCache();
  }
}

export async function salvarTema(cores: CoresTema): Promise<void> {
  await api.put('/api/configuracoes/tema', { cores });
  localStorage.setItem(CHAVE_CACHE, JSON.stringify(cores));
  aplicarTema(cores);
}
