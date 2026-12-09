import * as React from 'react'

import { cn } from '@/lib/utils'

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'file:text-foreground placeholder:text-faint selection:bg-primary selection:text-primary-foreground border-input h-10 w-full min-w-0 rounded-none border-0 border-b bg-transparent px-0 py-1 text-base font-medium text-foreground transition-[border-color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-[15px]',
        // Light: underline turns into a 2px navy line on focus.
        'focus-visible:border-foreground focus-visible:shadow-[0_1px_0_var(--foreground)]',
        // Dark keeps the boxed field.
        'dark:h-9 dark:rounded-md dark:border dark:bg-input/30 dark:px-3 dark:font-normal dark:shadow-xs dark:focus-visible:border-ring dark:focus-visible:shadow-none dark:focus-visible:ring-ring/50 dark:focus-visible:ring-[3px]',
        'aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
