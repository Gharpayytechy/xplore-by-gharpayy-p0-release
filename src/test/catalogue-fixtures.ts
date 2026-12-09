import { propertyCatalogue } from "@/features/explore/data/catalogue";
import { localityRows, type Stay } from "@/features/explore/domain/inventory";

export const inventory: Stay[] = [...propertyCatalogue, ...localityRows];
