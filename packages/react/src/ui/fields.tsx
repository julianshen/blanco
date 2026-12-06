import type { ComponentPropsWithRef, ReactElement } from "react";

/** Native input semantics, including IME, file input and browser validation. */
export function Input({ className, ...props }: ComponentPropsWithRef<"input">): ReactElement {
  return <input {...props} className={["blanco-ui-input", className].filter(Boolean).join(" ")} />;
}
export function Select({ className, ...props }: ComponentPropsWithRef<"select">): ReactElement {
  return (
    <select {...props} className={["blanco-ui-select", className].filter(Boolean).join(" ")} />
  );
}
