import * as React from 'react'

import { cn } from '@/lib/utils'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'border-input placeholder:text-faint focus-visible:border-foreground focus-visible:shadow-[0_1px_0_var(--foreground)] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive flex field-sizing-content min-h-16 w-full rounded-none border-0 border-b bg-transparent px-0 py-2 text-base text-foreground transition-[border-color,box-shadow] outline-none disabled:cursor-not-allowed disabled:opacity-50 md:text-[15px] dark:rounded-md dark:border dark:bg-input/30 dark:px-3 dark:shadow-xs dark:md:text-sm dark:focus-visible:border-ring dark:focus-visible:shadow-none dark:focus-visible:ring-ring/50 dark:focus-visible:ring-[3px]',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
