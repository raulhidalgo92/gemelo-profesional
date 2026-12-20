# 0009 · Entrenador: entrevista simulada y competencias demostradas

- **Estado**: aceptada
- **Fecha**: 2026-12-16

## Contexto

El Entrenador es el módulo en el que el usuario demuestra lo que sabe. La propuesta aprobada pide una entrevista simulada por oferta o por competencia, una práctica de inglés y una evaluación que actualice el gemelo: una competencia declarada en el CV pasa a **demostrada** cuando el usuario la justifica en una práctica. Como el resto de módulos se recalcula a partir del gemelo, lo que se demuestra aquí cambia también el encaje de Empleo, la ruta de Formación y las trayectorias de Mi futuro.

## Decisiones

### 1. Qué se practica

Hay cuatro tipos de práctica:

- **Oferta**: las ofertas del destino que se ven en Empleo, con el texto de la oferta y sus competencias.
- **Competencia**: las que faltan para el destino, luego las del CV; sin destino, solo las del CV.
- **Curso**: los de la ruta de Formación, para comprobar lo aprendido.
- **Inglés**: una entrevista en inglés que estima el nivel MCER.

Al empezar se guarda el objetivo (título, contexto y competencias candidatas) en la propia práctica: si la oferta se retira o la ruta cambia, la práctica sigue siendo legible.

### 2. Cinco preguntas: un plan y preguntas adaptadas

Al empezar, el modelo ligero prepara un plan de cinco temas con una pregunta cada uno, a partir del objetivo y de la experiencia del usuario. La primera pregunta sale del plan. Las siguientes las reformula el modelo ligero teniendo en cuenta la respuesta anterior, para que la conversación se parezca a una entrevista y no a un cuestionario. Si esa llamada falla, se usa la pregunta del plan y la práctica sigue.

El usuario puede preguntar antes «¿qué me vas a preguntar?»: el entrenador resume los temas y hace la primera pregunta. También puede editar una respuesta anterior; la conversación sigue desde ahí y se descarta lo posterior.

### 3. Valoración aparte

Valorar las cinco respuestas con el modelo principal tarda entre 15 y 20 segundos. Por eso no se hace al enviar la última respuesta: el entrenador cierra la conversación al momento y la interfaz pide la valoración en una llamada separada (`POST /terminar`), mostrando que se está preparando y permitiendo reintentar si falla. El usuario también puede terminar antes. Esa valoración es **parcial** y no cuenta en el gemelo; puede seguir por donde lo dejó.

### 4. Criterios

Cada respuesta se puntúa de 0 a 5 con un consejo que empieza por «Para mejorar:».

- Entrevistas: el método STAR (situación, tarea, acción y resultado), habitual en las entrevistas por competencias. La interfaz dice qué parte faltó en cada respuesta.
- Inglés: comprensión, gramática, vocabulario y fluidez, y un nivel MCER global.

La nota de la práctica es la media.

### 5. Cuándo una competencia pasa a demostrada

Solo cuentan las prácticas completas (las cinco respuestas).

- **Competencia**: se demuestra si la media es 3,5 o más. La evidencia es la mejor respuesta.
- **Oferta o curso**: la valoración indica qué competencias candidatas prueba cada respuesta. Se demuestran las que prueba una respuesta con 3,5 o más, con esa respuesta como evidencia. Se descartó exigir la media: en una entrevista larga una sola respuesta puede probar una competencia, y la media de temas distintos no dice nada de ella.

Al demostrarse, se crea o actualiza la competencia del gemelo (nivel demostrado y número de evidencias) y se guarda la evidencia con el fragmento de la respuesta y la práctica de la que sale.

### 6. Inglés: el nivel solo sube

El nivel estimado se guarda en la práctica. El del gemelo solo cambia si el estimado es mayor: una práctica corta con respuestas breves puede subestimar a alguien con un certificado, y bajarle el nivel por ello sería injusto y desmotivador.

### 7. Protección de datos

Las respuestas pasan por la seudonimización antes de llegar al modelo. El nombre del usuario se reconoce solo como palabra completa (antes, «Ana» se ocultaba dentro de «Analista»). Las llamadas tienen un límite por usuario y hora. La práctica guarda el texto, nunca audio.

### 8. Dictar las respuestas

El usuario puede responder hablando. El navegador graba el micrófono (Opus en WebM u Ogg; AAC en MP4 en Safari) y, al enviar, el servidor pasa el audio a texto con el modelo ligero de Gemini en la región europea (alrededor de un segundo) y lo descarta: no se guarda en disco ni se registra. Queda solo el texto, marcado como «Transcrito de tu voz». Es lo que recoge la propuesta: la voz se transcribe y se descarta, y nunca se usa para identificar a nadie.

- Dictando, el micrófono se abre solo cada vez que es su turno; las barras siguen el volumen real de la voz.
- «Escribir» para la grabación y pasa lo dicho a la caja, por si quiere corregirlo antes de enviarlo.
- Se descartó el reconocimiento de voz del propio navegador: en Chrome envía el audio a servidores de Google sin garantía de que se traten en la UE.
- El audio no se puede seudonimizar antes de enviarlo. El texto transcrito sí pasa por la seudonimización en las llamadas siguientes (preguntas y valoración).

### 9. Escuchar al entrenador

Cada mensaje del entrenador se puede escuchar. Las voces del navegador suenan artificiales, así que el audio se genera en el servidor. La voz se elige en la configuración (`voz_entrenador`) y el idioma sigue al de la práctica. Primero se usó Cloud Text-to-Speech (voces Chirp 3 HD, en la UE); desde la [decisión 0010](0010-entrenador-voz-y-documentos.md) se lee con el mismo modelo que la conversación por voz y Cloud Text-to-Speech queda como respaldo.

- Antes de enviarlo se quitan del texto los datos de contacto y los apellidos del usuario; queda solo el nombre de pila («Hola, Laura Gómez.» → «Hola, Laura.», ver decisión 0010).
- Solo se leen mensajes del entrenador de una práctica del propio usuario, con un límite por hora aparte del de la práctica.
- El navegador guarda el audio en su caché un día; la dirección incluye una huella del texto, así que un mensaje que cambia (al editar una respuesta) se vuelve a pedir.
- Si el servicio falla, lee la síntesis de voz del navegador.

### 10. Conversación por voz

La conversación en tiempo real (hablar y que el entrenador responda con voz) y los documentos adjuntos a una respuesta se deciden en la [decisión 0010](0010-entrenador-voz-y-documentos.md).

## Consecuencias

- Empleo, Formación y Mi futuro reflejan las competencias demostradas sin cambios, porque ya leen el gemelo.
- La conversación responde en uno o dos segundos por pregunta; la valoración tarda más, pero el usuario lo ve como un paso aparte.
- La fiabilidad de la puntuación del modelo es el punto débil: habrá que medirla en la evaluación (acuerdo con una valoración humana sobre respuestas sintéticas de distinta calidad).
- Los votos de cada pregunta (buena o mala) quedan guardados para revisar la calidad de las preguntas en la evaluación.
