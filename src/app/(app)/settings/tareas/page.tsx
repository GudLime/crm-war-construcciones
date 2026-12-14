import { PlantillasTareasClient } from "@/components/settings/plantillas-tareas-client";
import { Desencadenantes } from "@/components/settings/desencadenantes";

export const dynamic = "force-dynamic";

/**
 * 0059 — Configuración → Plantillas de tareas (solo admin: el layout de Ajustes
 * lo exige). v13 — Abajo, los desencadenantes (estado de tarea → etapa).
 */
export default function PlantillasTareasPage() {
  return (
    <div className="space-y-6">
      <PlantillasTareasClient />
      <Desencadenantes />
    </div>
  );
}
