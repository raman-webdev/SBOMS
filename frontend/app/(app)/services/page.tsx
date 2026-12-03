"use client";

import {
  Clock,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  EmptyState,
  ErrorState,
  Skeleton,
} from "@/components/ui/Feedback";
import { Input, Select } from "@/components/ui/FormFields";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { useAuth } from "@/context/AuthProvider";
import { api, getErrorMessage } from "@/lib/api";
import { formatCurrency, formatDuration } from "@/lib/format";
import type { Page, Service } from "@/lib/types";

const SORT_OPTIONS = [
  { value: "created_at:desc", label: "Newest first" },
  { value: "price:asc", label: "Price: low to high" },
  { value: "price:desc", label: "Price: high to low" },
  { value: "name:asc", label: "Name: A to Z" },
];

const PRICE_RANGES = [
  { value: "", label: "Any price" },
  { value: "0-50", label: "Under $50" },
  { value: "50-100", label: "$50 – $100" },
  { value: "100-", label: "Over $100" },
];

const PAGE_SIZE = 9;

export default function ServicesPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState("");
  const [priceRange, setPriceRange] = useState("");
  const [sort, setSort] = useState("created_at:desc");
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState<string[]>([]);
  const [data, setData] = useState<Page<Service> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    api
      .get<string[]>("/services/categories")
      .then((response) => setCategories(response.data))
      .catch(() => setCategories([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [sortBy, order] = sort.split(":");
    const [minPrice, maxPrice] = priceRange ? priceRange.split("-") : ["", ""];
    try {
      const { data: response } = await api.get<Page<Service>>("/services", {
        params: {
          q: debouncedSearch || undefined,
          category: category || undefined,
          min_price: minPrice || undefined,
          max_price: maxPrice || undefined,
          sort_by: sortBy,
          order,
          page,
          page_size: PAGE_SIZE,
        },
      });
      setData(response);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, category, priceRange, sort, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const hasFilters = Boolean(
    debouncedSearch || category || priceRange,
  );

  const clearFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setCategory("");
    setPriceRange("");
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service catalogue"
        description="Find the right service, compare pricing and book instantly."
      />

      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_180px_170px_190px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              aria-label="Search services"
              placeholder="Search services, categories…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            aria-label="Filter by category"
            placeholder="All categories"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
            }}
            options={categories.map((item) => ({ value: item, label: item }))}
          />
          <Select
            aria-label="Filter by price"
            value={priceRange}
            onChange={(event) => {
              setPriceRange(event.target.value);
              setPage(1);
            }}
            options={PRICE_RANGES}
          />
          <Select
            aria-label="Sort services"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(1);
            }}
            options={SORT_OPTIONS}
          />
        </div>
        {hasFilters ? (
          <div className="mt-3 flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-slate-400" />
            <span className="text-xs text-slate-500">
              Filters applied · {data?.total ?? 0} result
              {(data?.total ?? 0) === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-semibold text-brand-700 hover:text-brand-800"
            >
              Clear
            </button>
          </div>
        ) : null}
      </Card>

      {error ? <ErrorState message={error} onRetry={load} /> : null}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Card key={index} className="p-5">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="mt-3 h-3 w-full" />
              <Skeleton className="mt-2 h-3 w-4/5" />
              <Skeleton className="mt-6 h-9 w-full" />
            </Card>
          ))}
        </div>
      ) : !error && data && data.items.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="No services match your filters"
          description={
            hasFilters
              ? "Try a different search term, category or price range."
              : "There are no services available right now. Please check back soon."
          }
          action={
            hasFilters ? (
              <Button size="sm" variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((service) => (
              <Card
                key={service.id}
                className="flex flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-lg"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {service.category ? (
                      <Badge tone="brand">
                        <Tag className="mr-1 h-3 w-3" /> {service.category}
                      </Badge>
                    ) : (
                      <Badge tone="slate">General</Badge>
                    )}
                    {!service.is_active ? (
                      <Badge tone="red">Inactive</Badge>
                    ) : null}
                  </div>
                  <p className="text-lg font-bold text-slate-900">
                    {formatCurrency(service.price)}
                  </p>
                </div>
                <Link
                  href={`/services/${service.id}`}
                  className="mt-3 block text-base font-semibold text-slate-900 hover:text-brand-700"
                >
                  {service.name}
                </Link>
                <p className="mt-1 line-clamp-2 flex-1 text-sm text-slate-500">
                  {service.description ?? "No description provided."}
                </p>
                <div className="mt-4 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Clock className="h-3.5 w-3.5" />
                    {formatDuration(service.duration_minutes)}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => router.push(`/services/${service.id}`)}
                  >
                    View details
                  </Button>
                </div>
              </Card>
            ))}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white">
            <Pagination
              page={data.page}
              pages={data.pages}
              total={data.total}
              pageSize={data.page_size}
              onPageChange={setPage}
            />
          </div>
        </>
      ) : null}

      {user?.role === "ADMIN" ? (
        <p className="text-center text-xs text-slate-500">
          You are viewing all services, including inactive ones.{" "}
          <Link
            href="/admin/services"
            className="font-semibold text-brand-700 hover:text-brand-800"
          >
            Manage services
          </Link>
        </p>
      ) : null}
    </div>
  );
}
