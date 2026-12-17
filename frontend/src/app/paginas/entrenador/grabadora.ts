// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0

/** Formatos que transcribe el servidor, por orden de preferencia (Chrome y Firefox graban
 *  Opus en WebM u Ogg; Safari, AAC en MP4) */
const FORMATOS = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'];

/** El dictado puede durar hasta cinco minutos */
export const MAX_SEGUNDOS = 300;

export const puedeGrabar = (): boolean =>
  typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

/**
 * Graba el micrófono para dictar una respuesta. El audio se queda en memoria hasta que se
 * envía a transcribir; nunca se guarda. Mientras graba, avisa del volumen (de 0 a 1) para
 * dibujar las barras.
 */
export class Grabadora {
  private flujo?: MediaStream;
  private grabador?: MediaRecorder;
  private trozos: Blob[] = [];
  private contexto?: AudioContext;
  private reloj?: ReturnType<typeof setInterval>;

  constructor(private readonly alOir: (volumen: number) => void) {}

  /** Pide el micrófono (la primera vez, el navegador pregunta) y empieza a grabar */
  async empezar(): Promise<void> {
    this.flujo = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    const mimeType = FORMATOS.find((f) => MediaRecorder.isTypeSupported?.(f));
    this.grabador = new MediaRecorder(this.flujo, mimeType ? { mimeType } : undefined);
    this.trozos = [];
    this.grabador.ondataavailable = (e) => e.data.size && this.trozos.push(e.data);
    this.grabador.start(1000);
    this.medir(this.flujo);
  }

  /** Para y devuelve lo grabado */
  parar(): Promise<Blob> {
    const g = this.grabador;
    if (!g || g.state === 'inactive') return Promise.resolve(new Blob());
    return new Promise((listo) => {
      g.onstop = () => {
        const tipo = g.mimeType || this.trozos[0]?.type || 'audio/webm';
        listo(new Blob(this.trozos, { type: tipo }));
        this.trozos = [];
      };
      g.stop();
      this.soltar();
    });
  }

  /** Descarta lo grabado */
  cancelar(): void {
    if (this.grabador && this.grabador.state !== 'inactive') {
      this.grabador.onstop = null;
      this.grabador.stop();
    }
    this.trozos = [];
    this.soltar();
  }

  /** Volumen aproximado (RMS) unas doce veces por segundo */
  private medir(flujo: MediaStream): void {
    const Contexto =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Contexto) return;
    this.contexto = new Contexto();
    const analizador = this.contexto.createAnalyser();
    analizador.fftSize = 512;
    this.contexto.createMediaStreamSource(flujo).connect(analizador);
    const datos = new Uint8Array(analizador.fftSize);
    this.reloj = setInterval(() => {
      analizador.getByteTimeDomainData(datos);
      let suma = 0;
      for (const d of datos) suma += ((d - 128) / 128) ** 2;
      // La voz normal ronda un RMS de 0,05–0,2: se amplía para que las barras se muevan
      this.alOir(Math.min(1, Math.sqrt(suma / datos.length) * 5));
    }, 80);
  }

  /** Apaga el micrófono (el piloto del navegador se apaga) */
  private soltar(): void {
    clearInterval(this.reloj);
    this.flujo?.getTracks().forEach((t) => t.stop());
    this.flujo = undefined;
    this.contexto?.close().catch(() => undefined);
    this.contexto = undefined;
  }
}
