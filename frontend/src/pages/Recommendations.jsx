import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { ExternalLink, Tag } from "lucide-react";
import { getRecommendations } from "../api/recommendations";

const DealCard = React.memo(({ product }) => {
  const numericPrice = Number(product.price || 0);

  return (
    <a
      href={product.url}
      target="_blank"
      rel="noopener noreferrer"
      className="ed-card ed-card-hover d-flex flex-column h-100 text-decoration-none overflow-hidden"
      style={{ color: "var(--text-primary)" }}
    >
      <div style={{ position: "relative", height: 156, backgroundColor: "var(--bg-elevated)", overflow: "hidden" }}>
        <img
          src={product.image}
          alt={product.name}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
          onError={(e) => {
            e.target.src = "https://placehold.co/400x300/1c1f26/9ca3af?text=Offer";
          }}
        />
        {product.badge && (
          <span
            className="ed-badge"
            style={{
              position: "absolute",
              top: 10,
              left: 10,
              backgroundColor: "var(--bg-surface)",
              color: "var(--text-primary)",
            }}
          >
            {product.badge}
          </span>
        )}
      </div>

      <div className="p-3 d-flex flex-column flex-grow-1">
        <div className="d-flex justify-content-between align-items-start gap-2 mb-1">
          <h2 style={{ fontSize: "15px", fontWeight: 600, margin: 0 }}>{product.name}</h2>
          {product.category && (
            <span className="ed-badge" style={{ flexShrink: 0 }}>{product.category}</span>
          )}
        </div>

        {product.reason && (
          <div
            className="d-flex align-items-center gap-1 mb-2"
            style={{ fontSize: "12px", color: "var(--accent)", fontWeight: 500 }}
          >
            <Tag size={11} />
            <span>{product.reason}</span>
          </div>
        )}

        <p
          style={{
            fontSize: "13px",
            color: "var(--text-secondary)",
            lineHeight: 1.5,
            marginBottom: "14px",
            flexGrow: 1,
          }}
        >
          {product.description}
        </p>

        <div
          className="d-flex justify-content-between align-items-center pt-2"
          style={{ borderTop: "1px solid var(--border-subtle)" }}
        >
          <span className="tabular-nums" style={{ fontWeight: 700, fontSize: "14px" }}>
            {numericPrice === 0 ? "Free / No Fee" : `$${numericPrice.toFixed(2)}`}
          </span>
          <span
            className="d-inline-flex align-items-center gap-1"
            style={{ fontSize: "12.5px", fontWeight: 500, color: "var(--text-secondary)" }}
          >
            View offer <ExternalLink size={13} />
          </span>
        </div>
      </div>
    </a>
  );
});

DealCard.displayName = "DealCard";

export default function Recommendations() {
  const [products, setProducts] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [initialLoad, setInitialLoad] = useState(true);
  const loadingRef = useRef(null);
  const observerRef = useRef(null);
  const isFetchingRef = useRef(false);

  const PAGE_SIZE = 12;

  const fetchRecommendations = useCallback(async (pageNum, append = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    setLoading(true);

    try {
      const response = await getRecommendations(pageNum, PAGE_SIZE);
      const data = response.data || {};
      const newProducts = data.products || [];

      if (append) {
        setProducts((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const uniqueNew = newProducts.filter((p) => !existingIds.has(p.id));
          return [...prev, ...uniqueNew];
        });
      } else {
        setProducts(newProducts);
      }

      const hasMoreValue =
        typeof data.hasMore === "boolean"
          ? data.hasMore
          : data.total !== undefined
          ? data.total > (pageNum + 1) * PAGE_SIZE
          : false;

      setHasMore(hasMoreValue);
      setPage(pageNum);
    } catch (err) {
      console.error("Failed to fetch recommendations:", err);
      setHasMore(false);
    } finally {
      isFetchingRef.current = false;
      setLoading(false);
      setInitialLoad(false);
    }
  }, []);

  useEffect(() => {
    fetchRecommendations(0, false);
  }, [fetchRecommendations]);

  useEffect(() => {
    if (observerRef.current) {
      observerRef.current.disconnect();
      observerRef.current = null;
    }

    if (!hasMore || loading) return;

    const timeoutId = setTimeout(() => {
      const el = loadingRef.current;
      if (!el) return;

      const observer = new IntersectionObserver(
        (entries) => {
          if (entries[0].isIntersecting && hasMore && !isFetchingRef.current) {
            fetchRecommendations(page + 1, true);
          }
        },
        { root: null, rootMargin: "200px", threshold: 0.1 }
      );
      observer.observe(el);
      observerRef.current = observer;
    }, 150);

    return () => {
      clearTimeout(timeoutId);
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
    };
  }, [hasMore, loading, page, fetchRecommendations]);

  const categories = useMemo(() => {
    const set = new Set(["All"]);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const visibleProducts = useMemo(() => {
    if (selectedCategory === "All") return products;
    return products.filter((p) => p.category === selectedCategory);
  }, [products, selectedCategory]);

  return (
    <div>
      <div className="d-flex flex-wrap justify-content-between align-items-end gap-3 mb-4">
        <div>
          <div className="ed-section-label mb-1">Personalized Offers</div>
          <h1 style={{ fontSize: "24px", fontWeight: 700, margin: 0 }}>Deals &amp; Offers</h1>
          <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: "4px 0 0" }}>
            Products, partner cards, and tools matched to your spending categories and savings goals.
          </p>
        </div>

        <div className="ed-segmented" style={{ overflowX: "auto", maxWidth: "100%" }}>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`ed-segmented-btn ${selectedCategory === cat ? "active" : ""}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {initialLoad ? (
        <div className="ed-card p-5 text-center" style={{ color: "var(--text-muted)" }}>
          Loading personalized offers...
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="ed-card p-5 text-center" style={{ color: "var(--text-muted)" }}>
          No offers found for this category.
        </div>
      ) : (
        <div className="row g-3">
          {visibleProducts.map((product) => (
            <div key={product.id} className="col-md-6 col-lg-4">
              <DealCard product={product} />
            </div>
          ))}
        </div>
      )}

      {!initialLoad && hasMore && (
        <div ref={loadingRef} className="text-center py-4" style={{ fontSize: "13px", color: "var(--text-muted)" }}>
          {loading ? "Loading more offers..." : "Scroll for more offers"}
        </div>
      )}
    </div>
  );
}
