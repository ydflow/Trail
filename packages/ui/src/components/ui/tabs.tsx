import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '../../lib/utils';

export const Tabs = TabsPrimitive.Root;

export const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List ref={ref} className={cn('inline-flex max-w-full items-center gap-0 overflow-x-auto border-b border-border', className)} {...props} />
));
TabsList.displayName = TabsPrimitive.List.displayName;

export const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn('shrink-0 whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-[12px] font-medium text-foreground/56 transition-colors hover:text-foreground data-[state=active]:border-accent data-[state=active]:text-foreground', className)}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

/**
 * Props that tie a trigger to a view's single tab panel. The panels of these views are
 * not one Radix `TabsContent` per tab (the body switches in place), so every trigger
 * points `aria-controls` at the one panel that exists, and the panel points back at
 * the active trigger. Use the same `idPrefix` for the triggers and the panel. Pass no
 * `value` when no trigger is selected: the panel then stays a plain container, so it
 * never labels itself with a tab that does not exist.
 */
export const tabTriggerProps = (idPrefix: string, value: string) => ({
  id: `${idPrefix}-tab-${value}`,
  'aria-controls': `${idPrefix}-tabpanel`,
});

export const TabPanel: React.FC<{
  idPrefix: string;
  value?: string;
  className?: string;
  children: React.ReactNode;
}> = ({ idPrefix, value, className, children }) => (
  <div
    role={value ? 'tabpanel' : undefined}
    id={`${idPrefix}-tabpanel`}
    aria-labelledby={value ? `${idPrefix}-tab-${value}` : undefined}
    className={className}
  >
    {children}
  </div>
);

export const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content ref={ref} className={cn('mt-4 focus:outline-none', className)} {...props} />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;
