# AI Environment Explorer

Extensión de Visual Studio Code que analiza el repositorio abierto y muestra, en un dashboard oscuro integrado con VS Code, **qué implementación de IA contiene**: proveedores, agentes, Skills, instrucciones y contexto, herramientas/servidores MCP y workflows, junto con la disponibilidad de cada elemento según el proveedor seleccionado.

> El análisis es **de solo lectura**: la extensión nunca modifica los archivos del repositorio analizado.

## Objetivo y funcionalidades

Comando: **AI Environment Explorer: Open Dashboard**.

El dashboard tiene estas secciones:

| Sección | Contenido |
|---|---|
| About this Repository | Nombre y descripción visibles; propósito, implementación de IA, tecnologías y fuentes desplegables. Lo que no se puede identificar se muestra como *Not identified*. |
| AI Providers | Selector de GitHub Copilot, Claude Code y OpenAI Codex con un porcentaje estimado de compatibilidad. |
| Agents, Skills y Related files | Elementos compatibles o parcialmente compatibles con el proveedor seleccionado. Cada elemento se despliega para ver su descripción, ubicación, alcance y motivos. |
| MCP servers | Servidores MCP detectados en el repositorio y compatibles con el proveedor seleccionado, con detalles desplegables. La detección no verifica que estén ejecutándose o conectados. |

Botón **Refresh** para repetir el análisis.

### Compatibilidad entre proveedores

Al elegir un proveedor se muestran únicamente los elementos disponibles o parcialmente disponibles para él:

- **Available**: el proveedor reconoce y usa el elemento.
- **Partial**: lo puede usar con limitaciones (p. ej. un agente cuya Skill no está disponible).
- **Not available**: no existe un mecanismo conocido para usarlo.
- **Not verified**: no hay información suficiente.

El porcentaje es una estimación sobre los elementos detectados cuya compatibilidad se puede evaluar: disponible suma 1, parcial suma 0,5 y no disponible suma 0; el resultado se divide por el número de elementos evaluables y se redondea. Los no verificados se excluyen y, si no hay elementos evaluables, se muestra **0 %**, que en ese caso no indica incompatibilidad. Cada elemento del inventario cuenta por separado, incluidos los servidores MCP del mismo archivo.

La compatibilidad es inferida de los mecanismos de descubrimiento conocidos: que un archivo exista **no** demuestra que el proveedor lo cargó. Las reglas están en [`src/core/compatibilityRules.ts`](src/core/compatibilityRules.ts) y deben revisarse cuando los proveedores cambien.

Las credenciales no se muestran: de la configuración MCP solo se presentan comando/argumentos (con valores sensibles enmascarados) o la URL sin credenciales ni query; nunca `env` ni `headers`.

## Arquitectura

```text
Repository Scanner ─► Provider Detectors ─► Environment Analyzer ─► Inventory Model
                                                                         │
                                          Compatibility Analyzer ◄───────┤
                                                                         ▼
                                                                    Dashboard
```

El análisis (`src/core`) no depende de VS Code ni de la interfaz; el dashboard (`src/dashboard`) solo recibe un `EnvironmentSnapshot`.

- **Repository Scanner** (`scanner.ts`): recorre el workspace en modo lectura, ignora `node_modules`, `.git`, `out`, etc., no sigue enlaces simbólicos y limita archivos y tamaño.
- **Provider Detectors** (`providerDetectors.ts`): detecta la configuración de cada proveedor.
- **Environment Analyzer** (`environmentAnalyzer.ts`): interpreta agentes, Skills, instrucciones, MCP y workflows, y enlaza referencias entre ellos.
- **Inventory Model** (`model.ts`): tipos normalizados.
- **Compatibility Analyzer** (`compatibility.ts`, `compatibilityRules.ts`): disponibilidad por proveedor, incluyendo dependencias.
- **Dashboard** (`render.ts`, `panel.ts`): Webview con HTML generado y CSP con nonce. El selector muestra los elementos compatibles con el proveedor elegido.

Decisión: no se usa React. El dashboard es estático con un script mínimo, lo que evita un bundler y dependencias de ejecución (la extensión no tiene `dependencies`).

## Estructura de carpetas

```text
.
├── package.json            # manifiesto de la extensión y scripts
├── tsconfig.json
├── .vscodeignore           # archivos excluidos del VSIX
├── .vscode/launch.json     # configuración "Run Extension"
├── src/
│   ├── extension.ts        # activación y comando
│   ├── core/               # análisis (sin dependencia de VS Code)
│   │   ├── model.ts
│   │   ├── scanner.ts
│   │   ├── parsers.ts      # frontmatter, JSONC y TOML mínimo
│   │   ├── providerDetectors.ts
│   │   ├── environmentAnalyzer.ts
│   │   ├── aboutDetector.ts
│   │   ├── compatibilityRules.ts
│   │   ├── compatibility.ts
│   │   └── analyze.ts
│   ├── dashboard/          # presentación
│   │   ├── render.ts
│   │   └── panel.ts
│   └── test/               # pruebas unitarias
├── docs/agents.md
└── AGENTS.md, .github/     # agentes e instrucciones de este repositorio
```

## Requisitos previos

- Node.js 22 o superior y npm.
- Visual Studio Code 1.90 o superior.

## Instalar dependencias

Windows (PowerShell o CMD) y Linux/macOS:

```bash
npm install
```

## Ejecutar en modo desarrollo

1. Abre esta carpeta en VS Code.
2. Compila: `npm run compile` (o `npm run watch`).
3. Pulsa `F5` (configuración **Run Extension**). Se abre el *Extension Development Host*.
4. En esa ventana abre la carpeta del repositorio que quieras analizar.

## Abrir el dashboard

En el Extension Development Host (o con la extensión instalada), pulsa el icono **AI Environment Explorer** en la barra lateral izquierda y selecciona **Open Dashboard**. También puedes pulsar el icono del dashboard en la barra de estado inferior o ejecutar **AI Environment Explorer: Open Dashboard** desde la paleta de comandos (`Ctrl+Shift+P` en Windows/Linux, `Cmd+Shift+P` en macOS). Se analiza la primera carpeta del workspace.

## Ejecutar las pruebas

Windows y Linux/macOS (compila y ejecuta con el test runner de Node):

```bash
npm test
```

## Generar el paquete VSIX

```bash
npm run package
```

Genera `ai-environment-explorer-0.1.0.vsix` en la raíz del proyecto (ignorado por git). El script usa `vsce package --skip-license`.

## Instalar el VSIX manualmente

Desde la terminal (Windows, Linux y macOS):

```bash
code --install-extension ai-environment-explorer-0.1.0.vsix
```

O en VS Code: vista **Extensions** → menú `…` → **Install from VSIX…**.

## Limitaciones actuales del MVP

- Solo se analiza la primera carpeta del workspace (no multi-root).
- La compatibilidad es **inferida** de formatos y mecanismos de descubrimiento conocidos; no se verifica que un proveedor cargue realmente un elemento. Las reglas pueden quedar desactualizadas.
- Las referencias entre elementos se deducen por coincidencia de rutas, nombres entre comillas invertidas y frontmatter; no se interpreta el significado del texto.
- El parser de frontmatter y TOML es un subconjunto mínimo (sin anclas ni estructuras anidadas complejas).
- Los workflows son los definidos en archivos conocidos; no se infieren procesos a partir de texto libre.
- El dashboard no abre archivos ni permite editar; no ejecuta agentes ni se conecta con APIs externas. El porcentaje es una estimación estática, no una medición de uso real.
- La configuración MCP de Copilot coding agent definida en los ajustes del repositorio en GitHub no es visible desde los archivos.
