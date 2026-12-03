import { CalendarCheck, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-indigo-900 p-12 text-white lg:flex lg:flex-col">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-indigo-400/20 blur-2xl" />
        <Link href="/" className="relative flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-sm font-bold ring-1 ring-white/20">
            SB
          </span>
          <span>
            <span className="block text-base font-bold tracking-tight">SBOMS</span>
            <span className="block text-xs text-white/60">
              Service Booking & Order Management
            </span>
          </span>
        </Link>

        <div className="relative my-auto max-w-md">
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            Book trusted services. Track every order.
          </h1>
          <p className="mt-3 text-sm leading-6 text-white/70">
            A complete booking workflow for customers and administrators —
            service discovery, scheduling and a guarded order lifecycle.
          </p>
          <ul className="mt-8 space-y-4 text-sm">
            <li className="flex gap-3">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-brand-200" />
              <span>
                <span className="font-semibold">Browse & filter</span>
                <br />
                <span className="text-white/60">
                  Search services by category, price and availability.
                </span>
              </span>
            </li>
            <li className="flex gap-3">
              <CalendarCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-200" />
              <span>
                <span className="font-semibold">Book with confidence</span>
                <br />
                <span className="text-white/60">
                  Conflict-safe slots and a clear PENDING → COMPLETED journey.
                </span>
              </span>
            </li>
            <li className="flex gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-200" />
              <span>
                <span className="font-semibold">Role-based access</span>
                <br />
                <span className="text-white/60">
                  Customers and admins see exactly what they should.
                </span>
              </span>
            </li>
          </ul>
        </div>

        <div className="relative rounded-xl border border-white/15 bg-white/5 p-4 text-xs text-white/70">
          <p className="font-semibold text-white">Demo accounts</p>
          <p className="mt-1">Customer: customer@sboms.com / Customer123!</p>
          <p>Admin: admin@sboms.com / Admin123!</p>
        </div>
      </section>

      <main className="flex items-center justify-center bg-slate-50 px-5 py-10 sm:px-8">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
