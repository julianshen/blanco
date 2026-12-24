import { size } from "@blanco/theme";
import {
  useId,
  Children,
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

export function Button({
  className,
  variant = "secondary",
  children,
  ...props
}: ButtonProps): ReactNode {
  const hasText = Children.toArray(children).some(
    (child) => typeof child === "string" && child.trim() !== "",
  );
  return (
    <button
      type="button"
      {...props}
      className={className ? `blanco-ui-button ${className}` : "blanco-ui-button"}
      data-variant={variant}
      data-blanco-text-action={hasText || undefined}
    >
      {children}
    </button>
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
  readonly shortcutStyle?: "parentheses";
  readonly reason?: string | undefined;
};

export function IconButton({
  icon,
  name,
  shortcut,
  shortcutStyle,
  reason,
  className,
  onClick,
  ...props
}: IconButtonProps): ReactNode {
  const hint = useId();
  const description = [name, shortcut, reason].filter(Boolean).join(" · ");
  const title =
    shortcut && shortcutStyle === "parentheses"
      ? `${name} (${shortcut})`
      : [name, shortcut].filter(Boolean).join(" · ");
  const label = reason ? `${title} · ${reason}` : title;
  return (
    <Tooltip shortcut={shortcut} label={label} accessibleLabel={description}>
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
          {description}
        </span>
      </Button>
    </Tooltip>
  );
}
