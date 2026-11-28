import { useSyncExternalStore } from "react";
import type {
  DiagramController,
  DiagramState,
} from "../../application/DiagramController";

export function useController(controller: DiagramController): DiagramState {
  return useSyncExternalStore(controller.subscribe, controller.getState);
}
