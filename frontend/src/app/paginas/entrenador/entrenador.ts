// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Flag,
  LucideAngularModule,
  Search,
} from 'lucide-angular';

import { conEsqueleto } from '../../nucleo/esqueleto';
import {
  EntrenadorService,
  OpcionesEntrenador,
  OpcionPractica,
} from '../../nucleo/entrenador.service';
import { FilaPractica } from './fila-practica';
import { IlustracionEntrenador } from './ilustracion';

type Pestana = 'ofertas' | 'competencias' | 'formaciones';

/** Se ven cinco y «Ver más» añade otras cinco, sin páginas: no se pierde lo ya visto */
export const POR_TANDA = 5;

const PESTANAS: { clave: Pestana; texto: string; ayuda: string; buscar: string }[] = [
  {
    clave: 'ofertas',
    texto: 'Ofertas',
    ayuda: 'La entrevista que te harían para ese puesto.',
    buscar: 'Busca una oferta',
  },
  {
    clave: 'competencias',
    texto: 'Competencias',
    ayuda: 'Demuestra lo que sabes. Si lo consigues, se suma a tu gemelo.',
    buscar: 'Busca una competencia',
  },
  {
    clave: 'formaciones',
    texto: 'Formaciones',
    ayuda: 'Comprueba lo que has aprendido en un curso.',
    buscar: 'Busca un curso',
  },
];

const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** «Entrenador»: qué practicar (ofertas del destino, competencias y cursos de la ruta) y lo
 *  que llevas practicado. Practicada → su resultado; a medias → sigue; nueva → la antesala. */
@Component({
  selector: 'app-entrenador',
  imports: [FilaPractica, IlustracionEntrenador, LucideAngularModule, RouterLink],
  templateUrl: './entrenador.html',
  styleUrl: './entrenador.css',
})
export class EntrenadorPagina {
  private readonly servicio = inject(EntrenadorService);
  private readonly router = inject(Router);

  protected readonly iconos = { ArrowRight, ChevronDown, ChevronRight, Flag, Search };
  protected readonly pestanas = PESTANAS;

  /** undefined: cargando · null: error */
  protected readonly datos = signal<OpcionesEntrenador | null | undefined>(undefined);
  /** Sin destino se empieza por las competencias del CV, lo único que se puede practicar */
  protected readonly pestana = linkedSignal<Pestana>(() =>
    this.datos()?.destino === null ? 'competencias' : 'ofertas',
  );
  protected readonly busqueda = signal('');
  protected readonly cuantas = linkedSignal({
    source: () => [this.pestana(), this.busqueda()],
    computation: () => POR_TANDA,
  });

  protected readonly actual = computed(() => PESTANAS.find((p) => p.clave === this.pestana())!);
  /** Sin destino, ofertas y cursos dependen de él: en su lugar, «Elige tu destino» */
  protected readonly cerrada = computed(
    () => this.datos()?.destino === null && this.pestana() !== 'competencias',
  );
  private readonly coinciden = computed(() => {
    const d = this.datos();
    if (!d) return [];
    const todas = d[this.pestana()];
    const q = sinTildes(this.busqueda().trim());
    return q ? todas.filter((o) => sinTildes(`${o.titulo} ${o.detalle}`).includes(q)) : todas;
  });
  protected readonly visibles = computed(() => this.coinciden().slice(0, this.cuantas()));
  protected readonly quedan = computed(() => this.coinciden().length - this.visibles().length);

  constructor() {
    conEsqueleto(this.servicio.opciones())
      .pipe(takeUntilDestroyed())
      .subscribe((d) => this.datos.set(d));
  }

  protected total(p: Pestana): number {
    return this.datos()?.[p].length ?? 0;
  }

  /** «Llevas 3 prácticas hechas» y, debajo, lo que han cambiado en tu gemelo */
  protected readonly subtitulo = computed(() => {
    const d = this.datos();
    if (!d) return '';
    const partes = [
      d.demostradas &&
        `${d.demostradas} ${d.demostradas === 1 ? 'competencia demostrada' : 'competencias demostradas'}`,
      d.en_curso && `${d.en_curso} a medias`,
    ].filter(Boolean);
    return partes.join(' · ');
  });

  protected elegir(o: OpcionPractica): void {
    const u = o.ultima;
    if (u && (u.estado === 'terminada' || u.respondidas)) {
      this.router.navigate(['/entrenador/practica', u.id]);
      return;
    }
    this.router.navigate(['/entrenador/practica', 'nueva'], {
      queryParams: { tipo: o.tipo, ref: o.referencia },
      state: { titulo: o.titulo },
    });
  }
}
