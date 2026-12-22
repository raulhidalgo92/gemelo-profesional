// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { abrirModal } from './pantalla';

describe('abrirModal', () => {
  let arriba = 0;
  let dialogo: HTMLDialogElement;

  beforeEach(() => {
    vi.useFakeTimers();
    arriba = 120;
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => arriba);
    vi.stubGlobal('scrollTo', (o: ScrollToOptions) => (arriba = o.top!));
    dialogo = document.createElement('dialog');
    dialogo.showModal = vi.fn();
    abrirModal(dialogo);
  });

  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('al cerrar, la página vuelve a donde estaba aunque el teclado la mueva', () => {
    expect(dialogo.showModal).toHaveBeenCalled();
    arriba = 400; // el teclado ha desplazado la página de detrás
    dialogo.dispatchEvent(new Event('close'));
    expect(arriba).toBe(120);
    arriba = 300; // y la vuelve a mover al plegarse
    vi.advanceTimersByTime(600);
    expect(arriba).toBe(120);
    arriba = 500; // después, se desplaza con normalidad
    vi.advanceTimersByTime(2000);
    expect(arriba).toBe(500);
  });

  it('si se toca la pantalla nada más cerrar, no la mueve', () => {
    dialogo.dispatchEvent(new Event('close'));
    window.dispatchEvent(new Event('touchstart'));
    arriba = 300;
    vi.advanceTimersByTime(600);
    expect(arriba).toBe(300);
  });
});
