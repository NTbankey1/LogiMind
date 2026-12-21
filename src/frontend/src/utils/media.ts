export const HERO_LOGISTICS_IMAGE = '/src/assets/images/hero_logistics_hub_1797874036255.jpg';

const WAREHOUSE_IMAGES = [
  '/src/assets/images/warehouse_north_bay_1797874037539.jpg',
  '/src/assets/images/warehouse_sorting_floor_1797874036497.jpg',
  '/src/assets/images/warehouse_freight_dock_1797874037434.jpg',
  '/src/assets/images/hero_logistics_hub_1797874036255.jpg',
];

export function getWarehouseImage(warehouseId: string): string {
  let hash = 0;
  for (let i = 0; i < warehouseId.length; i++) {
    hash = (hash * 31 + warehouseId.charCodeAt(i)) >>> 0;
  }
  return WAREHOUSE_IMAGES[hash % WAREHOUSE_IMAGES.length];
}
