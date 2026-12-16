// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { HttpErrorResponse } from '@angular/common/http';
import { signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  EmpleoService,
  OfertaDetalle,
  OfertaPegada,
  OfertaResumen,
  Ofertas,
} from '../../nucleo/empleo.service';
import { MIN_ESQUELETO } from '../../nucleo/esqueleto';
import { EmpleoPagina } from './empleo';
import { publicada, textoCursos, tituloEncaje } from './encaje';
import { OfertaPagina } from './oferta';

function oferta(id: number, empresa: string | null = 'Nexo Asesores'): OfertaResumen {
  return {
    id,
    titulo: `Analista ${id}`,
    empresa,
    lugar: 'Barcelona',
    publicada_en: '2026-12-09',
    cubiertas: 6,
    competencias_total: 7,
  };
}

const OFERTAS: Ofertas = {
  destino: 'Analista financiero',
  total: 30,
  provincias: ['Barcelona', 'León'],
  ofertas: Array.from({ length: 20 }, (_, i) => oferta(i + 1)),
};

function servicio(datos: Partial<EmpleoService> = {}) {
  return {
    pegada: signal<OfertaPegada | null>(null),
    ofertas: vi.fn((_provincia: string, desde = 0) =>
      of({
        ...OFERTAS,
        ofertas: desde ? [21, 22, 23].map((n) => oferta(n)) : OFERTAS.ofertas,
      }),
    ),
    ...datos,
  };
}

function crear<T>(componente: Type<T>, falso: object, id?: string, curso?: string) {
  const ruta = curso
    ? [
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(convertToParamMap({ curso })), fragment: of(null) },
        },
      ]
    : [];
  TestBed.configureTestingModule({
    imports: [componente],
    providers: [provideRouter([]), { provide: EmpleoService, useValue: falso }, ...ruta],
  });
  // Las siluetas se ven un mínimo: se adelanta el reloj
  vi.useFakeTimers();
  const fixture = TestBed.createComponent(componente);
  if (id) fixture.componentRef.setInput('id', id);
  fixture.detectChanges();
  vi.advanceTimersByTime(MIN_ESQUELETO);
  fixture.detectChanges();
  return fixture;
}

afterEach(() => vi.useRealTimers());

describe('textos del encaje', () => {
  it('dice cuántas faltan y qué ofrece Formación', () => {
    expect(tituloEncaje(7, 7)).toBe('Tienes todo lo que pide');
    expect(tituloEncaje(6, 7)).toBe('Solo te falta una competencia');
    expect(tituloEncaje(4, 7)).toBe('Te faltan 3 competencias');
    expect(textoCursos(0, 0)).toBe('Ya tienes lo que pide');
    expect(textoCursos(1, 2)).toBe('1 curso gratuito');
    expect(textoCursos(0, 2)).toBe('Sin cursos del SEPE para lo que falta');
  });

  it('cuenta los días desde la publicación en la fecha local', () => {
    const ahora = new Date(2026, 11, 11, 0, 30);
    expect(publicada('2026-12-11', ahora)).toBe('hoy');
    expect(publicada('2026-12-08', ahora)).toBe('hace 3 días');
    expect(publicada(null, ahora)).toBeNull();
  });
});

