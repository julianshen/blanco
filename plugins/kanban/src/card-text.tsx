import type { ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import type { Id } from "@blanco/model";
import { Input, useBoundText } from "@blanco/react";

export function CardText({
  editor,
  cardId,
  field,
  label,
  writable,
}: {
  readonly editor: Editor;
  readonly cardId: Id;
  readonly field: "title" | "acceptance";
  readonly label: string;
  readonly writable: boolean;
}): ReactNode {
  return field === "title" ? (
    <CardTitle editor={editor} cardId={cardId} label={label} writable={writable} />
  ) : (
    <CardAcceptance editor={editor} cardId={cardId} label={label} writable={writable} />
  );
}

interface FieldProps {
  readonly editor: Editor;
  readonly cardId: Id;
  readonly label: string;
  readonly writable: boolean;
}

function CardTitle({ editor, cardId, label, writable }: FieldProps): ReactNode {
  const text = useBoundText<HTMLInputElement>(
    editor,
    { nodeId: cardId, field: "title" },
    { writable, mergeDisjoint: true },
  );
  return (
    <label>
      {label}
      <Input key={text.key} ref={text.ref} defaultValue={text.value} readOnly={!writable} />
      {text.problem && <span role="alert">{text.problem}</span>}
    </label>
  );
}

function CardAcceptance({ editor, cardId, label, writable }: FieldProps): ReactNode {
  const text = useBoundText(
    editor,
    { nodeId: cardId, field: "acceptance" },
    { writable, mergeDisjoint: true },
  );
  return (
    <label>
      {label}
      <textarea key={text.key} ref={text.ref} defaultValue={text.value} readOnly={!writable} />
      {text.problem && <span role="alert">{text.problem}</span>}
    </label>
  );
}
