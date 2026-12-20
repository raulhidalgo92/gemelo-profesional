# 0010 · Entrenador: conversación por voz y documentos adjuntos

- **Estado**: aceptada
- **Fecha**: 2026-12-17

## Contexto

Con la [decisión 0009](0009-entrenador.md) el usuario ya podía escribir o dictar sus respuestas y escuchar al entrenador, pero una entrevista real se hace hablando y, a veces, con algún papel que respalda lo que se cuenta. Quedaban dos piezas del prototipo: «Prefiero hablar» (conversar por voz como en una llamada) y el botón «+» para adjuntar un documento a una respuesta.

## Decisiones

### 1. Conversación en tiempo real con la Live API de Gemini

Se usa el modelo de audio en tiempo real de Gemini en Vertex AI (`llm_modelo_voz`, `gemini-3.8-live`), disponible en la multirregión `eu`. En las pruebas conecta en medio segundo y empieza a responder con voz en menos de un segundo después de que el usuario calla. La voz es la misma que la de «Escuchar» (`voz_entrenador`).

Se descartó encadenar las piezas que ya había (transcribir, pedir la siguiente pregunta y sintetizarla): cada turno tardaría tres o cuatro segundos y no se podría interrumpir al entrenador.

### 2. El navegador habla con el backend, no con Google

El navegador abre un WebSocket con el backend (`/api/entrenador/practicas/{id}/vivo`) y el backend abre la sesión con el modelo. Así la credencial de Google no sale del servidor, la conexión exige la sesión del usuario (la cookie) y solo se acepta desde el origen de la propia aplicación. Hay un límite de conexiones por hora y usuario.

- Del navegador al backend: la voz en PCM de 16 bits a 16 kHz y los avisos de que el usuario empieza y termina de hablar.
- Del backend al navegador: la voz del entrenador (PCM a 24 kHz), lo que se va oyendo y diciendo, y la práctica actualizada al cerrar cada intercambio.
- El proveedor corta cada conexión a los pocos minutos: el navegador abre otra y se sigue donde se estaba.

Al empezar con «Prefiero hablar», el entrenador lee en voz alta la primera pregunta. El micrófono se prepara mientras se genera la pregunta, y la pregunta no aparece escrita hasta que empieza a sonar (como mucho se esperan ocho segundos): así texto y voz salen a la vez, en lugar de verse la pregunta un par de segundos antes de oírla. Su transcripción no se vuelve a escribir.

### 3. El turno lo marca el navegador

La detección automática de voz del modelo no reaccionó en las pruebas con voz sintética, así que se desactiva y es el navegador el que decide cuándo empieza y termina de hablar el usuario, por el volumen. El umbral se adapta al ruido de fondo y se sube mientras habla el entrenador, para que su voz no cuente como del usuario. Si el usuario habla mientras el entrenador habla, este se calla: el corte también lo decide el navegador. Con altavoces (sin auriculares), la voz del entrenador se cuela por el micrófono aunque el navegador cancele el eco; en las pruebas llegó a cortarle y a guardarse como respuesta del usuario. Por eso:

- Para cortarle hay que hablar más fuerte y más rato (300 ms) que para empezar a responder.
- Mientras lee la pregunta que ya está escrita, la voz no le corta; solo tocar la gota.
- El servidor descarta lo «oído» que coincide con lo que acaba de decir el entrenador (la mayoría de sus grupos de tres palabras están en su último mensaje): no se muestra ni se guarda.
- Si la lectura de la pregunta se interrumpe, lo que quedaba por leer no se guarda como un mensaje nuevo.

### 4. Lo hablado se guarda como texto, en los mismos turnos

Cada intercambio (la respuesta del usuario y lo siguiente que dice el entrenador) se guarda con las transcripciones de los dos, en el mismo formato que una práctica escrita y marcado como voz. Por eso la valoración, la edición, el resultado y el paso de competencias a demostradas no cambian, y se puede pasar de hablar a escribir en cualquier momento. Las instrucciones del modelo llevan el plan de preguntas, lo conversado hasta entonces y en qué pregunta se está. Si se empieza hablando, el entrenador lee en voz alta la primera pregunta.

