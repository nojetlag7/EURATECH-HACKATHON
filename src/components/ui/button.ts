import { cva, type VariantProps } from "class-variance-authority";

/**
 * Button recipe. Flat, square-cornered and clearly outlined, in the spirit of
 * French public-service sites. Primary is Encre with white text. Never pink.
 */
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 font-bold rounded-[var(--radius-btn)] transition-[background,color,border-color] duration-150 disabled:opacity-50 disabled:pointer-events-none min-h-11 select-none whitespace-nowrap",
  {
    variants: {
      variant: {
        primary: "bg-encre text-white hover:bg-encre-deep active:bg-nuit",
        secondary: "bg-white text-encre border border-encre hover:bg-[#ececfa] active:bg-[#dcdcf6]",
        rouge: "bg-rouge text-white hover:bg-rouge-deep",
        ghost: "text-encre hover:bg-brume/70",
        dark: "bg-white text-encre hover:bg-[#ececfa]",
        outlineDark: "text-white border border-white/40 hover:bg-white/10",
      },
      size: {
        sm: "px-3 text-sm min-h-9",
        md: "px-4 text-[15px]",
        lg: "px-6 text-base min-h-13",
        icon: "w-11 px-0",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);
export type ButtonVariants = VariantProps<typeof buttonVariants>;
