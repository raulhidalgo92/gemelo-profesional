// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0

/** Pantalla de móvil (por debajo de 40rem): las acciones se abren en hojas desde abajo */
export function esMovil(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(width < 40rem)').matches;
}

/** Se maneja con el dedo (móvil o tableta): al escribir sale el teclado en pantalla */
export function esTactil(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/** Lo que tarda en plegarse el teclado del móvil tras cerrar una hoja (ms) */
const TECLADO = 600;

/**
 * Abre un diálogo modal y, al cerrarlo, deja la página donde estaba. En el iPhone, al escribir
 * en una hoja, el teclado desplaza también la página de detrás y Safari no la devuelve a su
 * sitio: al guardar se perdía de vista lo que se acababa de cambiar.
 */
export function abrirModal(dialogo: HTMLDialogElement): void {
  const arriba = window.scrollY;
  const ruta = location.pathname;
  dialogo.addEventListener(
    'close',
    () => {
      const volver = () => {
        // Si al cerrar se ha ido a otra página, o se ha abierto otra hoja, no se toca
        if (location.pathname !== ruta || dialogo.open || window.scrollY === arriba) return;
        window.scrollTo({ top: arriba, behavior: 'instant' });
      };
      volver();
      // El teclado termina de plegarse después, y puede volver a moverla. Si mientras tanto
      // se toca la pantalla, manda quien la toca
      const fin = new AbortController();
      window.visualViewport?.addEventListener('resize', volver, { signal: fin.signal });
      window.addEventListener('touchstart', () => fin.abort(), { signal: fin.signal });
      setTimeout(() => {
        if (!fin.signal.aborted) volver();
        fin.abort();
      }, TECLADO);
    },
    { once: true },
  );
  dialogo.showModal();
}
