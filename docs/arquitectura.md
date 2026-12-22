# Arquitectura

## Visión general

```
 ① REFERENCIA (1 vez)     ② OFERTAS (cada noche)   ③ USUARIO (al usarla)       ④ BAJO DEMANDA
 ESCO · O*NET · INE        SOC · ECyL (abiertos)     CV · LinkedIn (PDF)          "Pega la oferta"
 Cedefop                                             Entrevistas · Inglés         (LinkedIn u otra web)
        └──────────┬───────────┘                           └──────────┬──────────────┘
                   ▼                                                  ▼
        servicio INGESTA                                     servicio BACKEND
        normalizar + IA: todo                                normalizar + IA: CV → competencias,
        pasa a "idioma" ESCO                                 entrevista → nota y evidencias
                   └────────────────────┬─────────────────────────────┘
                                        ▼
                         BASE DE DATOS (PostgreSQL + pgvector)
                   Mercado: ofertas, competencias, transiciones, salarios
                   Usuario: GEMELO PROFESIONAL (competencias + evidencias)
                                        │
                                        ▼
                              FRONTEND (Angular)
              Mi futuro · Empleo · Formación · Entrenador
```

## Servicios

| Servicio  | Responsabilidad | Se comunica con |
|-----------|-----------------|-----------------|
| `db`      | Persistencia. Extensiones `vector` (similitud semántica), `pg_trgm` (búsqueda aproximada) y `unaccent`. | — |
| `ingesta` | Datos de referencia (entrada ①) y ofertas nocturnas (entrada ②). Idempotente: relanzar no duplica. | `db`, APIs externas, LLM |
| `backend` | API REST, autenticación, entradas ③ y ④, cálculo de encaje, recomendaciones y trayectorias. Ejecuta las migraciones al arrancar. | `db`, LLM, STT |
| `frontend`| Interfaz de usuario. En producción, nginx sirve los estáticos y redirige `/api` al backend. | `backend` |
| `caddy`   | (solo producción) HTTPS automático y proxy inverso. | `frontend` |
| `mailpit` | (solo desarrollo) Recoge los correos de la aplicación y los muestra en una web. | — |

La raíz del sitio (`/`) es la portada pública (`frontend/src/app/paginas/portada/`); con sesión iniciada, redirige a la aplicación. Se descarga aparte del resto de páginas, dibuja sus animaciones sin librerías externas y toma las cifras de `GET /api/mercado/resumen`.

`core/` es un paquete Python compartido por `backend` e `ingesta` para que ambos usen exactamente el mismo modelo de datos.

## Modelo de datos

**Mercado**
- `ocupacion`, `competencia`, `ocupacion_competencia`: clasificación ESCO (vocabulario común).
- `ocupacion_onet`, `transicion_onet`, `mapeo_esco_onet`: matriz de ocupaciones relacionadas de O*NET y su enlace con ESCO. Es la base del diagrama de Sankey.
- `oferta`, `oferta_competencia`: ofertas normalizadas y sus competencias ESCO, con el término original de la oferta que las justifica (ver [decisión 0003](decisiones/0003-extraccion-competencias.md)).
- `estadistica_salarial`, `correspondencia_cno_isco`: salarios agregados del INE por ocupación CNO-11 y su enlace con ISCO-08 (y, por tanto, con ESCO).

**Formación**
- `especialidad_formativa`, `especialidad_ocupacion`, `itinerario_formativo`: catálogo oficial del SEPE y sus ocupaciones relacionadas (CNO-11), que lo enlazan con ESCO. Cada especialidad tiene un vector semántico de su denominación para enlazarla con las competencias que faltan.
- `curso`: cursos programados por los servicios públicos de empleo (fecha, lugar y modalidad).

**Usuario**
- `usuario`: cuenta, consentimiento RGPD (fecha y versión), activación del correo y fin del asistente de bienvenida.
- `codigo_verificacion`: código y enlace de activación pendientes (solo su HMAC). `sesion_usuario`: sesiones abiertas (solo el HMAC del token de la cookie). Ver [decisión 0004](decisiones/0004-registro-y-sesiones.md).
- `gemelo`: gemelo profesional (nivel de inglés, trayectoria seudonimizada, ocupaciones ESCO del puesto actual y del anterior, y el destino elegido en «Mi futuro»; ver [decisión 0006](decisiones/0006-mi-futuro.md)).
- `gemelo_competencia`: nivel **declarado** y **demostrado** de cada competencia.
- `evidencia`: qué respalda cada nivel (fragmento de CV, respuesta de entrevista, test).
- `entrevista`: prácticas del Entrenador: qué se practica (oferta, competencia, curso o inglés), el plan de preguntas, los turnos de la conversación, el estado y la valoración (sin audio). Ver [decisión 0009](decisiones/0009-entrenador.md).

## Uso de modelos de lenguaje

El acceso a los modelos se encapsula en `core/src/gemelo_core/ia.py` con la interfaz `ClienteIA`. La implementación por defecto usa Gemini en Vertex AI con región europea; otra implementación admite cualquier API compatible con OpenAI, lo que permite comparar modelos en la evaluación. Antes de cualquier llamada con datos de usuario se aplica `seudonimizacion.py`. Ver [decisión 0002](decisiones/0002-proveedor-ia.md).

El Entrenador hace cuatro tipos de llamada: el plan de la entrevista y cada pregunta adaptada a la respuesta anterior, con el modelo ligero para que la conversación responda en uno o dos segundos; la valoración final, con el modelo principal a temperatura 0, y, si el usuario dicta, la transcripción de su voz con el modelo ligero (`ClienteIA.transcribir`; el audio se procesa en memoria y se descarta). Las tres primeras devuelven JSON validado con Pydantic. Además, la conversación por voz usa el modelo de audio en tiempo real (`ClienteIA.conversar`): el navegador habla con el backend por WebSocket y el backend con el modelo, y cada intercambio se guarda como texto en los mismos turnos. Ver [decisión 0010](decisiones/0010-entrenador-voz-y-documentos.md).

## Decisiones

Ver [docs/decisiones](decisiones/).
