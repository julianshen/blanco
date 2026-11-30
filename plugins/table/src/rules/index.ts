import { TABLE_COMMANDS } from "./rules";
import { TABLE_ENTITY } from "./shape";

export { TABLE_COMMANDS, createTableRules, planTableCommand } from "./rules";
export {
  FIELD_HEIGHT,
  TABLE_ENTITY,
  TABLE_HEADER,
  fieldPortId,
  jsonRecord,
  tableEntity,
  tableEntityV2,
  tableFields,
  tableHeight,
} from "./shape";
export type { TableField } from "./shape";

export const TABLE_MANIFEST = {
  id: "table",
  version: "1.0.0",
  sdkMajor: 1,
  shapeTypes: [TABLE_ENTITY],
  commands: [TABLE_COMMANDS.add, TABLE_COMMANDS.rename, TABLE_COMMANDS.move, TABLE_COMMANDS.remove],
  requires: [],
  optional: ["history"],
} as const;
