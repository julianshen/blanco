import {
  Circle,
  Diamond,
  MessageSquare,
  ArrowBigRight,
  Square,
  Star,
  Triangle,
} from "lucide-react";
import type { ShapeType } from "./shape-choices";
import type { Glyph } from "./ui/button";

export const shapeIcons = {
  "core.rect": Square,
  "core.ellipse": Circle,
  "core.diamond": Diamond,
  "core.triangle": Triangle,
  "core.star": Star,
  "core.callout": MessageSquare,
  "core.blockArrow": ArrowBigRight,
} satisfies Record<ShapeType, Glyph>;
