/** Alerts shown on Inicio and Alertas. Filled in by AESAN matching and recipe-change checks. */
import { useEffect, useState } from "react";

export interface AppAlert {
  id: string; kind: "aesan" | "recipe"; title: string; body: string; at: number; severity: "high" | "medium";
  recordId?: string; url?: string; snapshot?: boolean;
}

export function useAlerts(): { alerts: AppAlert[]; loading: boolean } {
  const [state] = useState<{ alerts: AppAlert[]; loading: boolean }>({ alerts: [], loading: false });
  useEffect(() => undefined, []);
  return state;
}
