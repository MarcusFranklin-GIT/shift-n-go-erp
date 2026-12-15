import { PageHeader } from "@/components/app/page-header";
import { AddCarForm } from "../add-car-form";
import { loadAddCarData } from "../load-add-car";

export default async function NewCarPage() {
  const data = await loadAddCarData();

  return (
    <div className="max-w-lg">
      <PageHeader title="Add car" backHref="/cars" backLabel="Cars" />
      <AddCarForm {...data} />
    </div>
  );
}
