// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
  vi.advanceTimersByTime(500);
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
    vi.advanceTimersByTime(500);
    fixture.detectChanges();
    expect(el.querySelector('app-esqueleto-futuro')).toBeNull();
    expect(el.querySelector('app-sankey')).not.toBeNull();
  });

  it('sin CV invita a subirlo', () => {
    const { el } = crear({ ...FUTURO, experiencias: [], caminos: [] });
    expect(el.textContent).toContain('Sube tu CV para ver hacia dónde puedes ir');
    expect(el.querySelector('app-sankey')).toBeNull();
  });

  it('empieza por el giro cercano y muestra sus cifras', () => {
    const { el } = crear(FUTURO);
    const tarjeta = el.querySelector('app-detalle-camino')!;
    expect(tarjeta.querySelector('h2')?.textContent).toContain('Analista financiero');
    expect(tarjeta.textContent).toContain('Ya llevas 1 de 5');
    expect(tarjeta.textContent).toContain('12.769 €');
    expect(tarjeta.textContent).toContain('Empieza aquí');
  });

  it('al elegir un camino en el Sankey cambia la tarjeta', () => {
    const { fixture, el } = crear(FUTURO);
    const destinos = el.querySelectorAll<HTMLButtonElement>('.destino');
    destinos[0].click();
    fixture.detectChanges();
    expect(el.querySelector('app-detalle-camino h2')?.textContent).toContain('Director financiero');
  });

  it('elegir el destino lo guarda y lo marca', () => {
    const elegir = vi.fn(() => of(undefined));
    const { fixture, el } = crear(FUTURO, elegir);
    el.querySelector<HTMLButtonElement>('.accion')!.click();
    fixture.detectChanges();
    expect(elegir).toHaveBeenCalledWith('Analista financiero');
    expect(el.querySelector('.accion.hecho')?.textContent).toContain('Es tu destino');
    expect(el.querySelector('.aviso-flotante')?.textContent).toContain(
      'Destino elegido: Analista financiero',
    );
  });

  it('«otro destino» abre el buscador', () => {
    const { fixture, el } = crear(FUTURO);
    el.querySelectorAll<HTMLButtonElement>('.destino')[3].click();
    fixture.detectChanges();
    expect(el.textContent).toContain('¿A qué puesto te gustaría llegar?');
  });
});
