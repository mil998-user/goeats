-- Sucursal: con su propia tarjeta (independiente) o junto a la marca
ALTER TABLE `Restaurant` ADD COLUMN `ownListing` BOOLEAN NOT NULL DEFAULT false;
