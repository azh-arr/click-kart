import { Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatINR } from '../lib/api';
import { ProductVisual } from './ProductVisual';

export function CompareModal() {
  const { compareList, toggleCompare, compareModalOpen, setCompareModalOpen, addToCart, navigate } = useApp();

  if (!compareModalOpen) return null;

  const allSpecKeys = Array.from(
    new Set(compareList.flatMap((p) => Object.keys(p.specs || {})))
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display font-bold text-lg text-slate-900">Product Comparison</h2>
            <p className="text-xs text-slate-500">Comparing {compareList.length} selected items side-by-side</p>
          </div>
          <button onClick={() => setCompareModalOpen(false)} className="p-1.5 text-slate-500 hover:text-slate-900">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-auto p-6">
          {compareList.length === 0 ? (
            <div className="text-center py-12 text-sm text-slate-500">
              Select the compare icon on any product card to compare specifications side-by-side.
            </div>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr>
                  <th className="text-left p-3 w-40 text-xs font-semibold text-slate-500 align-top">Feature</th>
                  {compareList.map((p) => (
                    <th key={p.id} className="p-3 min-w-52 text-left align-top border-l border-slate-100">
                      <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 mb-3">
                        <ProductVisual src={p.images[0]} alt={p.name} />
                        <button
                          onClick={() => toggleCompare(p)}
                          aria-label={`Remove ${p.name} from comparison`}
                          className="absolute top-2 right-2 p-1.5 rounded bg-white/90 text-slate-600 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        onClick={() => {
                          setCompareModalOpen(false);
                          navigate('product', { productId: p.id });
                        }}
                        className="font-display font-semibold text-slate-900 hover:text-teal-700 text-left line-clamp-2"
                      >
                        {p.name}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="p-3 text-xs font-semibold text-slate-500">Price</td>
                  {compareList.map((p) => (
                    <td key={p.id} className="p-3 border-l border-slate-100 font-mono font-bold text-slate-900">
                      {formatINR(p.discountedPrice)}{' '}
                      <span className="text-xs font-normal text-emerald-700">({p.discountPercent}% off)</span>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3 text-xs font-semibold text-slate-500">Rating</td>
                  {compareList.map((p) => (
                    <td key={p.id} className="p-3 border-l border-slate-100 font-mono">
                      {p.rating.toFixed(1)} ★ ({p.reviewCount})
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3 text-xs font-semibold text-slate-500">Brand & Seller</td>
                  {compareList.map((p) => (
                    <td key={p.id} className="p-3 border-l border-slate-100 text-xs text-slate-700">
                      {p.brandName} · {p.sellerName}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3 text-xs font-semibold text-slate-500">Availability</td>
                  {compareList.map((p) => (
                    <td key={p.id} className="p-3 border-l border-slate-100 text-xs">
                      {p.stock > 0 ? `${p.stock} in stock` : 'Out of stock'}
                    </td>
                  ))}
                </tr>
                {allSpecKeys.map((key) => (
                  <tr key={key}>
                    <td className="p-3 text-xs font-semibold text-slate-500">{key}</td>
                    {compareList.map((p) => (
                      <td key={p.id} className="p-3 border-l border-slate-100 text-xs text-slate-700">
                        {p.specs?.[key] || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td className="p-3" />
                  {compareList.map((p) => (
                    <td key={p.id} className="p-3 border-l border-slate-100">
                      <button
                        disabled={p.stock === 0}
                        onClick={() => addToCart(p, 1)}
                        className="w-full py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                      >
                        Add to Cart
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
