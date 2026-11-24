import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { BadgeCheck, BookOpen, Minus, PackageCheck, Plus, ShieldCheck, Truck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { ProductCard, Stars } from "@/components/site/bits";
import { useCart } from "@/lib/cart";
import { useCatalog } from "@/lib/catalog";
import { useCurrency } from "@/lib/currency";
import { useCustomerAuth } from "@/lib/customer-auth";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/products/$slug")({
  head: ({ params }) => ({
    meta: [
      { title: `${params.slug} — Satwika Book Store` },
      { name: "description", content: "View book details, edition, sale price and availability at Satwika Book Store." },
      { property: "og:title", content: `${params.slug} — Satwika Book Store` },
    ],
  }),
  component: ProductPage,
});

function ProductPage() {
  const { slug } = Route.useParams();
  const { products, categories, getProduct, loading } = useCatalog();
  const product = getProduct(slug);
  const { format } = useCurrency();
  const { add, setOpen } = useCart();
  const navigate = useNavigate();
  const { requireLogin } = useCustomerAuth();
  const [activeImage, setActiveImage] = useState(0);
  const [qty, setQty] = useState(1);

  useEffect(() => {
    setActiveImage(0);
    setQty(1);
  }, [slug]);

  const related = useMemo(() => {
    if (!product) return [];
    return products
      .filter((item) => item.slug !== product.slug)
      .sort((a, b) => Number(b.category === product.category) - Number(a.category === product.category))
      .slice(0, 5);
  }, [product, products]);

  if (loading) return <div className="py-32 text-center text-muted-foreground">Loading book…</div>;
  if (!product) {
    return (
      <div className="mx-auto max-w-lg px-4 py-32 text-center">
        <BookOpen className="mx-auto size-10 text-muted-foreground" />
        <h1 className="mt-4 text-3xl font-bold">Book not found</h1>
        <p className="mt-2 text-muted-foreground">It may have been removed or is no longer available.</p>
        <Button asChild variant="ink" className="mt-6"><Link to="/shop">Browse all books</Link></Button>
      </div>
    );
  }

  const category = categories.find((item) => item.slug === product.category);
  const discount = product.mrp_paise > product.price_paise
    ? Math.round(((product.mrp_paise - product.price_paise) / product.mrp_paise) * 100)
    : 0;
  const currentImage = product.images[activeImage] || product.images[0];
  const addToCart = () => add({ slug: product.slug, qty });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8 lg:py-12">
      <nav className="mb-7 flex flex-wrap items-center gap-2 text-sm text-muted-foreground" aria-label="Breadcrumb">
        <Link to="/">Home</Link><span>/</span><Link to="/shop">Books</Link><span>/</span>
        <a href={`/shop?category=${encodeURIComponent(product.category)}`} className="hover:text-primary">{category?.name || product.category}</a><span>/</span>
        <span className="line-clamp-1 text-foreground">{product.name}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[.85fr_1.15fr] lg:gap-16">
        <div className="flex flex-col-reverse gap-4 sm:flex-row">
          {product.images.length > 1 && (
            <div className="flex gap-3 sm:flex-col">
              {product.images.map((image, index) => (
                <button
                  key={`${image}-${index}`}
                  type="button"
                  onClick={() => setActiveImage(index)}
                  className={cn("h-24 w-[4.5rem] overflow-hidden rounded-lg border-2 bg-secondary p-1", activeImage === index ? "border-primary" : "border-transparent")}
                >
                  <img src={image} alt="" className="size-full rounded object-cover" />
                </button>
              ))}
            </div>
          )}
          <div className="relative mx-auto aspect-[3/4] w-full max-w-[470px] overflow-hidden rounded-2xl bg-secondary p-5 sm:p-8">
            <img src={currentImage} alt={`${product.name} book cover`} className="size-full rounded-lg object-contain shadow-2xl" />
            {discount > 0 && <span className="absolute left-3 top-3 rounded-full bg-amber-300 px-3 py-1.5 text-xs font-black text-[#2b1207] shadow-md sm:left-5 sm:top-5">{discount}% OFF</span>}
          </div>
        </div>

        <div>
          <p className="text-sm font-extrabold text-primary">{category?.name || "Book"}</p>
          <h1 className="mt-2 font-sans text-3xl font-black leading-tight text-slate-950 md:text-5xl">{product.name}</h1>
          {product.author && <p className="mt-3 text-base text-muted-foreground">by <strong className="font-semibold text-slate-700">{product.author}</strong></p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-900"><Stars rating={product.rating} /> {product.rating.toFixed(1)}</span>
            <span className="text-sm text-muted-foreground">{product.reviews.length ? `${product.reviews.length} verified reviews` : "Reader recommended"}</span>
          </div>

          <div className="mt-7 flex flex-wrap items-baseline gap-3 border-y py-5">
            <span className="text-3xl font-black text-slate-950">{format(product.priceUsd)}</span>
            {discount > 0 && <span className="text-base text-muted-foreground line-through">MRP {format(product.mrpUsd)}</span>}
            {discount > 0 && <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-extrabold text-emerald-800">You save {format(product.mrpUsd - product.priceUsd)}</span>}
            <span className="w-full text-xs text-muted-foreground">Inclusive of all taxes</span>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <Detail label="Format" value={product.format || "Paperback"} />
            <Detail label="Language" value={product.language || "—"} />
            <Detail label="Pages" value={product.pages ? `${product.pages} pages` : "—"} />
            <Detail label="Publisher" value={product.publisher || "—"} />
            <Detail label="Edition" value={product.edition || "—"} />
            <Detail label="ISBN" value={product.isbn || "—"} />
          </div>

          <div className="mt-7 rounded-2xl border bg-secondary/45 p-4">
            <p className={`flex items-center gap-2 text-sm font-bold ${product.stock > 0 ? "text-emerald-700" : "text-red-700"}`}>
              <span className={`size-2 rounded-full ${product.stock > 0 ? "bg-emerald-500" : "bg-red-500"}`} />
              {product.stock > 0 ? `In stock${product.stock <= 5 ? ` — only ${product.stock} left` : ""}` : "Out of stock"}
            </p>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <div className="flex h-12 items-center justify-between rounded-xl border bg-white sm:w-32">
                <button type="button" aria-label="Decrease quantity" className="p-4" onClick={() => setQty((value) => Math.max(1, value - 1))}><Minus className="size-4" /></button>
                <span className="text-sm font-bold">{qty}</span>
                <button type="button" aria-label="Increase quantity" className="p-4" onClick={() => setQty((value) => Math.min(Math.max(1, product.stock), value + 1))}><Plus className="size-4" /></button>
              </div>
              <Button
                variant="gold"
                size="lg"
                className="h-12 flex-1 rounded-xl"
                disabled={product.stock < 1}
                onClick={() => {
                  addToCart();
                  setOpen(true);
                  toast.success("Book added to cart");
                }}
              >
                Add to cart
              </Button>
              <Button
                variant="ink"
                size="lg"
                className="h-12 flex-1 rounded-xl"
                disabled={product.stock < 1}
                onClick={() => {
                  addToCart();
                  requireLogin(() => void navigate({ to: "/checkout" }));
                }}
              >
                Buy now
              </Button>
            </div>
          </div>

          <div className="mt-6 grid gap-3 text-sm sm:grid-cols-3">
            <Trust icon={ShieldCheck} title="Secure payment" />
            <Trust icon={Truck} title="Tracked delivery" />
            <Trust icon={PackageCheck} title="Carefully packed" />
          </div>

          <Accordion type="single" collapsible defaultValue="description" className="mt-8">
            <AccordionItem value="description">
              <AccordionTrigger className="text-base font-bold">Product description</AccordionTrigger>
              <AccordionContent><p className="whitespace-pre-line leading-7 text-muted-foreground">{product.description || product.tagline || "A carefully selected title from Satwika Book Store."}</p></AccordionContent>
            </AccordionItem>
            <AccordionItem value="details">
              <AccordionTrigger className="text-base font-bold">Product details</AccordionTrigger>
              <AccordionContent>
                <dl className="grid grid-cols-2 gap-x-5 gap-y-3 text-sm">
                  <dt className="text-muted-foreground">Product name</dt><dd>{product.name}</dd>
                  <dt className="text-muted-foreground">Net quantity</dt><dd>1 unit</dd>
                  <dt className="text-muted-foreground">Stock status</dt><dd>{product.stock > 0 ? "In stock" : "Out of stock"}</dd>
                  <dt className="text-muted-foreground">Category</dt><dd>{category?.name || product.category}</dd>
                </dl>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="delivery">
              <AccordionTrigger className="text-base font-bold">Delivery & returns</AccordionTrigger>
              <AccordionContent><p className="leading-7 text-muted-foreground">Delivery charges and the expected date are shown at checkout. Unused books in original condition can be returned according to our returns policy.</p></AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-20">
          <div className="mb-7"><p className="eyebrow">Keep discovering</p><h2 className="mt-2 text-3xl font-black">You may also like</h2></div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
            {related.map((item) => <ProductCard key={item.id} product={item} />)}
          </div>
        </section>
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border bg-white p-3"><dt className="text-xs font-semibold text-muted-foreground">{label}</dt><dd className="mt-1 line-clamp-2 font-bold text-slate-800">{value}</dd></div>;
}

function Trust({ icon: Icon, title }: { icon: typeof ShieldCheck; title: string }) {
  return <span className="flex items-center gap-2 rounded-xl border px-3 py-3 font-semibold text-slate-700"><Icon className="size-4 text-primary" />{title}</span>;
}
