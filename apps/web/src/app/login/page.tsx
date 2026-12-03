import { BrandMark } from "@/components/BrandMark";
import { loginAction } from "./actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 to-slate-100 p-4">
      <form action={loginAction} className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-8 shadow-lg">
        <div className="mb-2 text-center">
          <BrandMark size="lg" className="mx-auto mb-3" />
          <h1 className="text-lg font-semibold">Dowser</h1>
          <p className="text-sm text-slate-500">LinkedIn müşteri bulma asistanı</p>
        </div>
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">E-posta veya şifre hatalı.</p>}
        <div>
          <label className="label" htmlFor="email">E-posta</label>
          <input className="input" id="email" name="email" type="email" required autoFocus />
        </div>
        <div>
          <label className="label" htmlFor="password">Şifre</label>
          <input className="input" id="password" name="password" type="password" required />
        </div>
        <button className="w-full rounded-lg bg-brand-600 py-2 text-sm font-medium text-white hover:bg-brand-700">Giriş yap</button>
      </form>
    </main>
  );
}
