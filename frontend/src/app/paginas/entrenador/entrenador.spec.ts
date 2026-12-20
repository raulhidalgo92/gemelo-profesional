// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  EntrenadorService,
  haceCuanto,
  nota,
  OpcionesEntrenador,
  OpcionPractica,
  Practica,
  ResultadoPractica as Resultado,
} from '../../nucleo/entrenador.service';
import { aPcm16, Detector } from './conversacion';
import { EntrenadorPagina } from './entrenador';
import { SesionService } from '../../nucleo/sesion.service';
import { compas } from './mensaje';
import { PracticaPagina } from './practica';
import { enumerar, ResultadoPractica } from './resultado';

describe('ayudas del Entrenador', () => {
  it('escribe la nota con coma y sin decimales de sobra', () => {
    expect(nota(3.4)).toBe('3,4');
    expect(nota(3)).toBe('3');
  });

  it('dice hace cuánto se practicó', () => {
    const hoy = new Date(2026, 11, 16, 10);
    expect(haceCuanto('2026-12-16T08:00:00', hoy)).toBe('hoy');
    expect(haceCuanto('2026-12-15T23:00:00', hoy)).toBe('ayer');
    expect(haceCuanto('2026-12-12T10:00:00', hoy)).toBe('hace 4 días');
    expect(haceCuanto('2026-12-01T10:00:00', hoy)).toBe('hace 2 semanas');
    expect(haceCuanto('2026-09-01T10:00:00', hoy)).toBe('hace 3 meses');
  });

  it('pasa la voz del micrófono a 16 kHz y 16 bits', () => {
    const muestras = new Float32Array(48).fill(0.5);
    muestras[0] = 2; // satura sin desbordar
    const pcm = aPcm16(muestras, 48000);
    expect(pcm.length).toBe(16);
    expect(pcm[1]).toBe(Math.floor(0.5 * 0x7fff));
    expect(pcm[0]).toBe(0x7fff);
  });

  it('detecta cuándo empiezas y terminas de hablar', () => {
    const d = new Detector(3, 5);
    const oir = (rms: number, veces: number, entrenador = false) =>
      Array.from({ length: veces }, () => d.oir(rms, entrenador)).filter(Boolean);
    expect(oir(0.004, 20)).toEqual([]); // ruido de fondo
    expect(oir(0.1, 2)).toEqual([]); // un golpe no es hablar
    expect(oir(0.004, 1)).toEqual([]);
    expect(oir(0.1, 3)).toEqual(['empieza']);
    expect(oir(0.004, 4)).toEqual([]); // una pausa corta no termina
    expect(oir(0.1, 1)).toEqual([]);
    expect(oir(0.004, 5)).toEqual(['termina']);
    // Mientras habla el entrenador hace falta más volumen (su voz puede colarse)
    expect(oir(0.025, 5, true)).toEqual([]);
    expect(oir(0.025, 3)).toEqual(['empieza']);
    expect(oir(0.004, 5)).toEqual(['termina']);
    // ... y hablar más rato: un ruido suelto no le corta
    const c = new Detector(3, 5, 8);
    expect(Array.from({ length: 6 }, () => c.oir(0.2, true)).filter(Boolean)).toEqual([]);
    expect(Array.from({ length: 8 }, () => c.oir(0.2, true)).filter(Boolean)).toEqual(['empieza']);
  });

  it('enumera con «y» al final', () => {
    expect(enumerar(['a'])).toBe('a');
    expect(enumerar(['a', 'b', 'c'])).toBe('a, b y c');
  });

  it('pausa más tras un punto que tras una palabra', () => {
    const t = compas(['Hola.', 'Vamos', 'allá']);
    expect(t[0]).toBe(0);
    expect(t[1] - t[0]).toBeGreaterThan(t[2] - t[1]);
  });
});

const RESULTADO: Resultado = {
  titular: 'Buen dominio de las NIIF',
  detalle: 'Concreta más el resultado.',
  completa: true,
  nota: 3.8,
  nivel: null,
  demostradas: ['normas internacionales de información financiera'],
  nivel_al_gemelo: null,
  preguntas: Array.from({ length: 5 }, (_, i) => ({
    pregunta: `¿Pregunta ${i + 1}?`,
    tema: `Tema ${i + 1}`,
    criterios: i === 0 ? [true, true, false, false] : [true, true, true, true],
    puntuacion: 4,
    consejo: 'Para mejorar: di el resultado.',
  })),
};