Las preguntas las cuenta el backend, no el modelo. Al principio el modelo solo sabía por qué pregunta iba al conectar y debía despedirse por su cuenta tras la quinta respuesta; en una prueba real hizo otra pregunta cuando la entrevista ya se había cerrado. Ahora:

- Cada vez que el usuario empieza a hablar, el backend le manda al modelo una nota escrita con el número de pregunta y lo que toca después (la siguiente o la despedida).
- Si aun así no se despide tras la última respuesta, esa pregunta de más no se guarda y se le pide que se despida.
- Un sonido suelto («mhm», «eh») no cuenta como respuesta: el entrenador repite la pregunta.

### 5. Protección de datos de la voz

A diferencia del texto, la voz no se puede seudonimizar antes de enviarla. Lo que controla el backend (las instrucciones, con el plan y lo hablado antes) sí se seudonimiza, salvo el nombre de pila: el entrenador saluda y se despide con él («Hola, Laura.»), y sin él lo escrito y lo hablado no coincidían. El nombre completo y los apellidos se cambian por marcadores. El audio solo pasa por memoria: no se guarda ni se registra. El dictado (decisión 0009) ya enviaba la voz sin seudonimizar. Las dos cosas se explican en un apartado nuevo de la política de privacidad (versión 2026-12), que pide no decir datos identificativos al hablar.

### 6. «Escuchar» con la misma voz

Aunque llevan el mismo nombre, la voz del modelo en tiempo real y la de Cloud Text-to-Speech (Chirp 3 HD) suenan distintas: al pasar de conversar a escuchar un mensaje parecía otra persona. Por eso el altavoz también usa el modelo de la conversación, con unas instrucciones de lector («lee exactamente el texto entre comillas»), y el texto va con el nombre de pila del usuario, sin apellidos ni contactos.

- Ese modelo genera la voz más o menos al ritmo al que se habla: un mensaje de diez segundos tarda unos diez en completarse. Por eso el backend la envía a medida que llega (WAV de longitud desconocida) y el navegador la reproduce con Web Audio desde el primer trozo, en alrededor de un segundo. El elemento `<audio>` no sirve: espera a tener varios segundos antes de empezar.
- El navegador la guarda en su caché un día, como antes.
- Si el modelo no empieza a leer en unos segundos o falla la conexión, se lee con Cloud Text-to-Speech (MP3) y, si también falla, con la voz del navegador.

### 7. Documentos adjuntos a una respuesta

El usuario puede adjuntar a una respuesta un PDF, un Word (.docx) o un texto de hasta 10 MB: un certificado, un informe o cualquier otra prueba de lo que cuenta. Igual que con el CV, se extrae el texto, se quitan los datos de contacto y se guarda solo un extracto de unos 6.000 caracteres. El archivo se descarta.

- La siguiente pregunta tiene en cuenta un fragmento del documento y la valoración lo recibe entero, como prueba de la respuesta, seudonimizado como el resto.
- El documento apoya la respuesta, no la sustituye: hay que escribir algo con él. Al principio se podía enviar solo, pero gastaba una de las cinco preguntas sin responderla.
- Si el documento no guarda relación con la pregunta, el entrenador lo dice y continúa (antes llegó a suponer que había fallado la subida); en la valoración no suma ni resta.
- Al editar el texto de una respuesta, el documento sigue con ella.
- No se adjunta mientras se dicta o se conversa por voz, ni antes de empezar la práctica.

## Consecuencias

- La voz del entrenador es la misma al conversar y al escuchar un mensaje; a cambio, escuchar un mensaje cuesta una conexión al modelo en tiempo real (más cara que la síntesis de voz) la primera vez que se pide.
- La conversación por voz responde en alrededor de un segundo y se puede interrumpir, como una entrevista real.
- La detección de voz por volumen puede cortar antes de tiempo con pausas largas o activarse con mucho ruido; el usuario puede silenciar el micrófono o volver a escribir.
- El modelo de voz decide cómo formular cada pregunta a partir del plan: si el usuario pide que le repita la pregunta, esa petición cuenta como respuesta. Se acepta porque la pregunta se ve escrita en pantalla.
- Hay que medir en la evaluación si la valoración cambia cuando las respuestas son habladas (transcripciones menos cuidadas que un texto escrito).
