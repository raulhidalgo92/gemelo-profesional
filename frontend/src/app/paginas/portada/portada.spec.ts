// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { PortadaPagina } from './portada';
import { PrivacidadPublicaPagina } from './privacidad';

/** El navegador simulado de las pruebas no trae observadores ni lienzos. */
class ObservadorSimulado {
  observe() {}
  disconnect() {}
}

// La portada es grande: pintarla la primera vez tarda casi un segundo y, con el equipo cargado,
// puede pasar del límite de 5 s por prueba
describe('Portada', { timeout: 15_000 }, () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', ObservadorSimulado);
    vi.stubGlobal('ResizeObserver', ObservadorSimulado);
    vi.stubGlobal('scrollTo', vi.fn());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    TestBed.configureTestingModule({
      imports: [PortadaPagina],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function crear() {
    const pagina = TestBed.createComponent(PortadaPagina);
    pagina.detectChanges();
    const html = pagina.nativeElement as HTMLElement;
    const resumen = TestBed.inject(HttpTestingController).expectOne('/api/mercado/resumen');
    const cifras = () => {
      pagina.detectChanges();
      return [...html.querySelectorAll('dd')].map((d) => d.textContent);
    };
    return { pagina, html, resumen, cifras };
  }

  it('lleva al registro, a la entrada y a la privacidad', () => {
    const { html } = crear();
    const destinos = [...html.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(destinos.filter((d) => d === '/registro').length).toBe(3);
    expect(destinos).toContain('/entrar');
    expect(destinos).toContain('/privacidad');
  });

  it('cada enlace del menú tiene su apartado y lo muestra sin cambiar de página', () => {
    const { html } = crear();
    const enlaces = [...html.querySelectorAll<HTMLAnchorElement>('nav a')];
    expect(enlaces.map((a) => a.textContent)).toEqual(['Cómo funciona', 'Datos', 'Privacidad']);
    for (const a of enlaces) {
      expect(html.querySelector(new URL(a.href).hash)).not.toBeNull();
      const clic = new MouseEvent('click', { bubbles: true, cancelable: true });
      a.dispatchEvent(clic);
      expect(clic.defaultPrevented).toBe(true);
    }
    expect(scrollTo).toHaveBeenCalledTimes(3);
  });

  it('muestra las cifras reales de lo cargado', () => {
    const { resumen, cifras } = crear();
    resumen.flush({ ofertas: 6001, formaciones: 7600, competencias: 14000, ocupaciones: 950 });
    expect(cifras()).toEqual(['6.001', '7.600', '14.000', '950']);
  });

  it('si la API no responde, muestra las últimas conocidas', () => {
    const { resumen, cifras } = crear();
    resumen.error(new ProgressEvent('error'));
    expect(cifras()).toEqual(['5.958', '7.544', '13.479', '2.938']);
  });

  it('al resaltar una fuente, destaca los módulos que la usan', () => {
    const { pagina, html } = crear();
    const formaciones = html.querySelectorAll<HTMLButtonElement>('.entra button')[1];
    formaciones.click();
    pagina.detectChanges();
    const modulos = [...html.querySelectorAll('.sale .si')].map((b) => b.textContent?.trim());
    expect(modulos).toEqual(['Formación', 'Entrenador']);
  });

  it('la privacidad pública lleva la misma cabecera y vuelve a los apartados', () => {
    const pagina = TestBed.createComponent(PrivacidadPublicaPagina);
    pagina.detectChanges();
    const html = pagina.nativeElement as HTMLElement;
    expect(html.querySelectorAll('main section').length).toBe(5);
    // El índice lleva a los cinco apartados
    for (const a of html.querySelectorAll<HTMLAnchorElement>('main nav a')) {
      expect(html.querySelector(`section${new URL(a.href).hash}`)).not.toBeNull();
    }
    expect(html.querySelectorAll('main nav a').length).toBe(5);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    html.querySelectorAll<HTMLAnchorElement>('header nav a')[1].click();
    expect(navegar).toHaveBeenCalledWith('/#datos');
  });
});
