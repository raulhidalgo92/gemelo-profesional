// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MIN_ESQUELETO } from '../../nucleo/esqueleto';
import { Camino, Futuro, FuturoService } from '../../nucleo/futuro.service';
import { FuturoPagina } from './futuro';

function camino(tipo: Camino['tipo'], titulo: string, encaje: number): Camino {
  return {
    tipo,
    ocupacion_uri: titulo,
    titulo,
    encaje,
    competencias_total: 5,
    tiene: [{ titulo: 'contabilidad', por: 'contabilidad' }],
    faltan: ['estadística'],
    cursos: [
      { codigo: 'C1', denominacion: 'ANÁLISIS ESTADÍSTICO', horas: 30, cubre: ['estadística'] },
    ],
    horas_formacion: 30,
    formacion_completa: true,
    salario: 43594,
    ofertas: 337,
    por_que: 'Salida directa de tu puesto (O*NET)',
  };
}

const FUTURO: Futuro = {
  experiencias: [
    { puesto: 'Auxiliar administrativa', sector: null, inicio: 2018, fin: 2020 },
    { puesto: 'Responsable de oficina', sector: null, inicio: 2020, fin: null },
  ],
  caminos: [
    camino('crecer', 'Director financiero', 60),
    camino('giro', 'Analista financiero', 80),
    camino('nuevo', 'Archivero', 40),
  ],
  sugerencias: [],
  salario_actual: 30825,
  destino_uri: null,
  otro_destino: null,
};

function crear(futuro: Futuro, elegirDestino = vi.fn(() => of(undefined))) {
  TestBed.configureTestingModule({
    imports: [FuturoPagina],
    providers: [
      provideRouter([]),
      { provide: FuturoService, useValue: { futuro: () => of(futuro), elegirDestino } },
    ],
  });
  // La página muestra el esqueleto al menos medio segundo: se adelanta el reloj
  vi.useFakeTimers();
  const fixture = TestBed.createComponent(FuturoPagina);
  fixture.detectChanges();
  vi.advanceTimersByTime(MIN_ESQUELETO);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('Mi futuro', () => {
  afterEach(() => vi.useRealTimers());

  it('mientras carga muestra la forma de la pantalla', () => {
    TestBed.configureTestingModule({
      imports: [FuturoPagina],
      providers: [
        provideRouter([]),
        { provide: FuturoService, useValue: { futuro: () => of(FUTURO) } },
      ],
    });
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(FuturoPagina);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    // Aunque los datos ya han llegado, el esqueleto se mantiene medio segundo
    expect(el.querySelector('app-esqueleto-futuro')).not.toBeNull();
    vi.advanceTimersByTime(MIN_ESQUELETO);
    fixture.detectChanges();
    expect(el.querySelector('app-esqueleto-futuro')).toBeNull();
    expect(el.querySelector('app-sankey')).not.toBeNull();
  });

  it('sin CV invita a subirlo', () => {
    const { el } = crear({ ...FUTURO, experiencias: [], caminos: [] });
    expect(el.textContent).toContain('Sube tu CV para ver hacia dónde puedes ir');
    expect(el.querySelector('app-sankey')).toBeNull();
  });

  it('sin destino no hay ningún camino pulsado', () => {
    const { el } = crear(FUTURO);
    expect(el.textContent).toContain('¿A dónde quieres llegar?');
    expect(el.querySelector('app-banner-camino')).toBeNull();
    expect(el.querySelector('.destino[aria-pressed=true]')).toBeNull();
    expect(el.querySelector('.sankey')!.textContent).not.toContain('%');
  });

  it('con destino empieza por él y abre las demás páginas', () => {
    const { el } = crear({ ...FUTURO, destino_uri: 'Analista financiero' });
    const banner = el.querySelector('app-banner-camino')!;
    expect(banner.querySelector('h2')?.textContent).toContain('Analista financiero');
    expect(banner.textContent).toContain('Tu destino');
    expect(banner.querySelectorAll('.tramos i.si')).toHaveLength(1);
    expect(banner.querySelectorAll('.tramos i')).toHaveLength(5);
    expect(el.querySelector('.destino[aria-pressed=true]')?.textContent).toContain('Tu destino');
    expect(el.querySelector('a.acceso[href="/empleo"]')?.textContent).toContain('337 ofertas');
  });

  it('al pulsar un camino se ve cuánto llevas, y elegirlo lo guarda', () => {
    const elegir = vi.fn(() => of(undefined));
    const { fixture, el } = crear(FUTURO, elegir);
    el.querySelectorAll<HTMLButtonElement>('.destino')[1].click();
    fixture.detectChanges();
    const banner = el.querySelector('app-banner-camino')!;
    expect(banner.textContent).toContain('1 de 5');
    expect(banner.textContent).toContain('12.769 € más que el de tu puesto actual');
    expect(el.querySelector('app-accesos')).toBeNull();

    el.querySelector<HTMLButtonElement>('button.accion')!.click();
    fixture.detectChanges();
    expect(elegir).toHaveBeenCalledWith('Analista financiero');
    expect(el.querySelector('.accion.hecho')?.textContent).toContain('Es tu destino');
    expect(el.querySelector('app-accesos')).not.toBeNull();
    expect(el.querySelector('.aviso-flotante')?.textContent).toContain(
      'Destino elegido: Analista financiero',
    );
  });

  it('un puesto buscado se puede cambiar y vuelve al buscador', () => {
    const otro = camino('otro', 'Contable', 40);
    const { fixture, el } = crear({ ...FUTURO, destino_uri: 'Contable', otro_destino: otro });
    expect(el.querySelector('app-banner-camino h2')?.textContent).toContain('Contable');
    el.querySelector<HTMLButtonElement>('[aria-label="Cambiar puesto"]')!.click();
    fixture.detectChanges();
    expect(el.querySelector('app-otro-destino')).not.toBeNull();
  });

  it('«otro destino» abre el buscador', () => {
    const puesto = {
      ocupacion_uri: 'contable',
      titulo: 'Contable',
      cubiertas: 11,
      competencias_total: 15,
    };
    const { fixture, el } = crear({ ...FUTURO, sugerencias: [puesto] });
    el.querySelectorAll<HTMLButtonElement>('.destino')[3].click();
    fixture.detectChanges();
    expect(el.textContent).toContain('¿A qué puesto te gustaría llegar?');
    expect(el.querySelector('.resultados')?.textContent).toContain('11 de 15 competencias');
  });
});
