"use client";

import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormFields";
import { useAuth } from "@/context/AuthProvider";
import { useToast } from "@/context/ToastProvider";
import { getErrorMessage } from "@/lib/api";
import { isValidEmail, passwordIssue, requireText } from "@/lib/validation";

interface FormState {
  full_name: string;
  email: string;
  password: string;
  confirm: string;
}

const EMPTY: FormState = { full_name: "", email: "", password: "", confirm: "" };

export default function RegisterPage() {
  const { register } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Partial<FormState>>({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);

  const update = (field: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: Partial<FormState> = {};
    const nameError = requireText(form.full_name, "Full name");
    if (nameError) nextErrors.full_name = nameError;
    if (!isValidEmail(form.email)) nextErrors.email = "Enter a valid email address.";
    const passwordError = passwordIssue(form.password);
    if (passwordError) nextErrors.password = passwordError;
    if (form.password !== form.confirm) {
      nextErrors.confirm = "Passwords do not match.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setLoading(true);
    setFormError("");
    try {
      const user = await register({
        full_name: form.full_name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
      });
      toast("Account created. Welcome to SBOMS!");
      router.replace(user.role === "ADMIN" ? "/admin" : "/dashboard");
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Create your account
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Register as a customer to start booking services.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {formError}
          </div>
        ) : null}

        <Input
          label="Full name"
          autoComplete="name"
          placeholder="Jane Doe"
          value={form.full_name}
          onChange={(event) => update("full_name", event.target.value)}
          error={errors.full_name}
        />
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={form.email}
          onChange={(event) => update("email", event.target.value)}
          error={errors.email}
        />
        <Input
          label="Password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 8 chars, 1 letter & 1 number"
          value={form.password}
          onChange={(event) => update("password", event.target.value)}
          error={errors.password}
          hint="Minimum 8 characters with at least one letter and one number."
        />
        <Input
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          placeholder="Repeat your password"
          value={form.confirm}
          onChange={(event) => update("confirm", event.target.value)}
          error={errors.confirm}
        />

        <Button type="submit" className="w-full" loading={loading}>
          {loading ? "Creating account…" : "Create account"}
          {!loading ? <UserPlus className="h-4 w-4" /> : null}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-500">
        Already registered?{" "}
        <Link
          href="/login"
          className="font-semibold text-brand-700 hover:text-brand-800"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
