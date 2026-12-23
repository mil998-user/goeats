-- Mesas unidas para un grupo (23 dic): de que mesa es cada plato, y a que cuenta se junto un pedido
ALTER TABLE `OrderItem` ADD COLUMN `forTable` VARCHAR(191) NULL;
ALTER TABLE `Order` ADD COLUMN `mergedIntoId` INTEGER NULL;
