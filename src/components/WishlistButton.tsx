import { Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWishlist } from "@/hooks/useWishlist";
import { cn } from "@/lib/utils";

interface WishlistButtonProps {
  productId: string;
  variant?: "icon" | "full" | "text";
  className?: string;
}

export function WishlistButton({ productId, variant = "icon", className }: WishlistButtonProps) {
  const { isInWishlist, toggleWishlist } = useWishlist();
  const isWishlisted = isInWishlist(productId);

  const handleClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    await toggleWishlist(productId);
  };

  if (variant === "full") {
    return (
      <Button
        variant={isWishlisted ? "secondary" : "outline"}
        className={cn("gap-2", className)}
        onClick={handleClick}
      >
        <Heart className={cn("h-4 w-4", isWishlisted && "fill-current text-destructive")} />
        {isWishlisted ? "In Wishlist" : "Add to Wishlist"}
      </Button>
    );
  }

  // A red heart and the word, no box (product page, above Buy Now).
  if (variant === "text") {
    return (
      <button
        type="button"
        aria-pressed={isWishlisted}
        className={cn("inline-flex h-12 items-center gap-2 text-sm hover:text-primary", className)}
        onClick={handleClick}
      >
        <Heart className={cn("h-5 w-5 text-destructive", isWishlisted && "fill-current")} />
        Wishlist
      </button>
    );
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn(
        "rounded-full bg-background/80 shadow-sm backdrop-blur-sm hover:bg-background hover:shadow-md",
        className
      )}
      onClick={handleClick}
    >
      <Heart
        className={cn(
          "h-5 w-5 transition-colors",
          isWishlisted ? "fill-destructive text-destructive" : "text-muted-foreground"
        )}
      />
    </Button>
  );
}
