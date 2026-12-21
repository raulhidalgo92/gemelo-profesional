// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0

/** Versión del texto: la misma que se registra al aceptar el consentimiento. */
export const VERSION_PRIVACIDAD = '2026-12';

export const SECCIONES_PRIVACIDAD = [
  {
    id: 'responsable',
    titulo: 'Quién trata tus datos y para qué',
    texto:
      'Esta aplicación es un prototipo desarrollado como Trabajo Fin de Grado en la Universidad Internacional de La Rioja. Tus datos se usan únicamente para crear tu gemelo profesional y ofrecerte recomendaciones de empleo, formación y trayectoria. La base legal es tu consentimiento, que puedes retirar en cualquier momento.',
  },
  {
    id: 'datos-guardados',
    titulo: 'Qué datos guardamos',
    texto:
      'Tu nombre, tu correo, tu contraseña cifrada, la fecha y versión de este consentimiento, y las competencias y la experiencia que extraemos de tu currículum. El archivo del CV se elimina nada más analizarlo. No guardamos audio ni vídeo de las entrevistas simuladas: la voz se transcribe y se descarta.',
  },
  {
    id: 'inteligencia-artificial',
    titulo: 'Inteligencia artificial',
    texto:
      'Para analizar tu CV usamos modelos de lenguaje que se ejecutan en servidores de la Unión Europea. Antes de enviarles el texto, sustituimos tus datos identificativos (nombre, correo, teléfono, documento de identidad) por marcadores.',
  },
  {
    id: 'entrenador',
    titulo: 'Entrenador: tu voz y tus documentos',
    texto:
      'Si dictas una respuesta o conversas por voz con el entrenador, tu voz se envía en ese momento a un modelo de Google (Gemini) que se ejecuta en servidores de la Unión Europea, para pasarla a texto y responderte. A diferencia del texto, la voz no se puede seudonimizar antes de enviarla, así que evita decir datos que te identifiquen, como tu nombre completo, tu teléfono o tu dirección. No guardamos el audio ni lo usamos para identificarte: solo queda el texto de tus respuestas. Para que el entrenador te salude y te lea sus mensajes en voz alta, a ese modelo le llega tu nombre de pila, pero nunca tus apellidos ni tus datos de contacto. Si adjuntas un documento a una respuesta, guardamos solo su texto, sin datos de contacto, y el archivo se elimina.',
  },
  {
    id: 'derechos',
    titulo: 'Tus derechos',
    texto:
      'Puedes acceder a tus datos, corregirlos o borrar tu cuenta con todos sus datos desde la propia aplicación. También puedes reclamar ante la Agencia Española de Protección de Datos.',
  },
];
