// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ArrowRight, ChevronDown, LucideAngularModule, MapPin } from 'lucide-angular';
import { map } from 'rxjs';

import { EmpleoService, OfertaResumen, Ofertas } from '../../nucleo/empleo.service';
import { conEsqueleto } from '../../nucleo/esqueleto';
import { FilaOferta } from './fila-oferta';
import { PegarOferta } from './pegar-oferta';

/** Filas que se ven al principio y que añade cada «Ver más» */
const PRIMERAS = 5;
const POR_VEZ = 20;

/** Empleo: ofertas abiertas para el destino, de la que más encaja a la que menos, y una
 *  caja para comparar cualquier oferta vista en otro sitio. */
@Component({
  selector: 'app-empleo',
  imports: [FilaOferta, LucideAngularModule, PegarOferta, RouterLink],
  templateUrl: './empleo.html',
  styleUrl: './empleo.css',
})
export class EmpleoPagina {
  private readonly servicio = inject(EmpleoService);

  protected readonly iconos = { ArrowRight, ChevronDown, MapPin };
  protected readonly comparar = toSignal(
    inject(ActivatedRoute).fragment.pipe(map((f) => f === 'comparar')),
    { initialValue: false },
  );

  /** undefined: cargando · null: error */
  protected readonly datos = signal<Ofertas | null | undefined>(undefined);
  protected readonly provincia = signal('');
  /** Las del destino en todas las provincias, para la franja */
  protected readonly totalDestino = signal(0);
  /** Ofertas ya recibidas (llegan por páginas) y cuántas se ven */
  private readonly recibidas = signal<OfertaResumen[]>([]);
  private readonly cuantas = signal(PRIMERAS);
  protected readonly cargandoMas = signal(false);

  protected readonly visibles = computed(() => this.recibidas().slice(0, this.cuantas()));
  protected readonly resto = computed(() => (this.datos()?.total ?? 0) - this.visibles().length);
  protected readonly siguientes = computed(() => Math.min(this.resto(), POR_VEZ));

  constructor() {
    // La primera vez, con las siluetas; al cambiar de provincia, la lista se sustituye sin más
    conEsqueleto(this.servicio.ofertas('')).subscribe((d) => this.recibir(d));
  }

  protected cambiarProvincia(valor: string): void {
    this.provincia.set(valor);
    this.cargar();
  }

  protected verMas(): void {
    const quiere = this.cuantas() + POR_VEZ;
    const recibidas = this.recibidas();
    if (quiere <= recibidas.length || recibidas.length >= (this.datos()?.total ?? 0)) {
      this.cuantas.set(quiere);
      return;
    }
    this.cargandoMas.set(true);
    this.servicio.ofertas(this.provincia(), recibidas.length).subscribe({
      next: (d) => {
        this.recibidas.update((xs) => [...xs, ...d.ofertas]);
        this.cuantas.set(quiere);
        this.cargandoMas.set(false);
      },
      error: () => this.cargandoMas.set(false),
    });
  }

  private cargar(): void {
    this.servicio.ofertas(this.provincia()).subscribe({
      next: (d) => this.recibir(d),
      error: () => this.datos.set(null),
    });
  }

  private recibir(d: Ofertas | null): void {
    this.datos.set(d);
    if (!d) return;
    if (!this.provincia()) this.totalDestino.set(d.total);
    this.recibidas.set(d.ofertas);
    this.cuantas.set(PRIMERAS);
  }
}
