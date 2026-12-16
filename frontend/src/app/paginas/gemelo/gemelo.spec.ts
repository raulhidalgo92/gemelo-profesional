// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MIN_ESQUELETO } from '../../nucleo/esqueleto';
import { CompetenciaGemelo, GemeloService, ResumenGemelo } from '../../nucleo/gemelo.service';
import { SesionService } from '../../nucleo/sesion.service';
import { GemeloPagina } from './gemelo';

const PERFIL = {
  resumen: 'Administrativa contable con 8 años de experiencia.',
  experiencias: [
    { puesto: 'Auxiliar administrativa', sector: 'Logística', inicio: 2018, fin: 2020 },
    { puesto: 'Administrativa contable', sector: 'Logística', inicio: 2020, fin: null },
  ],
  formacion: [{ titulo: 'Técnico Superior en Administración', inicio: 2016, fin: 2018 }],
  nivel_ingles: 'B2',
};

function competencia(titulo: string, alcance: string, demostrada = false): CompetenciaGemelo {
  return {
    uri: titulo,
    titulo,
    tipo: 'skill',
    alcance,
    origen: titulo,
    anadida: false,
    demostrada,
  };
}

function crear(resumen: ResumenGemelo, competencias: CompetenciaGemelo[]): HTMLElement {
  TestBed.configureTestingModule({
    imports: [GemeloPagina],
    providers: [
      provideRouter([]),
      { provide: SesionService, useValue: { usuario: signal({ nombre: 'Laura' }) } },
      {
        provide: GemeloService,
        useValue: { resumen: () => of(resumen), competencias: () => of(competencias) },
      },
    ],
  });
  // El panel muestra las siluetas un mínimo de tiempo: se adelanta el reloj
  vi.useFakeTimers();
  const fixture = TestBed.createComponent(GemeloPagina);
  fixture.detectChanges();
  vi.advanceTimersByTime(MIN_ESQUELETO);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('GemeloPagina', () => {
  afterEach(() => vi.useRealTimers());

  it('mientras carga muestra las siluetas del panel', () => {
    TestBed.configureTestingModule({
      imports: [GemeloPagina],
      providers: [
        provideRouter([]),
        { provide: SesionService, useValue: { usuario: signal({ nombre: 'Laura' }) } },
        {
          provide: GemeloService,
          useValue: {
            resumen: () => of({ perfil: null, actualizado_en: null, destino: null }),
            competencias: () => of([]),
          },
        },
      ],
    });
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(GemeloPagina);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-esqueleto-gemelo')).not.toBeNull();
    vi.advanceTimersByTime(MIN_ESQUELETO);
    fixture.detectChanges();
    expect(el.querySelector('app-esqueleto-gemelo')).toBeNull();
  });

  it('resume el perfil, la trayectoria y las competencias por alcance', () => {
    const el = crear({ perfil: PERFIL, actualizado_en: new Date().toISOString(), destino: null }, [
      competencia('inglés', 'transversal', true),
      competencia('contabilidad', 'sector-specific'),
      competencia('facturación', 'sector-specific'),
    ]);
    const texto = el.textContent!.replace(/\s+/g, '');

    expect(texto).toContain('Hola,Laura');
    expect(texto).toContain('Administrativacontable·8añosdeexperiencia·InglésB2');
    expect(texto).toContain('Actualizadohoy');
    // Al entrar se muestra el trabajo actual
    expect(texto).toContain('Administrativacontable·Logística2020–actualidadExperiencia');
    expect(texto).toContain('1de3demostradas');
    expect(texto).toContain('DetusectorTuespecialidad0de2');
    // Tareas: cuenta, CV y una competencia demostrada; falta elegir destino
    expect(texto).toContain('Tuavance3de5');
    expect(texto).toContain('SiguientetareaEligetudestino');
    expect(texto).toContain('Último:Primeraevidencia');
  });

  it('con competencias pero sin trayectoria, el gemelo aún no está creado', () => {
    const el = crear({ perfil: null, actualizado_en: null, destino: null }, [
      competencia('inglés', 'transversal'),
    ]);
    expect(el.textContent!.replace(/\s+/g, '')).toContain('SiguientetareaSubetuCV');
    expect(el.querySelectorAll('.logro.conseguido')).toHaveLength(0);
  });

  it('con destino, los accesos se abren y hablan de ese puesto', () => {
    const destino = {
      titulo: 'Analista contable',
      ofertas: 337,
      cursos: 1,
      horas_formacion: 25,
      tiene: 11,
      faltan: 2,
    };
    const el = crear({ perfil: PERFIL, actualizado_en: null, destino }, []);
    const texto = el.textContent!.replace(/\s+/g, ' ');

    expect(el.querySelector('a.destino b')?.textContent).toContain('Analista contable');
    const accesos = [...el.querySelectorAll<HTMLAnchorElement>('a.acceso')];
    expect(accesos.map((a) => a.getAttribute('href'))).toEqual([
      '/empleo',
      '/formacion',
      '/entrenador',
    ]);
    // Cuánto lleva del destino: 11 de 13, con un tramo por competencia
    expect(el.querySelector('.cuanto')!.textContent!.replace(/\s+/g, ' ')).toContain('11 de 13');
    expect(el.querySelectorAll('.tramos i.si')).toHaveLength(11);
    expect(texto).toContain('Te faltan 2 para llegar');
    // Cada acceso, con su cifra
    expect([...el.querySelectorAll('.cifra')].map((c) => c.textContent)).toEqual(['337', '1', '2']);
    expect(texto).toContain('Abiertas para tu destino');
    expect(texto).toContain('Cubren lo que te falta');
    expect(texto).toContain('Sobre lo que te falta');
    expect(texto).not.toContain('Las verás al elegir tu destino');
    expect(el.textContent!.replace(/\s+/g, '')).not.toContain('SiguientetareaEligetudestino');
  });

  it('sin CV invita a subirlo', () => {
    const el = crear({ perfil: null, actualizado_en: null, destino: null }, []);
    expect(el.querySelector('app-trayectoria')!.textContent).toContain('Subir CV');
    expect(el.textContent!.replace(/\s+/g, '')).toContain('SiguientetareaSubetuCV');
    expect(el.querySelectorAll('.logro.conseguido')).toHaveLength(0);
  });
});
