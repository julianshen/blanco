import { size } from "@blanco/theme";
import {
  useId,
  type ButtonHTMLAttributes,
  type ComponentType,
  type ReactNode,
  type Ref,
} from "react";
import { Tooltip } from "./tooltip";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  readonly ref?: Ref<HTMLButtonElement> | undefined;
  readonly variant?: "primary" | "secondary" | "ghost" | "danger";
};

export function Button({ className, variant = "secondary", ...props }: ButtonProps): ReactNode {
  return (
    <button
      type="button"
      {...props}
      className={className ? `blanco-ui-button ${className}` : "blanco-ui-button"}
      data-variant={variant}
    />
  );
}

export type Glyph = ComponentType<{
  readonly className?: string;
  readonly size: number;
  readonly strokeWidth: number;
  readonly "aria-hidden": true;
}>;

export function Icon({ icon: Glyph }: { readonly icon: Glyph }): ReactNode {
  return (
    <Glyph
      className="blanco-ui-icon"
      size={size["icon.size"]}
      strokeWidth={size["icon.stroke"]}
      aria-hidden
    />
  );
}

type IconButtonProps = Omit<ButtonProps, "children" | "aria-label" | "variant"> & {
  readonly name: string;
  readonly icon: Glyph;
  readonly shortcut?: string | undefined;
  readonly reason?: string | undefined;
};

export function IconButton({
  icon,
  name,
  shortcut,
  reason,
  className,
  onClick,
  ...props
}: IconButtonProps): ReactNode {
  const hint = useId();
  const label = [name, shortcut, reason].filter(Boolean).join(" · ");
  return (
    <Tooltip label={label}>
      <Button
        {...props}
        className={["blanco-ui-icon-button", className].filter(Boolean).join(" ")}
        variant="ghost"
        aria-label={name}
        aria-describedby={hint}
        aria-disabled={reason === undefined ? undefined : true}
        onClick={(event) => {
          if (reason === undefined) onClick?.(event);
        }}
      >
        <Icon icon={icon} />
        <span id={hint} hidden>
          {label}
        </span>
      </Button>
    </Tooltip>
  );
}
