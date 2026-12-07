"use client";

import { createContext, useContext, useMemo, useTransition } from "react";
import type { RoleCode } from "@/generated/prisma";
import { selectRoleAction } from "@/server/actions/auth";
import type { Level } from "@/lib/akses";

export type SessionUser = { fullName: string; email: string };

type Ctx = {
  user: SessionUser;
  role: RoleCode;
  roles: RoleCode[];
  akses: Record<string, Level>;
  setRole: (r: RoleCode) => void;
  switching: boolean;
};

const SessionCtx = createContext<Ctx | null>(null);

export function SessionProvider({
  children,
  user,
  role,
  roles,
  akses,
}: {
  children: React.ReactNode;
  user: SessionUser;
  role: RoleCode;
  roles: RoleCode[];
  akses: Record<string, Level>;
}) {
  const [switching, start] = useTransition();
  const value = useMemo<Ctx>(
    () => ({
      user,
      role,
      roles,
      akses,
      switching,
      setRole: (r) => start(() => selectRoleAction(r).then(() => {})),
    }),
    [user, role, roles, akses, switching],
  );
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

function useSession() {
  const v = useContext(SessionCtx);
  if (!v) throw new Error("useSession di luar SessionProvider");
  return v;
}

export function useActiveRole() {
  const { role, roles, akses, setRole } = useSession();
  return { role, roles, akses, setRole };
}

/** true = boleh ubah (level Kelola) di menu Channel ini; false = mode lihat. */
export function useKelola(menuKey: string): boolean {
  return useSession().akses[menuKey] === "manage";
}

export function useSessionUser() {
  return useSession().user;
}
