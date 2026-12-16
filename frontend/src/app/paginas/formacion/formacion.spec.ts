// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MIN_ESQUELETO } from '../../nucleo/esqueleto';
import { CursoRuta, FormacionService, Ruta } from '../../nucleo/formacion.service';
import { CursoPagina } from './curso';
import { FormacionPagina } from './formacion';

function curso(codigo: string, antes: number, llegas: number, ofertas: number): CursoRuta {
  return {
    codigo,
    denominacion: `Curso ${codigo}`,
    horas: 30,
    modalidad: 'Online',
    cubre: ['estadística'],
    antes,
    llegas,
    ofertas,
    en_ruta: llegas > antes,
  };
}

const RUTA: Ruta = {
  destino: 'Analista financiero',
  cubiertas: 11,
  total: 15,
  cursos: [
    curso('C1', 11, 13, 124),
    curso('C2', 13, 14, 71),
    curso('C3', 14, 15, 22),
    curso('X1', 15, 15, 9),
    curso('X2', 15, 15, 4),
    curso('X3', 15, 15, 3),
    curso('X4', 15, 15, 2),
  ],
};

function crear<T>(componente: Type<T>, ruta: Ruta | Error, codigo?: string, oferta?: string) {
  const servicio = {
    ruta: vi.fn(() => (ruta instanceof Error ? throwError(() => ruta) : of(ruta))),
  };
  const activa = oferta
    ? [
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(convertToParamMap({ oferta })) },
        },
      ]
    : [];
  TestBed.configureTestingModule({
    imports: [componente],
    providers: [provideRouter([]), { provide: FormacionService, useValue: servicio }, ...activa],
  });
  vi.useFakeTimers();
  const fixture = TestBed.createComponent(componente);
  if (codigo) fixture.componentRef.setInput('codigo', codigo);
  fixture.detectChanges();
  vi.advanceTimersByTime(MIN_ESQUELETO);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, servicio };
}

afterEach(() => vi.useRealTimers());

describe('FormacionPagina', () => {
  it('muestra la ruta numerada y, tras cinco cursos, el resto al pedirlos', () => {
    const { fixture, el, servicio } = crear(FormacionPagina, RUTA);
    // Al entrar se vuelve a calcular la ruta
    expect(servicio.ruta).toHaveBeenCalledWith(true, '');
    expect(el.textContent).toContain('Con dos competencias más te acercas a 124 ofertas');
    expect(el.textContent).toContain('3 cursos y llegas a Analista financiero.');
    const filas = () => [...el.querySelectorAll('app-fila-curso')];
    expect(filas().map((f) => f.querySelector('.orden')!.textContent!.trim())).toEqual([
      '1',
      '2',
      '3',
      '',
      '',
    ]);
    expect(filas()[0].textContent).toContain('13 de 15');
    expect(el.querySelector('.ver-mas')!.textContent).toContain('Ver 2 más');

    el.querySelector<HTMLButtonElement>('.ver-mas')!.click();
    fixture.detectChanges();
    expect(filas()).toHaveLength(7);
    expect(el.querySelector('.ver-mas')).toBeNull();
    expect(filas()[3].textContent).toContain('Lo piden 9 ofertas');
  });

  it('desde una oferta, solo los cursos que pide, numerados como una ruta propia', () => {
    const { el, servicio } = crear(
      FormacionPagina,
      { ...RUTA, oferta: { titulo: 'Analista contable', cursos: ['C2', 'X1'] } },
      undefined,
      '42',
    );
    expect(servicio.ruta).toHaveBeenCalledWith(true, '42');
    const filas = [...el.querySelectorAll('app-fila-curso')];
    // Numerados como una ruta propia: C2 es el primero y suma su competencia a las 11
    expect(filas.map((f) => f.querySelector('.orden')!.textContent!.trim())).toEqual(['1', '']);
    expect(filas[0].textContent).toContain('12 de 15');
    expect(filas[1].textContent).toContain('Lo piden 9 ofertas');
    expect(el.textContent).toContain('2 cursos te enseñan lo que te falta para esta oferta.');
    const filtro = el.querySelector<HTMLAnchorElement>('.filtro')!;
    expect(filtro.textContent).toContain('Para: Analista contable');
    expect(filtro.getAttribute('href')).toBe('/formacion');
  });

  it('sin destino invita a elegirlo', () => {
    const { el } = crear(FormacionPagina, { destino: null, cubiertas: 0, total: 0, cursos: [] });
    expect(el.textContent).toContain('¿A dónde quieres llegar?');
    expect(el.querySelector('app-fila-curso')).toBeNull();
  });

  it('si ya tiene todo, lo dice y enseña lo que piden las ofertas', () => {
    const { el } = crear(FormacionPagina, {
      ...RUTA,
      cubiertas: 15,
      cursos: [curso('X1', 15, 15, 9)],
    });
    expect(el.textContent).toContain('Ya tienes todo lo que pide tu destino');
    expect(el.querySelectorAll('app-fila-curso')).toHaveLength(1);
  });
});

describe('CursoPagina', () => {
  it('muestra cuánto suma el curso dentro de la ruta', () => {
    const { el } = crear(CursoPagina, RUTA, 'C2');
    expect(el.querySelector('h1')!.textContent).toContain('Curso C2');
    expect(el.textContent).toContain('Ganas una competencia');
    // 11 que ya tienes, 2 del curso anterior, 1 de este y 1 que falta
    expect(el.querySelectorAll('.tramos i.si')).toHaveLength(11);
    expect(el.querySelectorAll('.tramos i.antes')).toHaveLength(2);
    expect(el.querySelectorAll('.tramos i.nuevo')).toHaveLength(1);
    expect(el.textContent).toContain('Búscalo con el código C2');
    expect(el.textContent).toContain('También te acercan');
  });

  it('un curso fuera de la ruta explica que lo piden las ofertas', () => {
    const { el } = crear(CursoPagina, RUTA, 'X1');
    expect(el.textContent).toContain('Lo piden 9 ofertas de tu destino');
  });

  it('un curso que ya no está en la ruta lo avisa', () => {
    const { el } = crear(CursoPagina, RUTA, 'NO');
    expect(el.textContent).toContain('Este curso ya no está en tu ruta');
  });

  it('si la ruta no carga, no dice que el curso ha salido de ella', () => {
    const { el } = crear(CursoPagina, new Error('red'), 'C2');
    expect(el.textContent).toContain('No hemos podido cargar el curso');
    expect(el.textContent).not.toContain('ya no está en tu ruta');
  });
});
