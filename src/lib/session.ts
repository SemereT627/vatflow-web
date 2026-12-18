import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Profile, Shop } from "@/lib/types";

// cache(): Sidebar, Topbar and the page each call this while rendering one
// request; without it that was 3 Auth checks and 6 queries per navigation.
export const getCurrentProfile = cache(async function getCurrentProfile(): Promise<{
  profile: Profile;
  shop: Shop;
  email: string | null;
} | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  // Two-step sign-in: web sessions must have passed the authenticator-code
  // step (aal2). Every server action and page authorises through this, so a
  // password alone gets nothing. Reads the session JWT locally.
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();
  if (!profile) return null;

  const { data: shop } = await supabase
    .from("shops")
    .select("*")
    .eq("id", profile.shop_id)
    .single();
  if (!shop) return null;

  return { profile: profile as Profile, shop: shop as Shop, email: user.email ?? null };
});
