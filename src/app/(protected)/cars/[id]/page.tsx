import { notFound } from "next/navigation";
import { ownerRead } from "@/server/auth/owner";
import * as cars from "@/server/cars/service";
import { CarDetail } from "./car-detail";

export default async function CarDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await ownerRead((ctx) => cars.carPage(ctx, id));
  if (!data) notFound();

  return <CarDetail {...data} />;
}
