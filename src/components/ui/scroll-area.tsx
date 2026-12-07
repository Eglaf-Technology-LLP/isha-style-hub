import * as React from "react";
import * as ScrollAreaPrimitive from "@radix-ui/react-scroll-area";

import { cn } from "@/lib/utils";

const ScrollArea = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root>
>(({ className, children, type = "auto", ...props }, ref) => (
  // The scrollbar sits beside the content, never on top of it (client, 2 Dec
  // 2026: it hid the last digits of prices in Order Details). Radix draws
  // the bar over the right edge of the content, so while a bar is there
  // (type "auto": only when the content overflows, like a normal scrollbar)
  // the area keeps a 12px gutter for it on that side.
  <ScrollAreaPrimitive.Root
    ref={ref}
    type={type}
    className={cn(
      "relative overflow-hidden",
      "has-[>[data-orientation=vertical]]:pr-3 has-[>[data-orientation=horizontal]]:pb-3",
      className,
    )}
    {...props}
  >
    {/* max-h-[inherit]: with only a max height on the area (max-h-80), h-full
        doesn't limit the viewport, so it grew to fit everything and the area
        clipped it instead of scrolling.
        [&>div]:!block: Radix wraps the content in a display:table div, which
        grows as wide as the longest unbreakable text - one 196-character
        document file name made the whole admin Vendor View wider than the
        dialog and cut off its right column (7 Dec 2026). No scroll area here
        scrolls sideways, so the content now always takes the area's width
        and long text wraps or truncates inside it. */}
    <ScrollAreaPrimitive.Viewport className="h-full max-h-[inherit] w-full rounded-[inherit] [&>div]:!block">
      {children}
    </ScrollAreaPrimitive.Viewport>
    <ScrollBar />
    <ScrollAreaPrimitive.Corner />
  </ScrollAreaPrimitive.Root>
));
ScrollArea.displayName = ScrollAreaPrimitive.Root.displayName;

const ScrollBar = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>
>(({ className, orientation = "vertical", ...props }, ref) => (
  <ScrollAreaPrimitive.ScrollAreaScrollbar
    ref={ref}
    orientation={orientation}
    className={cn(
      "flex touch-none select-none transition-colors",
      orientation === "vertical" && "h-full w-2.5 border-l border-l-transparent p-[1px]",
      orientation === "horizontal" && "h-2.5 flex-col border-t border-t-transparent p-[1px]",
      className,
    )}
    {...props}
  >
    <ScrollAreaPrimitive.ScrollAreaThumb className="relative flex-1 rounded-full bg-border" />
  </ScrollAreaPrimitive.ScrollAreaScrollbar>
));
ScrollBar.displayName = ScrollAreaPrimitive.ScrollAreaScrollbar.displayName;

export { ScrollArea, ScrollBar };