function practica(respondidas: number, extra: Partial<Practica> = {}): Practica {
  const turnos: Practica['turnos'] = [];
  for (let n = 0; n <= Math.min(respondidas, 4); n++) {
    turnos.push({ rol: 'entrenador', texto: `¿Pregunta ${n + 1}?`, n, previo: false, voto: null });
    if (n < respondidas) {
      turnos.push({ rol: 'usuario', texto: `Respuesta ${n + 1}`, n, previo: false, voto: null });
    }
  }
  if (respondidas >= 5) {
    turnos.push({ rol: 'entrenador', texto: 'Gracias.', n: null, previo: false, voto: null });
  }
  return {
    id: 7,
    tipo: 'competencia',
    referencia: 'uri:niif',
    titulo: 'normas internacionales de información financiera',
    estado: 'en_curso',
    respondidas,
    total: 5,
    turnos,
    resultado: null,
    ...extra,
  };
}

const OPCIONES: OpcionesEntrenador = {
  destino: 'Analista contable',
  practicadas: 0,
  demostradas: 0,
  en_curso: 0,
  ofertas: [],
  formaciones: [],
  competencias: [
    {
      tipo: 'competencia',
      referencia: 'uri:niif',
      titulo: 'normas internacionales de información financiera',
      detalle: 'Te falta',
      empresa: null,
      horas: null,
      estado: 'falta',
      ultima: null,
    },
  ],
};

