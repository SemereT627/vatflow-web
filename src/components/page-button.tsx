import { Button } from "@/components/ui/button";

/** Previous / Next under the tables. */
export function PageButton(props: { onClick: () => void; disabled: boolean; children: string }) {
  return <Button type="button" size="sm" {...props} />;
}
