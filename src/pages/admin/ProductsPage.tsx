import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/shared/ErrorState'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ProductDialog } from '@/features/products'
import { useProducts } from '@/features/products'
import { softDeleteProduct } from '@/features/products'
import { RecipeEditor, useRecipes } from '@/features/recipes'
import type { Product, ProductCategory } from '@shared/types/firestore'

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  cocktail: 'Koktél',
  beer: 'Sör',
  wine: 'Bor',
  spirit: 'Tömény',
  soft: 'Üdítő',
  coffee: 'Kávé',
  other: 'Egyéb',
}

export function ProductsPage() {
  const { products, loading, error } = useProducts()
  const { recipes } = useRecipes()
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<ProductCategory | 'all'>('all')
  const [dialogProduct, setDialogProduct] = useState<Product | null | undefined>(undefined)
  const [recipeProduct, setRecipeProduct] = useState<Product | null>(null)
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null)

  const productsWithRecipe = new Set(recipes.map((r) => r.productId))

  const filtered = products.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase())
    const matchesCategory = categoryFilter === 'all' || p.category === categoryFilter
    return matchesSearch && matchesCategory
  })

  return (
    <div className="space-y-4">
      <PageHeader
        title="Termékek"
        description="Az itallap: árak, kategóriák és receptek."
        actions={<Button onClick={() => setDialogProduct(null)}>+ Új termék</Button>}
      />

      <div className="flex gap-3">
        <Input
          placeholder="Keresés..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        <Select
          value={categoryFilter}
          onValueChange={(v) => setCategoryFilter(v as ProductCategory | 'all')}
        >
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Kategória" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Összes kategória</SelectItem>
            {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((cat) => (
              <SelectItem key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error ? (
        <ErrorState message="A termékek nem tölthetők be." error={error} />
      ) : loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-xs">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 text-left font-medium">Név</th>
                <th className="px-4 py-3 text-left font-medium">Kategória</th>
                <th className="px-4 py-3 text-right font-medium tabular-nums">Ár (Ft)</th>
                <th className="px-4 py-3 text-right font-medium">Műveletek</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                    Nincs találat
                  </td>
                </tr>
              ) : (
                filtered.map((product) => (
                  <tr key={product.id} className="border-b last:border-0 transition-colors hover:bg-muted/40">
                    <td className="px-4 py-3 font-medium">
                      <span>{product.name}</span>
                      {productsWithRecipe.has(product.id) && (
                        <Badge variant="secondary" className="ml-2 text-xs">
                          Recept
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{CATEGORY_LABELS[product.category]}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{product.priceHuf} Ft</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setRecipeProduct(product)}
                        >
                          Recept
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDialogProduct(product)}
                        >
                          Szerkesztés
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => setDeletingProduct(product)}
                        >
                          Törlés
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {dialogProduct !== undefined && (
        <ProductDialog
          product={dialogProduct ?? undefined}
          onClose={() => setDialogProduct(undefined)}
        />
      )}

      {recipeProduct && (
        <RecipeEditor product={recipeProduct} onClose={() => setRecipeProduct(null)} />
      )}

      <ConfirmDialog
        open={deletingProduct !== null}
        onOpenChange={(open) => { if (!open) setDeletingProduct(null) }}
        title="Termék törlése"
        description={`Biztosan törlöd a(z) "${deletingProduct?.name ?? ''}" terméket? A termék eltűnik a listákból, a korábbi rendelések érintetlenek maradnak.`}
        confirmLabel="Törlés"
        onConfirm={async () => { if (deletingProduct) await softDeleteProduct(deletingProduct.id) }}
      />
    </div>
  )
}