describe('EmpleoPagina', () => {
  it('mientras carga muestra las siluetas', () => {
    TestBed.configureTestingModule({
      imports: [EmpleoPagina],
      providers: [provideRouter([]), { provide: EmpleoService, useValue: servicio() }],
    });
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(EmpleoPagina);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[aria-busy="true"]')).not.toBeNull();
    vi.advanceTimersByTime(MIN_ESQUELETO);
    fixture.detectChanges();
    expect(el.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('muestra cinco ofertas y trae más al pedirlas', () => {
    const falso = servicio();
    const fixture = crear(EmpleoPagina, falso);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Hay 30 ofertas para tu destino');
    expect(el.querySelectorAll('app-fila-oferta')).toHaveLength(5);
    expect(el.querySelector('app-fila-oferta')!.textContent).toContain('6 de 7');

    // Se ven 25: las 20 recibidas no bastan y se piden las siguientes al servidor
    el.querySelector<HTMLButtonElement>('.ver-mas')!.click();
    fixture.detectChanges();
    expect(falso.ofertas).toHaveBeenLastCalledWith('', 20, '');
    expect(el.querySelectorAll('app-fila-oferta')).toHaveLength(23);
    expect(el.querySelector('.ver-mas')!.textContent).toContain('Ver 7 más');
  });

  it('sin destino invita a elegirlo', () => {
    const falso = servicio({
      ofertas: () => of({ destino: null, total: 0, provincias: [], ofertas: [] }),
    });
    const el: HTMLElement = crear(EmpleoPagina, falso).nativeElement;
    expect(el.textContent).toContain('¿A dónde quieres llegar?');
    expect(el.querySelector('app-fila-oferta')).toBeNull();
    expect(el.querySelector('app-pegar-oferta')).not.toBeNull();
  });
});

describe('OfertaPagina', () => {
  const DETALLE: OfertaDetalle = {
    ...oferta(1),
    fuente: 'feina_activa',
    url: 'https://ejemplo.com/oferta',
    retirada: false,
    salario: '2.000 €/mes',
    jornada: 'Jornada completa',
    contrato: null,
    tiene: [],
    faltan: ['estadística'],
    cursos: 1,
    parecidas: [oferta(2, null)],
  };

  it('muestra el encaje y enlaza la oferta original', async () => {
    const fixture = crear(OfertaPagina, servicio({ oferta: () => of(DETALLE) }), '1');
    // El recurso pide la oferta tras una microtarea: se deja correr el reloj
    await vi.advanceTimersByTimeAsync(MIN_ESQUELETO);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('h1')!.textContent).toContain('Analista 1');
    expect(el.textContent).toContain('Solo te falta una competencia');
    expect(el.querySelectorAll('.tramos i.si')).toHaveLength(6);
    expect(el.querySelector<HTMLAnchorElement>('a[target="_blank"]')!.href).toBe(DETALLE.url);
    expect(el.textContent).toContain('Ver la oferta en Feina Activa');
    expect(el.textContent).toContain('También encajan contigo');
  });

  it('si la han retirado de su web, lo dice en lugar de enlazarla', async () => {
    const retirada = { ...DETALLE, fuente: 'ecyl', url: null, retirada: true };
    const fixture = crear(OfertaPagina, servicio({ oferta: () => of(retirada) }), '1');
    await vi.advanceTimersByTimeAsync(MIN_ESQUELETO);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('a[target="_blank"]')).toBeNull();
    expect(el.querySelector('.retirada')!.textContent).toContain('Ya no está en');
  });

  it('una oferta pegada no tiene enlace de origen y permite comparar otra', () => {
    const falso = servicio();
    falso.pegada.set({
      titulo: 'Analista financiero',
      cubiertas: 11,
      competencias_total: 15,
      tiene: [],
      faltan: ['a', 'b', 'c', 'd'],
      cursos: 3,
      parecidas: [],
    });
    const el: HTMLElement = crear(OfertaPagina, falso).nativeElement;
    expect(el.textContent).toContain('Oferta pegada por ti');
    expect(el.textContent).toContain('Te faltan 4 competencias');
    expect(el.textContent).toContain('Comparar otra oferta');
    expect(el.querySelector('a[target="_blank"]')).toBeNull();
  });

  it('distingue una oferta retirada de un error al cargarla', async () => {
    const retirada = crear(
      OfertaPagina,
      servicio({ oferta: () => throwError(() => new HttpErrorResponse({ status: 404 })) }),
      '9',
    );
    await vi.advanceTimersByTimeAsync(MIN_ESQUELETO);
    retirada.detectChanges();
    expect(retirada.nativeElement.textContent).toContain('Esta oferta ya no está disponible');
    TestBed.resetTestingModule();

    const caida = crear(
      OfertaPagina,
      servicio({ oferta: () => throwError(() => new HttpErrorResponse({ status: 500 })) }),
      '9',
    );
    await vi.advanceTimersByTimeAsync(MIN_ESQUELETO);
    caida.detectChanges();
    expect(caida.nativeElement.textContent).toContain('No hemos podido cargar la oferta');
  });

  it('Escape vuelve a la lista sin perder el filtro del curso', () => {
    const fixture = crear(OfertaPagina, servicio());
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(navegar).toHaveBeenCalledWith(['/empleo'], { queryParamsHandling: 'preserve' });
  });

  it('sin oferta pegada en memoria avisa de que ya no está', () => {
    const el: HTMLElement = crear(OfertaPagina, servicio()).nativeElement;
    expect(el.textContent).toContain('Esta oferta ya no está disponible');
  });
});

describe('EmpleoPagina filtrada por un curso', () => {
  it('pide solo las ofertas del curso y deja quitar el filtro', () => {
    const falso = servicio({
      ofertas: vi.fn(() => of({ ...OFERTAS, curso: 'Análisis financiero', total: 3 })),
    });
    const el = crear(EmpleoPagina, falso, undefined, 'ADGN0012').nativeElement as HTMLElement;
    expect(falso.ofertas).toHaveBeenCalledWith('', 0, 'ADGN0012');
    expect(el.querySelector('.franja h2')!.textContent).toContain(
      '3 ofertas de tu destino piden lo que enseña el curso',
    );
    expect(el.querySelector('a.filtro')!.textContent).toContain('Análisis financiero');
  });
});
