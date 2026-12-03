"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Inbox, LayoutDashboard, Linkedin, ListChecks, LogOut, Megaphone, Settings, UserPlus, Users } from "lucide-react";
import { logoutAction } from "@/app/login/actions";
import { BrandMark } from "./BrandMark";

const items = [
  { href: "/", label: "Genel Bakış", icon: LayoutDashboard },
  { href: "/queue", label: "Onay Kuyruğu", icon: ListChecks, badgeKey: "queue" },
  { href: "/campaigns", label: "Kampanyalar", icon: Megaphone },
  { href: "/prospects", label: "Kişiler", icon: Users },
  { href: "/invites", label: "Davetler", icon: UserPlus, badgeKey: "invites" },
  { href: "/inbox", label: "Gelen Kutusu", icon: Inbox, badgeKey: "inbox" },
  { href: "/linkedin", label: "LinkedIn Bağlantısı", icon: Linkedin },
  { href: "/settings", label: "Ayarlar", icon: Settings },
] as const;

export function Sidebar({ user, counts }: { user: string; counts: { queue: number; inbox: number; invites: number } }) {
  const path = usePathname();
  return (
    <aside className="flex w-full flex-col border-b border-slate-200 bg-white md:fixed md:inset-y-0 md:w-60 md:border-b-0 md:border-r">
      <div className="flex items-center gap-2 px-5 py-4">
        <BrandMark />
        <span className="font-semibold">Dowser</span>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-visible">
        {items.map((it) => {
          const active = it.href === "/" ? path === "/" : path.startsWith(it.href);
          const badgeKey = "badgeKey" in it ? it.badgeKey : null;
          // Davetler sayfası açıkken kabul rozeti gösterilmez (sayfa açılınca görüldü sayılır)
          const badge = badgeKey && !(badgeKey === "invites" && active) ? counts[badgeKey] : 0;
          return (
            <Link
              key={it.href}
              href={it.href}
              className={clsx(
                "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition",
                active ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-50",
              )}
            >
              <it.icon size={16} />
              <span className="flex-1">{it.label}</span>
              {badge > 0 && <span
                  title={badgeKey === "invites" ? "Yeni kabul edilen davet" : undefined}
                  className={clsx("rounded-full px-1.5 text-[10px] font-semibold text-white", badgeKey === "invites" ? "bg-emerald-600" : "bg-brand-600")}
                >
                  {badge}
                </span>}
            </Link>
          );
        })}
      </nav>
      <form action={logoutAction} className="hidden border-t border-slate-100 px-3 py-3 md:block">
        <div className="mb-2 truncate px-3 text-xs text-slate-500">{user}</div>
        <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">
          <LogOut size={16} /> Çıkış
        </button>
      </form>
    </aside>
  );
}
