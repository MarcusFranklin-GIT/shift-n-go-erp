import { notFound } from "next/navigation";
import { todayIST } from "@/lib/date";
import { ownerRead } from "@/server/auth/owner";
import * as carStatement from "@/server/car-statement/service";
import { CarStatementView } from "./car-statement";

export default async function CarStatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const statement = await ownerRead((ctx) => carStatement.forCar(ctx, id));
  if (!statement) notFound();

  return <CarStatementView statement={statement} asOf={todayIST()} />;
}