describe('PracticaPagina', () => {
  let parametros: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let consulta: Record<string, string>;
  let servicio: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    consulta = { tipo: 'competencia', ref: 'uri:niif' };
    servicio = {
      opciones: vi.fn(() => of(OPCIONES)),
      empezar: vi.fn(() => of(practica(0))),
      practica: vi.fn(() => of(practica(1))),
      responder: vi.fn(() => of(practica(2))),
      terminar: vi.fn(() => of(practica(5, { estado: 'terminada', resultado: RESULTADO }))),
      votar: vi.fn(() => of(undefined)),
      transcribir: vi.fn(() => of('Lo que he dicho')),
      urlVivo: vi.fn((id: number) => `/api/entrenador/practicas/${id}/vivo`),
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Un micrófono de mentira: graba «audio» y, si no hay permiso, falla */
  function microfono(permiso = true) {
    const pistas = { stop: vi.fn() };
    class GrabadorFalso {
      static isTypeSupported = () => true;
      state = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['audio'], { type: 'audio/webm' }) });
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', GrabadorFalso);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(() =>
          permiso
            ? Promise.resolve({ getTracks: () => [pistas] })
            : Promise.reject(new Error('NotAllowedError')),
        ),
      },
    });
    return pistas;
  }

  function crear(id = 'nueva') {
    parametros = new BehaviorSubject(convertToParamMap({ id }));
    TestBed.configureTestingModule({
      imports: [PracticaPagina],
      providers: [
        provideRouter([]),
        { provide: EntrenadorService, useValue: servicio },
        { provide: SesionService, useValue: { usuario: signal({ nombre: 'Laura Gómez' }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: parametros,
            snapshot: { queryParamMap: convertToParamMap(consulta) },
          },
        },
      ],
    });
    const router = TestBed.inject(Router);
    const navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(PracticaPagina);
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement, navegar };
  }

  it('sin tipo o referencia vuelve al Entrenador', () => {
    consulta = {};
    const { navegar } = crear();
    expect(navegar).toHaveBeenCalledWith(['/entrenador'], { replaceUrl: true });
  });

  it('nueva: la antesala saluda por el nombre, con el título (buscado si se recarga)', () => {
    const { el } = crear();
    expect(el.querySelector('.antesala h2')?.textContent).toContain('Hola, Laura');
    expect(el.querySelector('.antesala b')?.textContent).toContain(
      'Normas internacionales de información financiera',
    );
    // La caja ya está: escribir también empieza
    expect(el.querySelector('.respuesta textarea')).not.toBeNull();
  });

  it('en la antesala, lo que escribes empieza la conversación', () => {
    const { f, el } = crear();
    const caja = el.querySelector<HTMLTextAreaElement>('.caja textarea')!;
    caja.value = 'Estoy algo nerviosa';
    caja.dispatchEvent(new Event('input'));
    f.detectChanges();
    el.querySelector<HTMLButtonElement>('.enviar')!.click();
    f.detectChanges();
    expect(servicio['empezar']).toHaveBeenCalledWith(
      'competencia',
      'uri:niif',
      false,
      'Estoy algo nerviosa',
    );
    expect(el.querySelector('.msg.yo')?.textContent).toContain('Estoy algo nerviosa');
  });

  it('en la antesala, el menú también ofrece terminar (y avisa)', () => {
    const { f, el } = crear();
    el.querySelector<HTMLButtonElement>('.titulo-menu')!.click();
    f.detectChanges();
    const opciones = [...el.querySelectorAll('.menu [role=menuitem]')].map((x) =>
      x.textContent?.trim(),
    );
    // Sin empezar, no hay nada que empezar de nuevo
    expect(opciones).toEqual(['Terminar y ver resultado', 'Volver al Entrenador']);
    el.querySelectorAll<HTMLButtonElement>('.menu [role=menuitem]')[0].click();
    f.detectChanges();
    expect(el.querySelector('.aviso-flotante')?.textContent).toContain('al menos a una');
  });

  it('«¿Qué me vas a preguntar?» empieza con la previa y abre la práctica', async () => {
    const { f, el, navegar } = crear();
    const botones = el.querySelectorAll<HTMLButtonElement>('.ideas button');
    botones[1].click();
    f.detectChanges();
    expect(servicio['empezar']).toHaveBeenCalledWith('competencia', 'uri:niif', true, undefined);
    expect(el.querySelector('.msg.yo')?.textContent).toContain('¿Qué me vas a preguntar?');
    await vi.advanceTimersByTimeAsync(800);
    f.detectChanges();
    expect(navegar).toHaveBeenCalledWith(['/entrenador/practica', 7], { replaceUrl: true });
    expect(el.querySelector('app-mensaje-entrenador')?.textContent?.replace(/\s+/g, ' ')).toContain(
      '¿Pregunta 1?',
    );
  });

  it('responde: muestra lo enviado, espera y escribe la siguiente pregunta', async () => {
    const { f, el } = crear('7');
    const caja = el.querySelector<HTMLTextAreaElement>('.caja textarea')!;
    caja.value = 'Apliqué la NIIF 16';
    caja.dispatchEvent(new Event('input'));
    f.detectChanges();
    el.querySelector<HTMLButtonElement>('.enviar')!.click();
    f.detectChanges();
    expect(servicio['responder']).toHaveBeenCalledWith(7, 'Apliqué la NIIF 16', undefined, false);
    expect(el.querySelector('.pensando')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(800);
    f.detectChanges();
    expect(el.querySelector('.pensando')).toBeNull();
    expect(el.querySelectorAll('app-mensaje-entrenador').length).toBe(3);
  });

  it('si falla el envío, devuelve el texto a la caja y avisa', async () => {
    servicio['responder'] = vi.fn(() => throwError(() => new Error('red')));
    const { f, el } = crear('7');
    const caja = el.querySelector<HTMLTextAreaElement>('.caja textarea')!;
    caja.value = 'Mi respuesta';
    caja.dispatchEvent(new Event('input'));
    f.detectChanges();
    el.querySelector<HTMLButtonElement>('.enviar')!.click();
    await vi.advanceTimersByTimeAsync(800);
    f.detectChanges();
    expect(el.querySelector<HTMLTextAreaElement>('.caja textarea')!.value).toBe('Mi respuesta');
    expect(el.querySelector('.aviso-flotante')?.textContent).toContain('No hemos podido enviar');
  });

  it('cerrada sin valorar: valora y la tarjeta lleva al resultado', () => {
    servicio['practica'] = vi.fn(() => of(practica(5)));
    const { f, el } = crear('7');
    f.detectChanges();
    expect(servicio['terminar']).toHaveBeenCalledWith(7);
    expect(el.querySelector('.respuesta')).toBeNull();
    const cierre = el.querySelector<HTMLButtonElement>('.cierre')!;
    expect(cierre.textContent).toContain('Tu resultado');
    expect(cierre.textContent).toContain('pasa a demostrada');
    cierre.click();
    f.detectChanges();
    expect(el.querySelector('app-resultado-practica')).not.toBeNull();
  });

  it('si la valoración falla, la tarjeta permite reintentar', () => {
    servicio['practica'] = vi.fn(() => of(practica(5)));
    servicio['terminar'] = vi.fn(() => throwError(() => new Error('ia')));
    const { f, el } = crear('7');
    f.detectChanges();
    const cierre = el.querySelector<HTMLButtonElement>('.cierre')!;
    expect(cierre.textContent).toContain('No hemos podido preparar tu valoración');
    cierre.click();
    expect(servicio['terminar']).toHaveBeenCalledTimes(2);
  });

  it('terminada: abre directamente el resultado', () => {
    servicio['practica'] = vi.fn(() =>
      of(practica(5, { estado: 'terminada', resultado: RESULTADO })),
    );
    const { el } = crear('7');
    expect(el.querySelector('app-resultado-practica h2')?.textContent).toContain(
      'Buen dominio de las NIIF',
    );
  });

  it('votar marca la pregunta y lo guarda', () => {
    const { f, el } = crear('7');
    el.querySelector<HTMLButtonElement>('[aria-label="Buena pregunta"]')!.click();
    f.detectChanges();
    expect(servicio['votar']).toHaveBeenCalledWith(7, 0, 'si');
    expect(el.querySelector('[aria-label="Buena pregunta"]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('dictar: escucha en tu turno, transcribe y lo envía marcado como voz', async () => {
    const pistas = microfono();
    const { f, el } = crear('7');
    el.querySelector<HTMLButtonElement>('[aria-label="Dictar"]')!.click();
    f.detectChanges();
    await vi.advanceTimersByTimeAsync(1100);
    f.detectChanges();
    expect(el.querySelector('.voz-v .tiempo')?.textContent).toContain('0:01');
    el.querySelector<HTMLButtonElement>('.voz-v .enviar')!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(pistas.stop).toHaveBeenCalled(); // el micrófono se apaga
    expect(servicio['transcribir']).toHaveBeenCalledWith(7, expect.any(Blob));
    expect(servicio['responder']).toHaveBeenCalledWith(7, 'Lo que he dicho', undefined, true);
  });

  it('volver a escribir conserva lo dicho en la caja', async () => {
    microfono();
    const { f, el } = crear('7');
    el.querySelector<HTMLButtonElement>('[aria-label="Dictar"]')!.click();
    f.detectChanges();
    await vi.advanceTimersByTimeAsync(2100);
    f.detectChanges();
    el.querySelector<HTMLButtonElement>('[aria-label="Escribir"]')!.click();
    await vi.advanceTimersByTimeAsync(0);
    f.detectChanges();
    expect(el.querySelector('.voz-v')).toBeNull();
    expect(el.querySelector<HTMLTextAreaElement>('.caja textarea')!.value).toBe('Lo que he dicho');
    expect(servicio['responder']).not.toHaveBeenCalled();
  });

  it('sin permiso para el micrófono, vuelve a escribir y avisa', async () => {
    microfono(false);
    const { f, el } = crear('7');
    el.querySelector<HTMLButtonElement>('[aria-label="Dictar"]')!.click();
    f.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    f.detectChanges();
    expect(el.querySelector('.voz-v')).toBeNull();
    expect(el.querySelector('.aviso-flotante')?.textContent).toContain('permiso');
  });

  it('«Prefiero hablar» empieza la entrevista dictando', () => {
    microfono();
    const { el } = crear();
    const hablar = [...el.querySelectorAll<HTMLButtonElement>('.ideas button')].find((b) =>
      b.textContent?.includes('Prefiero hablar'),
    )!;
    hablar.click();
    expect(servicio['empezar']).toHaveBeenCalledWith('competencia', 'uri:niif', false, undefined);
  });

  it('sin micrófono en el navegador no se ofrece dictar', () => {
    const { el } = crear('7');
    expect(el.querySelector('[aria-label="Dictar"]')).toBeNull();
  });

  it('escuchar suena en cuanto llega el primer trozo de voz', async () => {
    const empezadas: number[] = [];
    const cerrar = vi.fn(() => Promise.resolve());
    vi.stubGlobal(
      'AudioContext',
      class {
        currentTime = 0;
        destination = {};
        close = cerrar;
        createBuffer = (_c: number, n: number) => ({
          duration: n / 24000,
          getChannelData: () => new Float32Array(n),
        });
        createBufferSource = () => ({
          connect: vi.fn(),
          start: (t: number) => empezadas.push(t),
          onended: null as (() => void) | null,
        });
      },
    );
    // WAV de longitud desconocida: la cabecera y la voz llegan en trozos (uno, impar)
    let seguir!: (c: Uint8Array) => void;
    const cuerpo = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array(44 + 481));
        seguir = (x) => c.enqueue(x);
      },
    });
    const pedir = vi.fn((_url: string) =>
      Promise.resolve(new Response(cuerpo, { headers: { 'content-type': 'audio/wav' } })),
    );
    vi.stubGlobal('fetch', pedir);
    const { f, el } = crear('7');
    const boton = () =>
      el.querySelector<HTMLButtonElement>(
        'app-mensaje-entrenador [title="Escuchar"], app-mensaje-entrenador [title="Parar"]',
      )!;
    boton().click();
    await vi.advanceTimersByTimeAsync(0);
    f.detectChanges();
    expect(pedir.mock.calls[0][0]).toMatch(/\/practicas\/7\/turnos\/0\/voz\?v=\w+$/);
    expect(empezadas.length).toBe(1);
    expect(boton().getAttribute('aria-pressed')).toBe('true');
    seguir(new Uint8Array(481));
    await vi.advanceTimersByTimeAsync(0);
    expect(empezadas.length).toBe(2);
    // Parar corta la descarga y el sonido
    boton().click();
    f.detectChanges();
    expect(cerrar).toHaveBeenCalled();
    expect(boton().getAttribute('aria-pressed')).toBe('false');
  });

  it('escuchar pide la voz del entrenador y, otra vez, la para', () => {
    const sonidos: { url: string; pause: ReturnType<typeof vi.fn>; onplaying?: () => void }[] = [];
    vi.stubGlobal(
      'Audio',
      class {
        pause = vi.fn();
        onplaying?: () => void;
        constructor(public url: string) {
          sonidos.push(this);
        }
        play() {
          return Promise.resolve();
        }
      },
    );
    const { f, el } = crear('7');
    const boton = () =>
      el.querySelector<HTMLButtonElement>(
        'app-mensaje-entrenador [title="Escuchar"], app-mensaje-entrenador [title="Parar"]',
      )!;
    boton().click();
    sonidos[0].onplaying?.();
    f.detectChanges();
    expect(sonidos[0].url).toMatch(/^\/api\/entrenador\/practicas\/7\/turnos\/0\/voz\?v=\w+$/);
    expect(boton().getAttribute('aria-pressed')).toBe('true');
    boton().click();
    f.detectChanges();
    expect(sonidos[0].pause).toHaveBeenCalled();
    expect(boton().getAttribute('aria-pressed')).toBe('false');
  });

  it('si la voz del servidor falla, lee el navegador', async () => {
    vi.stubGlobal(
      'Audio',
      class {
        pause = vi.fn();
        play() {
          return Promise.reject(new Error('sin red'));
        }
      },
    );
    const habla = { speak: vi.fn(), cancel: vi.fn(), getVoices: () => [] };
    vi.stubGlobal('speechSynthesis', habla);
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        lang = '';
        constructor(public text: string) {}
      },
    );
    const { el } = crear('7');
    el.querySelector<HTMLButtonElement>('app-mensaje-entrenador [title="Escuchar"]')!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(habla.speak).toHaveBeenCalledWith(
      expect.objectContaining({ text: '¿Pregunta 1?', lang: 'es-ES' }),
    );
  });

  it('adjunta un documento a la respuesta', async () => {
    servicio['responderConAdjunto'] = vi.fn(() => of(practica(2)));
    const { f, el } = crear('7');
    const elegir = (archivo: File) => {
      const entrada = el.querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(entrada, 'files', { configurable: true, value: [archivo] });
      entrada.dispatchEvent(new Event('change'));
      f.detectChanges();
    };
    elegir(new File(['x'], 'foto.png'));
    expect(el.querySelector('.aviso-flotante')?.textContent).toContain('Adjunta un PDF');
    const grande = new File(['x'], 'grande.pdf');
    Object.defineProperty(grande, 'size', { value: 11 * 1024 * 1024 });
    elegir(grande);
    expect(el.querySelector('.aviso-flotante')?.textContent).toContain('10 MB');
    const certificado = new File(['texto'], 'certificado.pdf');
    elegir(certificado);
    expect(el.querySelector('.caja .pieza')?.textContent).toContain('certificado.pdf');
    // El documento apoya la respuesta, no la sustituye: hay que escribir algo
    const enviar = () => el.querySelector<HTMLButtonElement>('.enviar')!;
    const caja = el.querySelector<HTMLTextAreaElement>('.caja textarea')!;
    expect(enviar().disabled).toBe(true);
    expect(caja.placeholder).toBe('Cuenta qué demuestra');
    caja.value = 'Es mi certificado';
    caja.dispatchEvent(new Event('input'));
    f.detectChanges();
    enviar().click();
    f.detectChanges();
    expect(servicio['responderConAdjunto']).toHaveBeenCalledWith(
      7,
      'Es mi certificado',
      certificado,
    );
    expect([...el.querySelectorAll('.msg.yo .pieza')].at(-1)?.textContent).toContain(
      'certificado.pdf',
    );
    expect(el.querySelector('.caja .pieza')).toBeNull();
    await vi.advanceTimersByTimeAsync(800);
    f.detectChanges();
    expect(el.querySelectorAll('app-mensaje-entrenador').length).toBe(3);
  });

  it('en la conversación se ve el documento de cada respuesta', () => {
    const p = practica(1);
    p.turnos[1] = { ...p.turnos[1], texto: '', adjunto: 'informe.pdf' };
    servicio['practica'] = vi.fn(() => of(p));
    const { el } = crear('7');
    const tuya = el.querySelector('.msg.yo')!;
    expect(tuya.querySelector('.pieza')?.textContent).toContain('informe.pdf');
    expect(tuya.querySelector('p')).toBeNull();
    expect(tuya.querySelector('[aria-label="Copiar"]')).toBeNull();
  });

  it('en la antesala todavía no se adjunta', () => {
    const { el } = crear();
    const mas = el.querySelector<HTMLButtonElement>('[aria-label="Adjuntar un documento"]')!;
    expect(mas.disabled).toBe(true);
  });

  /** Lo que hace falta para conversar: micrófono, audio del navegador y WebSocket */
  function conversacion() {
    microfono();
    const conexiones: {
      url: string;
      enviado: unknown[];
      readyState: number;
      close: ReturnType<typeof vi.fn>;
      onmessage?: (e: { data: unknown }) => void;
      onclose?: (e: { code: number }) => void;
      recibir(m: object): void;
    }[] = [];
    class WebSocketFalso {
      static OPEN = 1;
      readyState = 1;
      binaryType = 'blob';
      enviado: unknown[] = [];
      close = vi.fn(() => (this.readyState = 3));
      onmessage?: (e: { data: unknown }) => void;
      onclose?: (e: { code: number }) => void;
      constructor(public url: string) {
        conexiones.push(this as never);
      }
      send(d: unknown) {
        this.enviado.push(d);
      }
      recibir(m: object) {
        this.onmessage?.({ data: JSON.stringify(m) });
      }
    }
    const puertos: { onmessage: ((e: { data: Float32Array }) => void) | null }[] = [];
    class NodoFalso {
      port = { onmessage: null };
      constructor() {
        puertos.push(this.port);
      }
    }
    class ContextoFalso {
      sampleRate = 16000;
      currentTime = 0;
      destination = {};
      audioWorklet = { addModule: vi.fn(() => Promise.resolve()) };
      resume = vi.fn(() => Promise.resolve());
      close = vi.fn(() => Promise.resolve());
      createMediaStreamSource = () => ({ connect: vi.fn() });
      createBuffer = (_c: number, n: number) => ({
        duration: n / 24000,
        getChannelData: () => new Float32Array(n),
      });
      createBufferSource = () => ({ connect: vi.fn(), start: vi.fn(), stop: vi.fn() });
    }
    vi.stubGlobal('WebSocket', WebSocketFalso);
    vi.stubGlobal('AudioWorkletNode', NodoFalso);
    vi.stubGlobal('AudioContext', ContextoFalso);
    URL.createObjectURL = vi.fn(() => 'blob:procesador');
    URL.revokeObjectURL = vi.fn();
    /** El micrófono capta `ms` milisegundos con ese volumen */
    const oir = (volumen: number, ms: number) => {
      for (let i = 0; i < ms / 20; i++)
        puertos.at(-1)!.onmessage?.({ data: new Float32Array(320).fill(volumen) });
    };
    return { conexiones, oir };
  }

  it('conversar: hablas, se oye lo que dices y la práctica se guarda tras cada respuesta', async () => {
    const { conexiones, oir } = conversacion();
    const { f, el } = crear('7');
    el.querySelector<HTMLButtonElement>('[aria-label="Conversar por voz"]')!.click();
    await vi.advanceTimersByTimeAsync(0);
    f.detectChanges();
    const ws = conexiones[0];
    expect(ws.url).toMatch(/^ws:\/\/.*\/api\/entrenador\/practicas\/7\/vivo$/);
    expect(el.querySelector('.vivo-v [role="status"]')?.textContent).toContain('Conectando');
    ws.recibir({ tipo: 'listo' });
    f.detectChanges();
    expect(el.querySelector('.vivo-v [role="status"]')?.textContent).toContain('Te escucho');
    // Hablas y callas: el servidor sabe cuándo, y recibe tu voz
    oir(0.3, 400);
    oir(0, 1000);
    expect(ws.enviado.filter((d) => typeof d === 'string')).toEqual([
      '{"tipo":"habla"}',
      '{"tipo":"calla"}',
    ]);
    expect(ws.enviado.some((d) => d instanceof ArrayBuffer)).toBe(true);
    f.detectChanges();
    expect(el.querySelector('.vivo-v [role="status"]')?.textContent).toContain('Un momento');
    // Tu respuesta y la del entrenador se van escribiendo
    ws.recibir({ tipo: 'oigo', texto: 'Apliqué la NIIF 16' });
    ws.recibir({ tipo: 'digo', texto: '¿Y cómo lo' });
    f.detectChanges();
    expect(el.querySelector('.en-curso')?.textContent).toContain('Apliqué la NIIF 16');
    expect(el.querySelector('.diciendo')?.textContent).toContain('¿Y cómo lo');
    // Al cerrarse el intercambio, queda guardado como cualquier respuesta
    ws.recibir({ tipo: 'practica', practica: practica(2) });
    f.detectChanges();
    expect(el.querySelector('.en-curso')).toBeNull();
    expect(el.querySelectorAll('app-mensaje-entrenador').length).toBe(3);
    // La «×» vuelve a escribir y cierra la conexión
    el.querySelector<HTMLButtonElement>('[aria-label="Terminar la conversación por voz"]')!.click();
    f.detectChanges();
    expect(ws.close).toHaveBeenCalled();
    expect(el.querySelector('.caja textarea')).not.toBeNull();
  });

  it('«Prefiero hablar» empieza la entrevista y el entrenador lee la primera pregunta', async () => {
    const { conexiones, oir } = conversacion();
    const { f, el } = crear();
    [...el.querySelectorAll<HTMLButtonElement>('.ideas button')]
      .find((b) => b.textContent?.includes('Prefiero hablar'))!
      .click();
    f.detectChanges();
    expect(el.querySelector('.vivo-v')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(800);
    expect(servicio['empezar']).toHaveBeenCalledWith('competencia', 'uri:niif', false, undefined);
    expect(conexiones[0].url).toMatch(/\/practicas\/7\/vivo\?leer=true$/);
    // La pregunta no se enseña hasta que empieza a sonar su voz: texto y voz a la vez
    const pregunta = () => el.querySelector('app-mensaje-entrenador');
    conexiones[0].recibir({ tipo: 'listo' });
    f.detectChanges();
    expect(pregunta()).toBeNull();
    expect(el.querySelector('.msg.pensando')).not.toBeNull();
    conexiones[0].onmessage?.({ data: new Int16Array(2400).buffer });
    f.detectChanges();
    expect(pregunta()).not.toBeNull();
    expect(el.querySelector('.msg.pensando')).toBeNull();
    // Mientras la lee, su voz colándose por el micrófono no la corta ni cuenta como respuesta
    oir(0.3, 600);
    expect(conexiones[0].enviado).toEqual([]);
  });

  it('si se corta la conversación, vuelve a escribir y avisa', async () => {
    const { conexiones } = conversacion();
    const { f, el } = crear('7');
    el.querySelector<HTMLButtonElement>('[aria-label="Conversar por voz"]')!.click();
    await vi.advanceTimersByTimeAsync(0);
    conexiones[0].recibir({ tipo: 'listo' });
    // Cada conexión dura unos minutos: se abre otra sin que se note
    conexiones[0].onclose?.({ code: 4000 });
    expect(conexiones.length).toBe(2);
    conexiones[1].onclose?.({ code: 4503 });
    f.detectChanges();
    expect(el.querySelector('.vivo-v')).toBeNull();
    expect(el.querySelector('.aviso-flotante')?.textContent).toContain('Se ha cortado');
  });

  it('guarda lo que estabas escribiendo al salir', () => {
    const { f, el } = crear('7');
    const caja = el.querySelector<HTMLTextAreaElement>('.caja textarea')!;
    caja.value = 'a medias';
    caja.dispatchEvent(new Event('input'));
    f.destroy();
    expect(sessionStorage.getItem('entrenador-borrador-7')).toBe('a medias');
  });
});

