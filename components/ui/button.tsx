import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition-[background-color,color,transform] duration-200 active:scale-[0.98] motion-reduce:active:scale-100 motion-reduce:transition-none dark:rounded-md dark:font-medium disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        // Teal is only for things you click: the primary action.
        default:
          'bg-cta text-cta-foreground font-bold hover:bg-cta-hover dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90',
        destructive:
          'bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60',
        // Quiet: same pill, neutral fill, no border.
        outline:
          'bg-quiet text-foreground hover:bg-quiet-hover dark:border dark:bg-input/30 dark:border-input dark:hover:bg-input/50',
        secondary:
          'bg-quiet text-foreground hover:bg-quiet-hover dark:bg-secondary dark:text-secondary-foreground dark:hover:bg-secondary/80',
        ghost:
          'text-foreground hover:bg-quiet dark:hover:bg-accent/50 dark:hover:text-accent-foreground',
        link: 'text-foreground underline underline-offset-[3px] hover:decoration-2 dark:text-primary dark:no-underline dark:hover:underline',
      },
      size: {
        default: 'h-10 px-5 py-2 has-[>svg]:px-4 dark:h-9 dark:px-4 dark:has-[>svg]:px-3',
        sm: 'h-8 gap-1.5 px-3.5 has-[>svg]:px-3 dark:rounded-md',
        lg: 'h-12 px-[22px] text-[14.5px] has-[>svg]:px-5 dark:h-10 dark:rounded-md',
        xl: 'h-[52px] px-[26px] text-[15px] has-[>svg]:px-6 dark:h-12 dark:rounded-lg',
        icon: 'size-9',
        'icon-sm': 'size-8',
        'icon-lg': 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot : 'button'

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
