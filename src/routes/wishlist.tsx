import { createFileRoute, Link } from "@tanstack/react-router";
import { Heart } from "lucide-react";
import { ProductCard } from "@/components/site/bits";
import { Button } from "@/components/ui/button";
import { useCatalog } from "@/lib/catalog";
import { useWishlist } from "@/lib/wishlist";

export const Route = createFileRoute("/wishlist")({
  head: () => ({ meta: [{ title: "Wishlist — Satwika Book Store" }, { name: "description", content: "Books you saved for later." }] }),
  component: WishlistPage,
});

function WishlistPage() {
  const { products, loading } = useCatalog();
  const wishlist = useWishlist();
  const saved = products.filter((product) => wishlist.has(product.slug));

  return (
    <div className="mx-auto min-h-[55vh] max-w-7xl px-4 py-14 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-7">
        <div><p className="eyebrow">Saved for later</p><h1 className="mt-2 text-4xl font-black">Your wishlist</h1><p className="mt-2 text-sm text-muted-foreground">Keep track of books you want to come back to.</p></div>
        {saved.length > 0 && <button type="button" onClick={wishlist.clear} className="text-sm font-bold text-muted-foreground underline underline-offset-4 hover:text-primary">Clear wishlist</button>}
      </div>
      {loading ? (
        <p className="py-16 text-center text-muted-foreground">Loading your saved books…</p>
      ) : saved.length === 0 ? (
        <div className="py-20 text-center"><span className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary"><Heart className="size-7" /></span><h2 className="mt-5 text-2xl font-black">No saved books yet</h2><p className="mt-2 text-muted-foreground">Select the heart on any book to save it here.</p><Button asChild variant="ink" className="mt-6"><Link to="/shop">Browse books</Link></Button></div>
      ) : (
        <div className="grid grid-cols-2 gap-3 pt-8 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">{saved.map((product) => <ProductCard key={product.id} product={product} />)}</div>
      )}
    </div>
  );
}
