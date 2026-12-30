// Fills the LOCAL test database with a demo shop, an admin, a seller and some
// products. See "Try it locally" in README.md.
//
//   node --env-file=.env.local scripts/local-demo.mjs
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!["127.0.0.1", "localhost"].includes(URL.parse(url)?.hostname)) {
  console.error(`This script only runs on a local database, not "${url}".`);
  process.exit(1);
}
const supabase = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const ok = ({ data, error }) => {
  if (error) throw error;
  return data;
};

const shop = ok(
  await supabase.from("shops").insert({ owner_name: "Demo", business_name: "Demo Shop", tin: "0099999999" }).select().single(),
);
for (const role of ["admin", "seller"]) {
  const { user } = ok(
    await supabase.auth.admin.createUser({ email: `${role}@demo.test`, password: "demo-password", email_confirm: true }),
  );
  ok(await supabase.from("profiles").insert({ id: user.id, shop_id: shop.id, full_name: `Demo ${role}`, role }));
}
const units = ok(await supabase.from("units").select("id, short_code").is("shop_id", null));
const unit = (code) => units.find((u) => u.short_code === code).id;
ok(
  await supabase.from("products").insert(
    [
      ["Adhesive", 200, "PC"],
      ["Wire nails", 110, "KG"],
      ["Tape", 60, "PC"],
      ["Masking tape", 45, "PC"],
      ["PVC pipe 20mm", 120, "PC"],
      ["PVC pipe 25mm", 150, "PC"],
      ["White cement", 18, "KG"],
      ["Wite cement", 18, "KG"],
    ].map(([name, price, code], i) => ({
      shop_id: shop.id,
      name,
      unit_price_before_vat: price,
      unit_of_measure: unit(code),
      machine_code: i + 1,
    })),
  ),
);
console.log("Ready. Sign in as admin@demo.test or seller@demo.test, password demo-password.");
