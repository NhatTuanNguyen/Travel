import { notFound } from "next/navigation";
import { adminSection } from "../../lib/admin/navigation";

export default async function Page({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section = [] } = await params;
  const path = "/admin" + (section.length ? "/" + section.join("/") : "");
  if (!adminSection(path)) notFound();
  // The authenticated persistent layout owns all six administrative panels.
  return null;
}
