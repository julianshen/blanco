import { ArrowUpRight, CornerDownRight, Slash } from "lucide-react";
import type { LinePreset } from "./connector-gesture";
import type { Glyph } from "./ui/button";

export const lineChoices = {
  line: { label: "Line", icon: Slash },
  arrow: { label: "Arrow", icon: ArrowUpRight },
  elbowArrow: { label: "Elbow arrow", icon: CornerDownRight },
} satisfies Record<LinePreset, { label: string; icon: Glyph }>;
