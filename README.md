# flow-sketch

Anima las flechas de tus diagramas. Abre un SVG exportado desde
[Excalidraw](https://excalidraw.com) (o cualquier SVG con líneas), elige un
estilo y descarga el mismo diagrama con las flechas en movimiento.

![Diagrama de ejemplo con las flechas dibujándose en secuencia](docs/demo.svg)

**Pruébalo:** https://franklinruiz.github.io/flow-sketch/

## Qué hace

- **Anima todas las flechas de una vez.** Reconoce las flechas que exporta
  Excalidraw (y cualquier trazo con `marker-start` / `marker-end`) y deja las
  puntas sólidas.
- **Tres estilos**, con velocidad lenta, normal o rápida y sentido invertible:
  - *Marcha*: guiones que avanzan sin parar.
  - *Trazado*: la línea se dibuja desde el inicio.
  - *Punto viajero*: un punto recorre la línea, como un mensaje que viaja.
- **En secuencia**: las flechas se animan una tras otra, de izquierda a derecha,
  y el diagrama completo se ve un momento antes de repetir.
- **Flecha por flecha**: haz clic en una línea del dibujo y anímala o cámbiale
  el estilo desde el inspector.
- **Reproducción**: pausa y recorre la animación con la línea de tiempo.
- **Exporta** el SVG animado (`<nombre>-animado.svg`), un GIF (con fondo
  transparente opcional) o un video WebM / MP4. La duración propuesta es un
  bucle completo, para que la repetición no dé saltos.
- **Deshacer / rehacer** (Ctrl+Z, Ctrl+Y), **autoguardado** en el navegador y
  **pegar** un SVG con Ctrl+V.
- Los SVG importados se **limpian**: se quitan scripts, manejadores `on*` y
  enlaces `javascript:`.

Todo ocurre en el navegador: el diagrama no se sube a ningún servidor.

## Cómo se usa

1. En Excalidraw: *Exportar imagen → SVG*.
2. En flow-sketch: **Abrir SVG**, arrástralo al lienzo o pégalo con Ctrl+V.
3. **Animar flechas ▾** → elige estilo, velocidad y si va en secuencia →
   **Animar N flechas**.
4. **Descargar SVG** para usarlo en documentación, README o presentaciones, o
   **Exportar animación** para GIF o video.

Las animaciones son SMIL dentro del propio SVG: funcionan en un `<img>`, en
GitHub y en los navegadores actuales, sin JavaScript.

## Desarrollo

Requiere Node 20.19 o superior (Vite 8).

```bash
npm install
npm run dev      # servidor de desarrollo en http://localhost:5173/
npm test         # pruebas unitarias (Vitest + jsdom)
npm run build    # compila a dist/
```

Cada push a `main` ejecuta las pruebas, compila y publica en GitHub Pages
(`.github/workflows/deploy.yml`).

### Estructura

| Ruta | Qué contiene |
| --- | --- |
| `src/utils/arrowUtils.ts` | Detección de flechas y generación de las animaciones |
| `src/utils/animationExport.ts` | Exportación a GIF, WebM y MP4 |
| `src/utils/timing.ts` | Duración del bucle completo de la animación |
| `src/utils/svgUtils.ts` | Lectura y limpieza del SVG, selección por clic |
| `src/context/EditorContext.tsx` | Estado del editor, historial y autoguardado |
| `src/components/` | Interfaz: barra superior, árbol, lienzo, inspector |

### Dependencias destacadas

- [gif.js](https://github.com/jnordberg/gif.js) para codificar GIF.
- [Mediabunny](https://mediabunny.dev) (MPL-2.0) para WebM y MP4 con WebCodecs.
  Se carga solo al abrir el diálogo de exportación.
