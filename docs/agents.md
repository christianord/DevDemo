# Trabajo con agentes

## Archivos
| Archivo | Propósito |
|---|---|
| `AGENTS.md` | Reglas y comandos para cualquier agente |
| `.github/copilot-instructions.md` | Instrucciones generales de Copilot |
| `.github/instructions/*.instructions.md` | Instrucciones por tipo de archivo (`applyTo`) |
| `.github/agents/*.agent.md` | Agentes personalizados (planner, reviewer, docs) |
| `.github/ISSUE_TEMPLATE/agent-task.yml` | Plantilla de issue para delegar tareas |

## Flujo
1. Crea un issue con la plantilla "Tarea para agente".
2. Asígnalo a Copilot (o inícialo desde la pestaña Agentes).
3. El agente abre un PR en borrador.
4. Revisa, comenta para iterar y fusiona.

## Pendiente
- Definir stack y completar comandos en `AGENTS.md`.
- Opcional: añadir `.github/workflows/copilot-setup-steps.yml` para preinstalar dependencias del agente.
