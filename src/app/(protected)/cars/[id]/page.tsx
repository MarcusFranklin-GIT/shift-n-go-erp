import { notFound } from "next/navigation";
import { ownerRead } from "@/server/auth/owner";
import * as cars from "@/server/cars/service";
import * as holding from "@/server/holding-charges/service";
import { CarDetail } from "./car-detail";
import { HoldingChargeSection } from "./holding-charge-section";

export default async function CarDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [data, holdingCharge] = await ownerRead((ctx) =>
    Promise.all([cars.carPage(ctx, id), holding.forCar(ctx, id)])
  );
  if (!data) notFound();

  return (
    <CarDetail
      {...data}
      holdingSection={
        <HoldingChargeSection
          carId={data.car.id}
          price={data.car.purchase_price}
          isSold={data.car.status === "Sold"}
          charge={holdingCharge}
        />
      }
    />
  );
}