describe('ResultadoPractica', () => {
  function crear(p: Practica) {
    TestBed.configureTestingModule({ imports: [ResultadoPractica] });
    const f = TestBed.createComponent(ResultadoPractica);
    f.componentRef.setInput('practica', p);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  it('dice qué falta en cada respuesta y qué cambia en el gemelo', () => {
    const el = crear(practica(5, { estado: 'terminada', resultado: RESULTADO }));
    expect(el.querySelector('.medalla b')?.textContent).toContain('3,8');
    expect(el.querySelector('.al-gemelo')?.textContent).toContain(
      'Normas internacionales de información financiera pasa a demostrada',
    );
    expect(el.querySelector('.resp small')?.textContent).toContain(
      'Te faltan la acción y el resultado',
    );
  });

  it('bien contada pero fuera de tema: sin check', () => {
    const preguntas = RESULTADO.preguntas.map((p) => ({ ...p, puntuacion: 2 }));
    const el = crear(practica(5, { estado: 'terminada', resultado: { ...RESULTADO, preguntas } }));
    expect(el.querySelectorAll('.num.bien').length).toBe(0);
    expect(el.querySelectorAll('.resp small')[1].textContent).toContain(
      'No responde del todo a la pregunta',
    );
  });

  it('sin aciertos: el aro vacío, sin punto, y la regla para demostrar', () => {
    const el = crear(
      practica(5, {
        tipo: 'oferta',
        estado: 'terminada',
        resultado: { ...RESULTADO, nota: 0, demostradas: [] },
      }),
    );
    expect(el.querySelector('.aro.oculto')).not.toBeNull();
    expect(el.querySelector('.al-gemelo')?.textContent).toBe(
      'Una competencia se demuestra con una respuesta de 3,5 o más',
    );
  });

  it('parcial: no cuenta en el gemelo', () => {
    const el = crear(
      practica(2, { estado: 'terminada', resultado: { ...RESULTADO, completa: false } }),
    );
    expect(el.querySelector('h2')?.textContent).toContain('Valoración parcial');
    expect(el.querySelector('.res-cab p')?.textContent).toContain('2 de 5');
    expect(el.querySelector('.al-gemelo')).toBeNull();
  });

  it('inglés: el aro muestra el nivel', () => {
    const el = crear(
      practica(5, {
        tipo: 'ingles',
        estado: 'terminada',
        resultado: { ...RESULTADO, nivel: 'B2', demostradas: [], nivel_al_gemelo: null },
      }),
    );
    expect(el.querySelector('.medalla b')?.textContent).toContain('B2');
    expect(el.querySelector('.al-gemelo')?.textContent).toContain('mantiene el nivel');
  });
});

describe('EntrenadorPagina', () => {
  it('una fila sin practicar abre la antesala; una practicada, su práctica', () => {
    TestBed.configureTestingModule({
      imports: [EntrenadorPagina],
      providers: [
        provideRouter([]),
        { provide: EntrenadorService, useValue: { opciones: () => of(OPCIONES) } },
      ],
    });
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(EntrenadorPagina);
    f.detectChanges();
    const pagina = f.componentInstance as unknown as { elegir(o: OpcionPractica): void };
    const o = OPCIONES.competencias[0];
    pagina.elegir(o);
    expect(navegar).toHaveBeenLastCalledWith(['/entrenador/practica', 'nueva'], {
      queryParams: { tipo: 'competencia', ref: 'uri:niif' },
      state: { titulo: o.titulo },
    });
    pagina.elegir({
      ...o,
      ultima: {
        id: 7,
        estado: 'en_curso',
        respondidas: 2,
        total: 5,
        nota: null,
        nivel: null,
        demostrada: false,
        cuando: '2026-12-16',
      },
    });
    expect(navegar).toHaveBeenLastCalledWith(['/entrenador/practica', 7]);
  });
});
